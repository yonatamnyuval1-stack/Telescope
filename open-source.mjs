import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { ask } from "./github.mjs";

// Hack Club's own repos: https://github.com/hackclub
const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "open-source.json");
// All the repos take about 12 requests of GitHub's 60 an hour, so between full rounds only the latest ones are read.
const ALL_MAX_AGE = 12 * 60 * 60 * 1000;
const LATEST_MAX_AGE = 30 * 60 * 1000;
const RETRY_AFTER = 10 * 60 * 1000;
const PAGE_SIZE = 100;
const MOST_PAGES = 40;
const YEAR = 365 * 24 * 60 * 60 * 1000;
const TASKS =
  'org:hackclub is:issue is:open archived:false no:assignee label:"good first issue","help wanted"';

let current = null;
let request = null;
let failedAt = 0;

// Newest list available. An older copy is served while a new one loads.
export async function loadOpenSource() {
  current ??= readSaved();
  const isFresh = current && Date.now() - current.latestAt < LATEST_MAX_AGE;
  if (!isFresh && Date.now() - failedAt > RETRY_AFTER) {
    request ??= refresh()
      .then((fresh) => {
        current = fresh;
        fs.mkdirSync(path.dirname(FILE), { recursive: true });
        fs.writeFileSync(FILE, JSON.stringify(current));
      })
      .catch((error) => {
        failedAt = Date.now();
        console.error("GitHub request for Hack Club's repos failed.", error);
      })
      .finally(() => {
        request = null;
      });
  }
  if (!current) await request;
  return current;
}

// The repos that are ready now, for a search that shouldn't wait for GitHub.
export function readyRepos() {
  loadOpenSource();
  return current?.repos || [];
}

// A task that nobody touched for a year has probably been forgotten.
export function openTasks({ tasks }) {
  return tasks.filter(({ updatedAt }) => Date.now() - Date.parse(updatedAt) < YEAR);
}

async function refresh() {
  const now = Date.now();
  const needsAll = !current || now - current.allAt > ALL_MAX_AGE;
  const [fresh, tasks] = await Promise.all([needsAll ? allRepos() : reposPage(1), fetchTasks()]);
  const repos = new Map(needsAll ? [] : current.repos.map((repo) => [repo.id, repo]));
  for (const repo of fresh) repos.set(repo.id, repo);
  return {
    allAt: needsAll ? now : current.allAt,
    latestAt: now,
    repos: [...repos.values()].sort((a, b) => b.pushedAt.localeCompare(a.pushedAt)),
    tasks,
  };
}

async function allRepos() {
  const all = [];
  for (let page = 1; page <= MOST_PAGES; page += 1) {
    const list = await reposPage(page);
    all.push(...list);
    if (list.length < PAGE_SIZE) break;
  }
  return all;
}

async function reposPage(page) {
  const list = await read(`/orgs/hackclub/repos?type=public&sort=pushed&per_page=${PAGE_SIZE}&page=${page}`);
  return list.map((repo) => ({
    id: repo.id,
    name: repo.name,
    address: repo.html_url,
    description: repo.description || "",
    language: repo.language || "",
    stars: repo.stargazers_count,
    pushedAt: repo.pushed_at || repo.created_at,
    archived: repo.archived,
    fork: repo.fork,
  }));
}

async function fetchTasks() {
  const query = new URLSearchParams({ q: TASKS, sort: "updated", per_page: PAGE_SIZE });
  const { items } = await read(`/search/issues?${query}`);
  return items.map((issue) => ({
    title: issue.title,
    address: issue.html_url,
    repo: issue.repository_url.split("/").pop(),
    labels: issue.labels.map(({ name }) => name),
    updatedAt: issue.updated_at,
  }));
}

async function read(address) {
  const response = await ask(address);
  if (!response.ok) throw new Error(`GitHub answered ${response.status} for ${address}`);
  return response.json();
}

function readSaved() {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return null;
  }
}
