import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { countryCode, countryName } from "./countries.mjs";

// Projects approved in YSWS programs, published by Hack Club. The list only reaches about 90 days back.
const SOURCE = "https://ships.hackclub.com/api/v1/ysws_entries";
const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "projects.json");
const FILE_VERSION = 2;
const MAX_AGE = 60 * 60 * 1000;
// The source itself only changes every ten minutes.
const MIN_AGE = 10 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;
const PROJECTS_PER_PAGE = 120;
// With fewer projects than this, a comparison inside a program says little.
const ENOUGH_TO_COMPARE = 10;

const SORTS = {
  newest: (a, b) => b.approvedAt - a.approvedAt,
  oldest: (a, b) => a.approvedAt - b.approvedAt,
  hours: (a, b) => b.hours - a.hours,
  stars: (a, b) => b.stars - a.stars,
};

let current = null;
let request = null;
// Each project's searchable text, kept so typing in a search box stays fast.
const contents = new WeakMap();

// The source is about 20 MB, so an older copy is served while a new one loads.
export async function loadProjects() {
  current ??= readSaved();
  if (current && Date.now() - current.fetchedAt < MAX_AGE) return current;
  const refreshed = refresh();
  if (!current) await refreshed;
  return current;
}

// A project keeps every id it was approved under, so older links to it still work.
export function findProject(approved, id) {
  return approved?.projects.find((project) => project.approvals.some((approval) => approval.id === id));
}

// The source sometimes lists image links that have already expired. GitHub's preview of the repo stands in for those.
export async function projectImage(id) {
  let project = findProject(await loadProjects(), id);
  if (project && imageExpired(project.image) && Date.now() - current.fetchedAt > MIN_AGE) {
    await refresh();
    project = findProject(current, id);
  }
  if (!project) return "";
  if (!imageExpired(project.image)) return project.image;
  const repo = repoOf(project.code);
  return repo ? `https://opengraph.githubassets.com/1/${repo.owner}/${repo.name}` : "";
}

// Every word has to appear somewhere in the project's name, program, makers or description.
export function matchProjects(approved, wanted) {
  const words = plainText(wanted).split(/\s+/).filter(Boolean);
  if (!words.length) return [...approved.projects];
  return approved.projects.filter((project) => {
    if (!contents.has(project)) {
      const content = [project.title, project.program, project.description, ...project.authors].join(" ");
      contents.set(project, plainText(content));
    }
    return words.every((word) => contents.get(project).includes(word));
  });
}

// Lower case and without accents, so "jose" also finds "José".
export function plainText(value) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

export function searchProjects(approved, query) {
  const program = query.get("program");
  const country = query.get("country");
  const [fewest, most] = (query.get("hours") || "").split("-").map(Number);
  const days = Number(query.get("days"));
  // Approvals carry a date without a time, so this covers that many dates with today as the last.
  const since = days > 0 ? Date.now() - days * DAY : 0;

  const matches = matchProjects(approved, query.get("q") || "").filter((project) => {
    if (program && nameKey(project.program) !== program) return false;
    if (country && !project.countries.includes(country)) return false;
    if (query.get("hours") && !(project.hours > 0 && project.hours >= fewest && project.hours < (most || Infinity))) {
      return false;
    }
    return project.approvedAt >= since;
  });
  matches.sort(SORTS[query.get("sort")] || SORTS.newest);

  const pages = Math.max(1, Math.ceil(matches.length / PROJECTS_PER_PAGE));
  const page = Math.min(pages, Math.max(1, Number.parseInt(query.get("page"), 10) || 1));
  const start = (page - 1) * PROJECTS_PER_PAGE;
  return { page, pages, total: matches.length, projects: matches.slice(start, start + PROJECTS_PER_PAGE) };
}

// The newest projects that have a picture, each from a different program.
export function newestProjects(approved, amount) {
  const programs = new Set();
  const found = [];
  for (const project of [...approved.projects].sort(SORTS.newest)) {
    const program = nameKey(project.program);
    if (!project.image || !project.title || programs.has(program)) continue;
    programs.add(program);
    found.push(project);
    if (found.length === amount) break;
  }
  return found;
}

export function filterChoices(approved) {
  const programs = new Map();
  const countries = new Map();
  for (const project of approved.projects) {
    const key = nameKey(project.program);
    if (!programs.has(key)) programs.set(key, { value: key, label: project.program, projects: 0 });
    programs.get(key).projects += 1;
    for (const code of project.countries) {
      if (!countries.has(code)) countries.set(code, { value: code, label: countryName(code), projects: 0 });
      countries.get(code).projects += 1;
    }
  }
  const byLabel = (a, b) => a.label.localeCompare(b.label, "en", { sensitivity: "base" });
  return { programs: [...programs.values()].sort(byLabel), countries: [...countries.values()].sort(byLabel) };
}

export function compareHours(approved, project) {
  const key = nameKey(project.program);
  const timed = approved.projects.filter((other) => other.hours > 0 && nameKey(other.program) === key);
  if (!project.hours || timed.length < ENOUGH_TO_COMPARE) return null;
  const fewer = timed.filter((other) => other.hours < project.hours).length;
  return { average: approved.byProgram[key].averageHours, morePercent: Math.floor((fewer / timed.length) * 100) };
}

export function sameMaker(approved, project) {
  const accounts = accountsOf(project);
  return approved.projects.filter(
    (other) => other !== project && accountsOf(other).some((account) => accounts.includes(account)),
  );
}

