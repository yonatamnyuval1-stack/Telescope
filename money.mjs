import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { plainText } from "./projects.mjs";

// Public organizations on HCB, where Hack Club keeps its money: https://hcb.hackclub.com/docs/api/v3
const API = "https://hcb.hackclub.com/api/v3";
const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "money.json");
// The whole list is about 75 slow pages, so it loads twice a day, two pages at a time.
const MAX_AGE = 12 * 60 * 60 * 1000;
const RETRY_AFTER = 10 * 60 * 1000;
const PAGE_SIZE = 100;
const MOST_PAGES = 300;
const AT_ONCE = 2;
const TRIES = 3;
const MOVEMENTS_MAX_AGE = 5 * 60 * 1000;
const MOVEMENT_PAGES = [1, 2];
const MOVEMENTS_SHOWN = 6;
const ROWS = 30;
const MONTH = 30 * 24 * 60 * 60 * 1000;

const KINDS = {
  hack_club_hq: "Hack Club HQ and programs",
  hack_club: "Clubs",
  hackathon: "Hackathons",
  robotics_team: "Robotics teams",
  nonprofit: "Nonprofits",
};
const SORTS = {
  received: (a, b) => b.received - a.received,
  left: (a, b) => b.left - a.left,
  newest: (a, b) => b.openedAt - a.openedAt,
  name: (a, b) => a.name.localeCompare(b.name),
};

let current = null;
let request = null;
let failedAt = 0;
let movements = null;
let movementsRequest = null;

// The list that is ready now, or null before the first one arrives. A new one loads behind it.
export function organizations() {
  current ??= readSaved();
  const isFresh = current && Date.now() - current.fetchedAt < MAX_AGE;
  if (!isFresh && Date.now() - failedAt > RETRY_AFTER) refresh();
  return current?.organizations || null;
}

export function moneyFacts(all) {
  return {
    organizations: all.length,
    opened: all.filter(({ openedAt }) => Date.now() - openedAt < MONTH).length,
    held: sum(all),
    kinds: Object.entries(KINDS)
      .map(([kind, label]) => {
        const some = all.filter((organization) => organization.kind === kind);
        return { kind, label, organizations: some.length, held: sum(some) };
      })
      .sort((a, b) => b.held - a.held),
  };
}

export function findOrganizations(all, query) {
  const words = plainText(query.get("q") || "").split(/\s+/).filter(Boolean);
  const kind = query.get("kind");
  const start = Math.max(0, Math.floor(Number(query.get("start"))) || 0);
  const order = Object.hasOwn(SORTS, query.get("sort") || "") ? SORTS[query.get("sort")] : SORTS.received;
  const found = all.filter((organization) => {
    if (kind && organization.kind !== kind) return false;
    const name = words.length ? plainText(organization.name) : "";
    return words.every((word) => name.includes(word));
  });
  return {
    total: found.length,
    organizations: found
      .sort(order)
      .slice(start, start + ROWS)
      .map((organization) => ({ ...organization, kind: KINDS[organization.kind] })),
  };
}

// HCB doesn't say which program an organization belongs to, so they are matched by name.
export function moneyOf(program) {
  const wanted = new Set([programKey(program.name), programKey(program.slug)]);
  const found = (organizations() || []).filter(
    ({ kind, name, slug }) =>
      (kind === "hack_club_hq" || /ysws/i.test(name)) && (wanted.has(programKey(name)) || wanted.has(programKey(slug))),
  );
  // Some programs opened a second one by mistake, and it stayed empty.
  return found.sort(SORTS.received)[0] || null;
}

// What came in and what was bought lately. Descriptions often hold people's names, so they are left out.
export async function latestMovements() {
  if (movements && Date.now() - movements.fetchedAt < MOVEMENTS_MAX_AGE) return movements;
  movementsRequest ??= fetchMovements()
    .then((fresh) => {
      movements = { fetchedAt: Date.now(), ...fresh };
    })
    .catch((error) => console.error("HCB activity request failed.", error))
    .finally(() => {
      movementsRequest = null;
    });
  // HCB takes several seconds to answer, so an older copy is served in the meantime.
  if (!movements) await movementsRequest;
  return movements;
}

