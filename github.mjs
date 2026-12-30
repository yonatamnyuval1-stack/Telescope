import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { repoOf } from "./projects.mjs";

// GitHub allows 60 requests an hour without an account, or 5,000 with GITHUB_TOKEN, so answers are kept for a day.
const API = "https://api.github.com";
const CACHE_DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "github");
const MAX_AGE = 24 * 60 * 60 * 1000;
const DAY = 24 * 60 * 60 * 1000;

const requests = new Map();
let limitedUntil = 0;

export function repoDetails(project) {
  return cached(project.id, () => fetchRepo(project));
}

export function repoReadme(project) {
  return cached(`${project.id}-readme`, () => fetchReadme(project));
}

async function cached(name, load) {
  const file = path.join(CACHE_DIR, `${name}.json`);
  const saved = readJson(file);
  if (saved && Date.now() - saved.fetchedAt < MAX_AGE) return saved;

  if (!requests.has(file)) {
    const request = load()
      .then((details) => {
        const result = { fetchedAt: Date.now(), ...details };
        fs.mkdirSync(CACHE_DIR, { recursive: true });
        fs.writeFileSync(file, JSON.stringify(result));
        return result;
      })
      .finally(() => requests.delete(file));
    requests.set(file, request);
  }
  try {
    return await requests.get(file);
  } catch (error) {
    if (saved) return saved;
    if (error instanceof LimitReached) return { status: "limit", resetAt: limitedUntil };
    throw error;
  }
}

async function fetchRepo(project) {
  const { owner, name, folder } = repoOf(project.code);
  const base = `/repos/${owner}/${name}`;
  const response = await ask(base);
  if (isGone(response)) return { status: "missing" };
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${base}`);
  const repo = await response.json();

  // Approvals only carry a date, so the whole day counts.
  const until = new Date(project.approvedAt + DAY - 1000).toISOString();
  const [languages, commits] = await Promise.all([
    ask(`${base}/languages`).then((answer) => (answer.ok ? answer.json() : {})),
    ask(`${base}/commits?per_page=1&until=${until}`).then(readCommits),
  ]);

  return {
    status: "ok",
    fullName: repo.full_name,
    url: repo.html_url,
    folder,
    ownerUrl: repo.owner.html_url,
    description: repo.description || "",
    stars: repo.stargazers_count,
    forks: repo.forks_count,
    watchers: repo.subscribers_count,
    openIssues: repo.open_issues_count,
    sizeKb: repo.size,
    license: repo.license?.name || "",
    topics: repo.topics || [],
    forkOf: repo.parent?.full_name || "",
    archived: repo.archived,
    createdAt: repo.created_at,
    pushedAt: repo.pushed_at,
    commitsBeforeApproval: commits.count,
    lastCommitBeforeApproval: commits.latest,
    languages,
  };
}

async function fetchReadme(project) {
  const { owner, name } = repoOf(project.code);
  const response = await ask(`/repos/${owner}/${name}/readme`, "application/vnd.github.html+json");
  if (isGone(response)) return { status: "missing" };
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for a README`);
  return { status: "ok", html: await response.text(), repo: `${owner}/${name}` };
}

// One commit per page makes the last page number the number of commits.
async function readCommits(response) {
  if (!response.ok) return { count: null, latest: "" };
  const list = await response.json();
  const lastPage = response.headers.get("link")?.match(/[?&]page=(\d+)[^>]*>; rel="last"/);
  return {
    count: lastPage ? Number(lastPage[1]) : list.length,
    latest: list[0]?.commit?.committer?.date || "",
  };
}

export async function ask(address, accept = "application/vnd.github+json") {
  if (Date.now() < limitedUntil) throw new LimitReached();
  const headers = { Accept: accept, "User-Agent": "hackclub-dash" };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;
  const response = await fetch(API + address, { headers, signal: AbortSignal.timeout(15000) });

  const retryAfter = Number(response.headers.get("retry-after"));
  const usedUp = response.headers.get("x-ratelimit-remaining") === "0";
  if ((response.status === 403 || response.status === 429) && (retryAfter || usedUp)) {
    limitedUntil = retryAfter ? Date.now() + retryAfter * 1000 : Number(response.headers.get("x-ratelimit-reset")) * 1000;
    throw new LimitReached();
  }
  return response;
}

// 451 is a repo that was taken down.
function isGone(response) {
  return response.status === 404 || response.status === 451;
}

class LimitReached extends Error {}

function readJson(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return null;
  }
}