export function repoOf(code) {
  if (!code) return null;
  const { hostname, pathname } = new URL(code);
  if (!/^(www\.)?github\.com$/.test(hostname)) return null;
  const [owner, name, view, , ...inside] = pathname.split("/").filter(Boolean);
  if (!/^[\w.-]+$/.test(owner || "") || !/^[\w.-]+$/.test(name || "")) return null;
  const folder = /^(tree|blob)$/.test(view || "") ? inside.join("/") : "";
  return { owner, name: name.replace(/\.git$/, ""), folder };
}

export function nameKey(name) {
  return String(name).toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
}

// Hack Club's own repos hold projects from many people, so they don't point to one maker.
function accountsOf(project) {
  const owner = repoOf(project.code)?.owner.toLowerCase();
  return [...new Set([...project.usernames.map((name) => name.toLowerCase()), owner])].filter(
    (account) => account && account !== "hackclub",
  );
}

function refresh() {
  request ??= fetchProjects()
    .then((fresh) => {
      current = fresh;
    })
    .catch((error) => console.error("Approved projects request failed.", error))
    .finally(() => {
      request = null;
    });
  return request;
}

async function fetchProjects() {
  const response = await fetch(SOURCE, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(60000),
  });
  if (!response.ok) throw new Error(`Ships answered ${response.status}`);
  const entries = await response.json();
  if (!Array.isArray(entries)) throw new Error("Ships answered without a list");

  const projects = mergeApprovals(entries);
  const oldest = Math.min(...projects.map((project) => project.approvals.at(-1).approvedAt));
  const result = {
    version: FILE_VERSION,
    fetchedAt: Date.now(),
    days: Math.round((Date.now() - oldest) / DAY),
    byProgram: summarize(projects),
    projects,
  };
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(result));
  return result;
}

// Teammates and later versions are listed separately, so entries with the same code and program become one.
function mergeApprovals(entries) {
  const merged = new Map();
  const newestFirst = [...entries].sort((a, b) => b.approved_at - a.approved_at);
  for (const entry of newestFirst) {
    const program = text(entry.ysws);
    if (!program) continue;
    const code = link(entry.code_url);
    const key = code ? `${nameKey(program)} ${code.toLowerCase().replace(/(\.git)?\/*$/, "")}` : entry.id;
    const approval = { id: entry.id, approvedAt: entry.approved_at * 1000, hours: Number(entry.hours) || 0 };

    if (!merged.has(key)) {
      merged.set(key, {
        id: entry.id,
        program,
        title: titleFrom(code),
        description: text(entry.description),
        authors: [],
        usernames: [],
        countries: [],
        hours: 0,
        stars: Number(entry.github_stars) || 0,
        approvedAt: approval.approvedAt,
        approvals: [],
        code,
        demo: link(entry.demo_url),
        archivedCode: link(entry.archived_repo),
        archivedDemo: link(entry.archived_demo),
        image: link(entry.screenshot_url),
      });
    }
    const project = merged.get(key);
    project.hours += approval.hours;
    project.approvals.push(approval);
    addOnce(project.authors, text(entry.display_name));
    addOnce(project.usernames, text(entry.github_username));
    addOnce(project.countries, countryCode(text(entry.country)));
  }

  const projects = [...merged.values()];
  for (const project of projects) {
    if (!project.authors.length) project.authors = [...project.usernames];
  }
  return projects;
}

function addOnce(list, value) {
  if (value && !list.includes(value)) list.push(value);
}

function summarize(projects) {
  const totals = new Map();
  for (const project of projects) {
    const key = nameKey(project.program);
    if (!totals.has(key)) totals.set(key, { projects: 0, hours: 0, timed: 0, countries: new Set() });
    const total = totals.get(key);
    total.projects += 1;
    if (project.hours > 0) {
      total.hours += project.hours;
      total.timed += 1;
    }
    for (const country of project.countries) total.countries.add(country);
  }

  const byProgram = {};
  for (const [key, total] of totals) {
    byProgram[key] = {
      projects: total.projects,
      averageHours: total.timed ? Math.round((total.hours / total.timed) * 10) / 10 : null,
      countries: total.countries.size,
    };
  }
  return byProgram;
}

// The source has no project names, but the code link usually ends with one.
function titleFrom(code) {
  if (!code) return "";
  const { hostname, pathname } = new URL(code);
  const parts = pathname.split("/").filter(Boolean);
  let name = "";
  if (/^(www\.)?(github\.com|gitlab\.com|codeberg\.org)$/.test(hostname)) name = parts[1] || "";
  if (/^(www\.)?printables\.com$/.test(hostname)) name = (parts[1] || "").replace(/^\d+-?/, "");
  try {
    name = decodeURIComponent(name);
  } catch {
    // Keep the name as it is written in the link.
  }
  return name.replace(/\.git$/, "").replace(/[-_]+/g, " ").trim();
}

// Missing values arrive as the word "null".
function text(value) {
  const clean = String(value ?? "").trim();
  return clean === "null" ? "" : clean;
}

function link(value) {
  try {
    const url = new URL(text(value));
    return url.protocol === "https:" || url.protocol === "http:" ? url.href : "";
  } catch {
    return "";
  }
}

// Airtable image links carry their own expiry time.
function imageExpired(image) {
  const expiry = image.match(/^https:\/\/[^/]*airtableusercontent\.com\/v3\/u\/\d+\/\d+\/(\d{13})\//);
  return Boolean(expiry) && Number(expiry[1]) < Date.now();
}

function readSaved() {
  try {
    const saved = JSON.parse(fs.readFileSync(FILE, "utf8"));
    return saved.version === FILE_VERSION ? saved : null;
  } catch {
    return null;
  }
}