function refresh() {
  request ??= fetchOrganizations()
    .then((list) => {
      current = { fetchedAt: Date.now(), organizations: list };
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(FILE, JSON.stringify(current));
    })
    .catch((error) => {
      failedAt = Date.now();
      console.error("HCB request failed.", error);
    })
    .finally(() => {
      request = null;
    });
}

async function fetchOrganizations() {
  const found = new Map();
  let page = 0;
  let isDone = false;
  const work = async () => {
    while (!isDone && page < MOST_PAGES) {
      page += 1;
      const list = await ask(`/organizations?per_page=${PAGE_SIZE}&page=${page}`);
      if (list.length < PAGE_SIZE) isDone = true;
      for (const entry of list) if (entry.transparent && !isBookkeeping(entry)) found.set(entry.id, organizationOf(entry));
    }
  };
  await Promise.all(Array.from({ length: AT_ONCE }, work));
  if (!found.size) throw new Error("HCB answered without organizations");
  return [...found.values()];
}

// Accounts that HCB and HQ only pass money through. One of them alone is bigger than all the others together.
function isBookkeeping({ slug, name }) {
  return slug === "hcb-sweeps" || /clearingh/i.test(name);
}

function organizationOf({ name, slug, category, logo, balances, created_at: openedAt }) {
  return {
    name: name.trim(),
    slug,
    address: `https://hcb.hackclub.com/${encodeURIComponent(slug)}`,
    kind: Object.hasOwn(KINDS, category || "") ? category : "nonprofit",
    logo: /^https:\/\//.test(logo || "") ? logo : "",
    received: Math.round((balances?.total_raised || 0) / 100),
    left: Math.round((balances?.balance_cents || 0) / 100),
    openedAt: Date.parse(openedAt),
  };
}

async function fetchMovements() {
  const pages = await Promise.all(
    MOVEMENT_PAGES.map((page) => ask(`/activities?per_page=${PAGE_SIZE}&page=${page}&expand=transaction`)),
  );
  const all = pages.flat().filter(({ organization, transaction }) => organization?.transparent && transaction?.amount_cents);
  const latest = (keys) => {
    const seen = new Set();
    return all
      .filter(({ key, organization, transaction }) => {
        if (!Object.hasOwn(keys, key) || isBookkeeping(organization) || seen.has(transaction.id)) return false;
        seen.add(transaction.id);
        return true;
      })
      .slice(0, MOVEMENTS_SHOWN)
      .map(({ key, organization, transaction, created_at: at }) => ({
        what: keys[key],
        name: organization.name.trim(),
        address: `https://hcb.hackclub.com/${encodeURIComponent(organization.slug)}`,
        amount: Math.abs(transaction.amount_cents) / 100,
        at,
      }));
  };
  return {
    income: latest({ "donation.paid": "Donation", "invoice.paid": "Paid invoice" }),
    purchases: latest({ "raw_pending_stripe_transaction.create": "Card purchase" }),
  };
}

async function ask(address) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      const response = await fetch(API + address, {
        headers: { Accept: "application/json", "User-Agent": "hackclub-dash" },
        signal: AbortSignal.timeout(60000),
      });
      if (!response.ok) throw new Error(`HCB answered ${response.status} for ${address}`);
      const list = await response.json();
      if (!Array.isArray(list)) throw new Error(`HCB answered without a list for ${address}`);
      return list;
    } catch (error) {
      if (attempt === TRIES) throw error;
      await new Promise((resolve) => setTimeout(resolve, attempt * 3000));
    }
  }
}

function programKey(name) {
  return plainText(name)
    .replace(/ysws|hack ?club/g, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

// An account that is overdrawn holds nothing.
function sum(all) {
  return all.reduce((total, { left }) => total + Math.max(0, left), 0);
}

function readSaved() {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return null;
  }
}
