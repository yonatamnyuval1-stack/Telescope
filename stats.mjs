import { countryName } from "./countries.mjs";
import { nameKey, repoOf } from "./projects.mjs";

const WEEK = 7 * 24 * 60 * 60 * 1000;
const DAY = WEEK / 7;
const TOP_IN_WEEK = 3;
const LATEST_SHOWN = 6;
// An average of fewer projects than this says little about a program.
const ENOUGH_TO_AVERAGE = 10;
// The same groups as the Hours filter on the Projects page.
const HOUR_GROUPS = [
  { value: "0-5", label: "Under 5 hours", from: 0, to: 5 },
  { value: "5-10", label: "5 to 9 hours", from: 5, to: 10 },
  { value: "10-20", label: "10 to 19 hours", from: 10, to: 20 },
  { value: "20-50", label: "20 to 49 hours", from: 20, to: 50 },
  { value: "50-", label: "50 hours or more", from: 50, to: Infinity },
];

let made = null;

// Everything here is counted from the approved projects, so it only changes when that list does.
export function statsOf(approved) {
  if (made?.fetchedAt !== approved.fetchedAt) made = { fetchedAt: approved.fetchedAt, stats: countAll(approved) };
  return made.stats;
}

export function countryStats(approved, code) {
  const { countries } = statsOf(approved);
  const projects = approved.projects.filter((project) => project.countries.includes(code));
  const hours = projects.reduce((sum, project) => sum + project.hours, 0);
  const timed = projects.filter((project) => project.hours > 0).length;
  const newest = Math.max(...approved.projects.map((project) => project.approvedAt));
  return {
    projects: projects.length,
    share: projects.length / approved.projects.length,
    rank: countries.findIndex((country) => country.code === code) + 1,
    hours,
    averageHours: timed ? Math.round((hours / timed) * 10) / 10 : 0,
    programs: programTotals(projects)
      .map(({ key, name, projects: total }) => ({ key, name, projects: total }))
      .sort((a, b) => b.projects - a.projects || a.name.localeCompare(b.name)),
    weeks: weeks(projects, approved.days, newest),
    latest: projects.sort((a, b) => b.approvedAt - a.approvedAt).slice(0, LATEST_SHOWN),
  };
}

// The last seven days, today included, next to the seven before them.
export function lastWeek({ projects }) {
  const start = Math.floor(Date.now() / DAY) * DAY - 6 * DAY;
  const recent = projects.filter((project) => project.approvedAt >= start);
  const [program] = programTotals(recent).sort((a, b) => b.projects - a.projects);
  const [country] = countryTotals(recent);
  return {
    projects: recent.length,
    before: projects.filter(({ approvedAt }) => approvedAt >= start - WEEK && approvedAt < start).length,
    hours: recent.reduce((sum, project) => sum + project.hours, 0),
    program: program && { key: program.key, name: program.name, projects: program.projects },
    country,
  };
}

function countAll({ projects, days }) {
  const programs = programTotals(projects);
  const countries = countryTotals(projects);
  return {
    days,
    projects: projects.length,
    hours: projects.reduce((sum, project) => sum + project.hours, 0),
    programTotal: programs.length,
    countryTotal: countries.length,
    weeks: weeks(projects, days, Math.max(...projects.map((project) => project.approvedAt))),
    programs,
    countries,
    hourGroups: HOUR_GROUPS.map(({ value, label, from, to }) => ({
      value,
      label,
      projects: projects.filter(({ hours }) => hours > 0 && hours >= from && hours < to).length,
    })),
    records: records(projects),
  };
}

// Whole weeks, counted back from the newest approval. Older days that don't fill a week are left out.
function weeks(projects, days, newest) {
  const list = Array.from({ length: Math.max(1, Math.floor(days / 7)) }, (_, index) => ({
    from: newest - index * WEEK - 6 * DAY,
    to: newest - index * WEEK,
    projects: 0,
    programs: new Map(),
  }));
  for (const project of projects) {
    const week = list[Math.floor((newest - project.approvedAt) / WEEK)];
    if (!week) continue;
    week.projects += 1;
    week.programs.set(project.program, (week.programs.get(project.program) || 0) + 1);
  }
  return list.reverse().map((week) => ({
    ...week,
    programs: [...week.programs]
      .sort(([, a], [, b]) => b - a)
      .slice(0, TOP_IN_WEEK)
      .map(([name, total]) => ({ name, projects: total })),
  }));
}

function programTotals(projects) {
  const totals = new Map();
  for (const project of projects) {
    const key = nameKey(project.program);
    if (!totals.has(key)) totals.set(key, { key, name: project.program, projects: 0, hours: 0, timed: 0 });
    const total = totals.get(key);
    total.projects += 1;
    total.hours += project.hours;
    if (project.hours > 0) total.timed += 1;
  }
  return [...totals.values()].map(({ timed, ...total }) => ({
    ...total,
    average: timed >= ENOUGH_TO_AVERAGE ? Math.round((total.hours / timed) * 10) / 10 : null,
  }));
}

function countryTotals(projects) {
  const totals = new Map();
  for (const project of projects) {
    for (const code of project.countries) totals.set(code, (totals.get(code) || 0) + 1);
  }
  return [...totals]
    .map(([code, total]) => ({ code, name: countryName(code), projects: total }))
    .sort((a, b) => b.projects - a.projects || a.name.localeCompare(b.name));
}

function records(projects) {
  const byDay = new Map();
  for (const { approvedAt } of projects) byDay.set(approvedAt, (byDay.get(approvedAt) || 0) + 1);
  const [day, total] = [...byDay].reduce((best, entry) => (entry[1] > best[1] ? entry : best));

  // A folder inside a shared repo doesn't earn that repo's stars.
  const ownRepos = projects.filter((project) => {
    const repo = repoOf(project.code);
    return repo && !repo.folder && repo.owner.toLowerCase() !== "hackclub";
  });
  return {
    day: { at: day, projects: total },
    hours: highest(projects, "hours"),
    stars: ownRepos.length ? highest(ownRepos, "stars") : null,
  };
}

function highest(projects, field) {
  const best = projects.reduce((top, project) => (project[field] > top[field] ? project : top));
  return { id: best.id, title: best.title || `${best.program} project`, program: best.program, value: best[field] };
}
