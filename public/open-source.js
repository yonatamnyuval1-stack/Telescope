import { addChoices, growingList, isFiltered, startFilters } from "/filters.js";
import { ago, count, DAY, getJson, outsideLink, pair, plainText } from "/helpers.js";

const LANGUAGES_SHOWN = 8;
const TASKS_SHOWN = 6;
const SORTS = {
  stars: (a, b) => b.stars - a.stars,
  name: (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
};

const byId = (id) => document.getElementById(id);
const form = byId("repo-filters");

export async function showOpenSource() {
  document.title = "Open source";
  byId("open-source").hidden = false;
  let repos;
  let tasks;
  try {
    ({ repos, tasks } = await getJson("/api/open-source"));
  } catch (error) {
    console.error(error);
    byId("open-source-status").textContent = "Couldn't load the repos from GitHub. Try again in a few minutes.";
    return;
  }

  byId("open-source-status").textContent = "The code Hack Club shares on GitHub";
  byId("open-source-numbers").replaceChildren(
    ...[
      ["public repos", repos.length],
      ["updated in the last 7 days", repos.filter((repo) => age(repo) < 7 * DAY).length],
      ["stars together", repos.reduce((sum, { stars }) => sum + stars, 0)],
    ].map(([label, value]) => pair(label, value.toLocaleString("en-US"))),
  );
  showTasks(tasks);
  const languages = byLanguage(repos);
  showLanguages(languages);
  addChoices(form.elements.language, languages.map(([language]) => language).sort().map((language) => [language]));
  byId("open-source-content").hidden = false;

  const draw = growingList(byId("repo-list"), byId("repo-more"), repoCard);
  startFilters(form, byId("repo-clear"), () => {
    const found = filtered(repos);
    byId("repo-summary").textContent = `${count(found.length, "repo")}${isFiltered(form) ? " found" : ""}`;
    draw(found);
  });
}

function showTasks(tasks) {
  const list = byId("task-list");
  const more = byId("task-more");
  byId("task-note").textContent = tasks.length
    ? "Open, not assigned to anyone, and active in the last year. Read the comments before you start, someone may already be on it."
    : "No open tasks right now.";
  const draw = (shown) => {
    list.replaceChildren(...shown.map(taskItem));
    more.hidden = shown.length === tasks.length;
    more.textContent = `Show all ${tasks.length}`;
  };
  more.addEventListener("click", () => draw(tasks));
  draw(tasks.slice(0, TASKS_SHOWN));
}

function taskItem({ title, address, repo, labels, updatedAt }) {
  const item = document.createElement("li");
  const link = outsideLink(title, address);
  link.dir = "auto";
  item.append(link, line("movement-detail", `${repo}, ${labels.join(", ")}, updated ${ago(updatedAt)}`));
  return item;
}

function byLanguage(repos) {
  const totals = new Map();
  for (const { language } of repos) if (language) totals.set(language, (totals.get(language) || 0) + 1);
  return [...totals].sort((a, b) => b[1] - a[1]);
}

function showLanguages(languages) {
  byId("repo-languages").replaceChildren(
    ...languages.slice(0, LANGUAGES_SHOWN).map(([language, total]) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "text-button";
      button.textContent = language;
      button.addEventListener("click", () => {
        form.elements.language.value = language;
        form.dispatchEvent(new Event("input"));
        byId("repos").scrollIntoView();
      });
      const bar = line("hour-bar", "");
      bar.style.width = `${(total / languages[0][1]) * 100}%`;
      item.append(button, line("", count(total, "repo")), bar);
      return item;
    }),
  );
}

function filtered(repos) {
  const words = plainText(form.elements.q.value).split(/\s+/).filter(Boolean);
  const language = form.elements.language.value;
  const show = form.elements.show.value;
  const matches = repos.filter((repo) => {
    if (language && repo.language !== language) return false;
    if (show === "active" && (repo.archived || age(repo) > 365 * DAY)) return false;
    if (show === "archived" && !repo.archived) return false;
    const content = plainText(`${repo.name} ${repo.description}`);
    return words.every((word) => content.includes(word));
  });
  // The repos arrive with the latest push first.
  const sort = SORTS[form.elements.sort.value];
  return sort ? matches.sort(sort) : matches;
}

function repoCard({ name, address, description, language, stars, pushedAt, archived, fork }) {
  const card = document.createElement("li");
  card.className = "project";
  const text = document.createElement("div");
  text.className = "project-text";
  const title = document.createElement("h3");
  title.className = "project-title";
  title.append(outsideLink(name, address, "project-open"));
  const about = document.createElement("p");
  about.className = "project-description";
  about.dir = "auto";
  about.textContent = description;
  const kind = [language, stars && count(stars, "star"), archived && "archived", fork && "fork"];
  text.append(
    title,
    line("project-source", kind.filter(Boolean).join(", ")),
    line("project-approved", `Updated ${ago(pushedAt)}`),
    about,
  );
  card.append(text);
  return card;
}

function line(className, text) {
  const element = document.createElement("span");
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function age({ pushedAt }) {
  return Date.now() - Date.parse(pushedAt);
}
