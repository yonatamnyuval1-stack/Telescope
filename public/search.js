import { whereabouts } from "/hackathon-card.js";
import { count, countdown, dollars, formatDate, getJson, textLink } from "/helpers.js";
import { projectName } from "/project-card.js";

const TITLES = {
  programs: "Programs",
  countries: "Countries",
  hackathons: "Hackathons",
  projects: "Projects",
  repos: "Hack Club's repos",
  organizations: "Organizations on HCB",
};
// These kinds have a page that can show the whole search.
const SEE_ALL = {
  projects: { one: "project", page: "/projects" },
  hackathons: { one: "hackathon", page: "/hackathons" },
  repos: { one: "repo", page: "/open-source" },
  organizations: { one: "organization", page: "/money" },
};
const SHORTEST = 2;

const byId = (id) => document.getElementById(id);
const form = byId("search");
const input = byId("search-input");
const panel = byId("search-panel");
const status = byId("search-status");
const list = byId("search-list");

let typing;
let latest = 0;
// What the results on screen were found for.
let answered = "";
let active = null;

export function startSearch() {
  form.hidden = false;
  form.addEventListener("submit", openActive);
  form.addEventListener("focusout", (event) => {
    if (!form.contains(event.relatedTarget)) close();
  });
  input.addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(search, 150);
  });
  input.addEventListener("focus", search);
  input.addEventListener("keydown", moveWithKeys);
  // Keeps the focus in the search box while a result is being clicked.
  panel.addEventListener("mousedown", (event) => event.preventDefault());
  list.addEventListener("pointermove", (event) => {
    const option = event.target.closest("a");
    if (option && option !== active) activate(option);
  });
  list.addEventListener("click", (event) => {
    if (event.target.closest("a")) close();
  });
}

async function search() {
  clearTimeout(typing);
  const wanted = input.value.trim();
  const turn = (latest += 1);
  if (wanted.length < SHORTEST) {
    answered = "";
    close();
    return;
  }
  if (wanted === answered) {
    open();
    return;
  }

  try {
    const { groups } = await getJson(`/api/search?q=${encodeURIComponent(wanted)}`);
    if (turn !== latest) return;
    answered = wanted;
    list.replaceChildren(...groups.map((group) => groupOf(group, wanted)));
    status.textContent = groups.length ? "" : `Nothing found for “${wanted}”`;
  } catch (error) {
    if (turn !== latest) return;
    console.error(error);
    answered = "";
    list.replaceChildren();
    status.textContent = "Couldn't search. Try again in a moment.";
  }
  options().forEach((option, index) => {
    option.id = `search-option-${index}`;
  });
  activate(options()[0]);
  if (form.contains(document.activeElement)) open();
}

function groupOf({ kind, total, items }, wanted) {
  const group = document.createElement("div");
  group.setAttribute("role", "group");
  group.setAttribute("aria-label", TITLES[kind]);
  const title = document.createElement("p");
  title.className = "search-title";
  title.setAttribute("aria-hidden", "true");
  title.textContent = TITLES[kind];
  group.append(title, ...items.map(optionFor[kind]));
  if (SEE_ALL[kind] && total > items.length) {
    const { one, page } = SEE_ALL[kind];
    const all = option(`See all ${count(total, one)}`, "", `${page}?${new URLSearchParams({ q: wanted })}`);
    all.classList.add("search-all");
    group.append(all);
  }
  return group;
}

const optionFor = {
  programs: (program) => option(program.name, programTiming(program), program.address),
  countries: (country) =>
    option(country.label, count(country.projects, "project"), `/countries/${country.value}`),
  hackathons: (hackathon) =>
    option(hackathon.name, `${formatDate(hackathon.start)}, ${whereabouts(hackathon)}`, hackathon.address),
  projects: (project) =>
    option(projectName(project), [...project.authors, project.program].join(", "), `/projects/${project.id}`),
  repos: (repo) => option(repo.name, repo.description, repo.address),
  organizations: (organization) => option(organization.name, `${dollars(organization.left)} balance`, organization.address),
};

function programTiming({ status: stage, start, end }) {
  if (stage === "upcoming") return `Starts ${formatDate(start)}`;
  if (stage === "ended") return end ? `Ended ${formatDate(end)}` : "Ended";
  return countdown(end);
}

function option(name, detail, address) {
  const link = textLink("", address);
  link.className = "search-option";
  link.tabIndex = -1;
  link.setAttribute("role", "option");
  link.setAttribute("aria-selected", "false");
  if (!address.startsWith("/")) {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  }
  for (const [className, text] of [["search-name", name], ["search-detail", detail]]) {
    if (!text) continue;
    const part = document.createElement("span");
    part.className = className;
    part.dir = "auto";
    part.textContent = text;
    link.append(part);
  }
  return link;
}

function moveWithKeys(event) {
  if (event.isComposing) return;
  if (event.key === "Escape" && !panel.hidden) {
    // The first Escape only closes the results. The next one clears the box.
    event.preventDefault();
    close();
    return;
  }
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  if (panel.hidden) {
    search();
    return;
  }
  const all = options();
  if (!all.length) return;
  activate(all[(all.indexOf(active) + step + all.length) % all.length]);
  active.scrollIntoView({ block: "nearest" });
}

// Enter can come before the results of the last letters do.
async function openActive(event) {
  event.preventDefault();
  if (input.value.trim() !== answered || panel.hidden) await search();
  if (!panel.hidden) active?.click();
}

function options() {
  return [...list.querySelectorAll("a")];
}

function activate(option) {
  active?.setAttribute("aria-selected", "false");
  active = option || null;
  active?.setAttribute("aria-selected", "true");
  if (active) input.setAttribute("aria-activedescendant", active.id);
  else input.removeAttribute("aria-activedescendant");
}

function open() {
  panel.hidden = false;
  input.setAttribute("aria-expanded", "true");
}

function close() {
  clearTimeout(typing);
  latest += 1;
  panel.hidden = true;
  input.setAttribute("aria-expanded", "false");
}
