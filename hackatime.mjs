import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { countryCode, countryName } from "./countries.mjs";

// Hackatime's public numbers: https://hackatime.hackclub.com/docs. It refreshes them about every five minutes.
const API = "https://hackatime.hackclub.com/api/v1";
const HISTORY_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "hackatime-history.jsonl");
const MINUTE = 60 * 1000;
const MAX_AGE = 5 * MINUTE;
const SAMPLE_EVERY = 10 * MINUTE;
const HISTORY_SHOWN = 30 * 24 * 60 * MINUTE;
const HISTORY_POINTS = 700;
const ROWS_PER_REQUEST = 20;

const answers = new Map();
const requests = new Map();

export async function overview() {
  const [now, day, week] = await Promise.all([ask("currently_hacking"), board("daily"), board("weekly")]);
  return {
    hacking: now?.count ?? null,
    dayHours: day ? totalHours(day) : null,
    weekHours: week ? totalHours(week) : null,
    people: now ? now.users.map(person).sort((a, b) => Boolean(b.project) - Boolean(a.project)) : null,
  };
}

export async function leaderboard(query) {
  const found = await board(query.get("period") === "weekly" ? "weekly" : "daily");
  if (!found) return null;
  const name = (query.get("q") || "").trim().toLowerCase();
  const entries = name ? found.entries.filter(({ user }) => user.username.toLowerCase().includes(name)) : found.entries;
  const start = Math.max(0, Number.parseInt(query.get("start"), 10) || 0);
  return {
    total: entries.length,
    topSeconds: found.entries[0]?.total_seconds || 0,
    generatedAt: found.generated_at,
    rows: entries.slice(start, start + ROWS_PER_REQUEST).map(({ rank, user, total_seconds }) => ({
      rank,
      name: user.username,
      avatar: smallAvatar(user.avatar_url),
      seconds: total_seconds,
    })),
  };
}

// Hackatime keeps no public history, so the dashboard saves its own from the day it started.
export function startHistory() {
  let last = readHistory().at(-1)?.at || 0;
  const sample = async () => {
    if (Date.now() - last < SAMPLE_EVERY - MINUTE) return;
    const { hacking, dayHours, weekHours } = await overview();
    if (hacking === null || dayHours === null || weekHours === null) return;
    last = Date.now();
    fs.appendFileSync(HISTORY_FILE, `${JSON.stringify({ at: last, hacking, dayHours, weekHours })}\n`);
  };
  const run = () => sample().catch((error) => console.error("Hackatime history failed.", error));
  run();
  setInterval(run, MINUTE).unref();
}

export function history() {
  const recent = readHistory().filter((point) => point.at > Date.now() - HISTORY_SHOWN);
  const step = Math.ceil(recent.length / HISTORY_POINTS);
  // Counting back from the newest point keeps it in the graph.
  return {
    step: Math.max(1, step) * SAMPLE_EVERY,
    points: recent.filter((_, index) => (recent.length - 1 - index) % step === 0),
  };
}

function readHistory() {
  let lines = [];
  try {
    lines = fs.readFileSync(HISTORY_FILE, "utf8").split("\n");
  } catch {
    return [];
  }
  return lines.flatMap((line) => {
    try {
      return [JSON.parse(line)];
    } catch {
      return [];
    }
  });
}

function board(period) {
  return ask(`leaderboard/${period}`);
}

function totalHours({ entries }) {
  return Math.round(entries.reduce((sum, entry) => sum + entry.total_seconds, 0) / 3600);
}

function person(user) {
  const code = countryCode(user.country_code || "");
  const repo = user.working_on?.repo_url || "";
  let project = user.working_on?.project_name || "";
  // Editors send a placeholder like <<LAST_PROJECT>> when they don't know the name.
  if (/^<<.*>>$/.test(project)) project = repo.split("/").at(-1);
  return {
    name: user.display_name || "Someone",
    avatar: smallAvatar(user.avatar_url),
    country: code,
    countryName: code && countryName(code),
    project,
    repo: /^https:\/\//.test(repo) ? repo : "",
  };
}

// The links ask for 512 pixels, far more than a small round picture needs.
function smallAvatar(address) {
  if (!address || !URL.canParse(address)) return "";
  const url = new URL(address);
  if (url.protocol !== "https:") return "";
  if (url.hostname === "secure.gravatar.com" || url.hostname === "avatars.githubusercontent.com") {
    url.searchParams.set("s", "128");
  }
  if (url.hostname === "avatars.slack-edge.com") url.pathname = url.pathname.replace(/_512(\.\w+)$/, "_192$1");
  return url.href;
}

// Newest answer available. When Hackatime is down or still counting, that is the previous one.
async function ask(address) {
  const saved = answers.get(address);
  if (saved && Date.now() - saved.fetchedAt < MAX_AGE) return saved.body;
  if (!requests.has(address)) {
    const request = fetch(`${API}/${address}`, {
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(20000),
    })
      .then(async (response) => {
        if (!response.ok) throw new Error(`Hackatime answered ${response.status} for ${address}`);
        answers.set(address, { fetchedAt: Date.now(), body: await response.json() });
      })
      .catch((error) => console.error("Hackatime request failed.", error))
      .finally(() => requests.delete(address));
    requests.set(address, request);
  }
  await requests.get(address);
  return answers.get(address)?.body || null;
}
