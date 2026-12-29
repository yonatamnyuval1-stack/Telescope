import { count, getJson, textLink } from "/helpers.js";
import { projectCard } from "/project-card.js";

const byId = (id) => document.getElementById(id);
const section = byId("projects");
const form = byId("project-filters");
const list = byId("projects-list");
const summary = byId("projects-summary");
const clear = byId("projects-clear");
const pageLinks = byId("projects-pages");

let latest = 0;
let typing;
let choicesReady;

// The address holds the filters and the page, so Back, refresh and shared links all keep them.
export async function showProjects() {
  section.hidden = false;
  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("change", applyFilters);
  form.elements.q.addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(applyFilters, 300);
  });
  clear.addEventListener("click", () => {
    for (const field of form.elements) field.value = "";
    applyFilters();
  });
  pageLinks.addEventListener("click", openPage);
  list.addEventListener("click", rememberScroll);
  addEventListener("popstate", () => {
    fillForm();
    load(history.state?.listScroll);
  });

  fillForm();
  choicesReady = loadChoices();
  await load(history.state?.listScroll);
}

async function loadChoices() {
  try {
    const { programs, countries } = await getJson("/api/projects/filters");
    addChoices(form.elements.program, programs);
    addChoices(form.elements.country, countries);
    fillForm();
  } catch (error) {
    console.error(error);
  }
}

function addChoices(select, choices) {
  for (const { value, label, projects } of choices) {
    select.append(new Option(`${label} (${projects.toLocaleString("en-US")})`, value));
  }
}

function fillForm() {
  const query = new URLSearchParams(location.search);
  for (const field of form.elements) {
    // The search box keeps what is being typed.
    if (field !== document.activeElement || field.type !== "search") field.value = query.get(field.name) || "";
  }
}

async function applyFilters() {
  clearTimeout(typing);
  // Until its choices arrive, a list can't show the filter that is in the address.
  await choicesReady;
  const query = new URLSearchParams();
  for (const [name, value] of new FormData(form)) {
    if (value.trim()) query.set(name, value.trim());
  }
  if (addressFor(query) === location.pathname + location.search) return;
  history.pushState(null, "", addressFor(query));
  load();
}

function openPage(event) {
  const link = event.target.closest("a");
  if (!link || event.ctrlKey || event.metaKey || event.shiftKey) return;
  event.preventDefault();
  rememberScroll();
  history.pushState(null, "", link.href);
  load(0);
}

function rememberScroll() {
  history.replaceState({ listScroll: scrollY }, "");
}

async function load(scroll) {
  const turn = (latest += 1);
  list.setAttribute("aria-busy", "true");
  if (!list.children.length) summary.textContent = "Loading projects…";
  try {
    const result = await getJson(`/api/projects${location.search}`);
    if (turn !== latest) return;
    const filtered = [...new URLSearchParams(location.search).keys()].some((name) => name !== "sort" && name !== "page");
    summary.textContent = filtered
      ? `${count(result.total, "project")} found`
      : `${count(result.total, "project")} approved in the last ${result.days} days`;
    clear.hidden = !filtered;
    list.replaceChildren(...result.projects.map(projectCard));
    pageLinks.replaceChildren(...linksTo(result.page, result.pages));
    if (scroll !== undefined) scrollTo(0, scroll);
  } catch (error) {
    if (turn !== latest) return;
    console.error(error);
    summary.textContent = "Couldn't load the projects. Refresh the page to try again.";
    list.replaceChildren();
    pageLinks.replaceChildren();
  } finally {
    if (turn === latest) list.removeAttribute("aria-busy");
  }
}

// Previous, the first page, the pages around this one, the last page, Next.
function linksTo(page, pages) {
  if (pages === 1) return [];
  const numbers = [...new Set([1, page - 1, page, page + 1, pages])].filter((n) => n >= 1 && n <= pages);
  const items = [];
  if (page > 1) items.push(pageLink("Previous", page - 1));
  numbers.forEach((number, index) => {
    if (index && number - numbers[index - 1] > 1) items.push(gap());
    items.push(pageLink(number, number, number === page));
  });
  if (page < pages) items.push(pageLink("Next", page + 1));
  return items;
}

function pageLink(label, page, isCurrent = false) {
  const query = new URLSearchParams(location.search);
  query.delete("page");
  if (page > 1) query.set("page", page);
  const link = textLink(label, addressFor(query));
  link.className = "page-link";
  if (isCurrent) link.setAttribute("aria-current", "page");
  if (typeof label === "number") link.setAttribute("aria-label", `Page ${label}`);
  return link;
}

function gap() {
  const dots = document.createElement("span");
  dots.textContent = "…";
  return dots;
}

function addressFor(query) {
  return query.size ? `/projects?${query}` : "/projects";
}
