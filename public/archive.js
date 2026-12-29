import { addChoices, growingList, isFiltered, startFilters } from "/filters.js";
import { count, dateRange, getJson, outsideLink, plainText } from "/helpers.js";
import { drawProgram } from "/program-art.js";

const SORTS = {
  oldest: (a, b) => a.end.localeCompare(b.end) || a.name.localeCompare(b.name),
  name: (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
};

const byId = (id) => document.getElementById(id);
const form = byId("archive-filters");

export async function showArchive() {
  document.title = "Archive";
  byId("archive").hidden = false;
  // Both lists arrive with the most recently ended first.
  let programs;
  let plain;
  try {
    ({ programs, plain } = await getJson("/api/archive"));
  } catch (error) {
    console.error(error);
    byId("archive-summary").textContent = "Couldn't load the archive. Refresh the page to try again.";
    return;
  }

  const all = [...programs, ...plain];
  addChoices(form.elements.year, [...new Set(all.map(yearOf))].sort().reverse().map((year) => [year]));
  addChoices(form.elements.type, [...new Set(all.flatMap(({ types }) => types))].sort().map((type) => [type]));

  const drawPrograms = growingList(byId("archive-list"), byId("archive-more"), programCard);
  startFilters(form, byId("archive-clear"), () => {
    const found = filtered(programs);
    const others = filtered(plain);
    const total = count(found.length + others.length, "program");
    byId("archive-summary").textContent = isFiltered(form) ? `${total} found` : `${total} that ended`;
    drawPrograms(found);
    byId("archive-plain").hidden = !others.length;
    byId("archive-plain-list").replaceChildren(...others.map(plainItem));
  });
}

function filtered(all) {
  const words = plainText(form.elements.q.value).split(/\s+/).filter(Boolean);
  const year = form.elements.year.value;
  const type = form.elements.type.value;
  const matches = all.filter((program) => {
    if (year && yearOf(program) !== year) return false;
    if (type && !program.types.includes(type)) return false;
    const content = plainText(`${program.name} ${program.description}`);
    return words.every((word) => content.includes(word));
  });
  const sort = SORTS[form.elements.sort.value];
  return sort ? matches.sort(sort) : matches;
}

function programCard(program) {
  const item = document.createElement("li");
  item.className = "program-item";
  const card = document.createElement("a");
  card.className = "archive-card";
  card.href = `/programs/${program.slug}`;
  const square = document.createElement("span");
  square.className = "program";
  // The name is written under the square.
  square.setAttribute("aria-hidden", "true");
  drawProgram(square, program);
  card.append(square, line("archive-name", program.name), line("archive-dates", dateRange(program)));
  item.append(card);
  return item;
}

function line(className, text) {
  const element = document.createElement("span");
  element.className = className;
  element.textContent = text;
  return element;
}

function plainItem(program) {
  const item = document.createElement("li");
  const label = program.address ? outsideLink(program.name, program.address) : document.createElement("span");
  label.textContent = program.name;
  label.classList.add("moment", "moment-starts");
  label.title = dateRange(program);
  item.append(label);
  return item;
}

function yearOf({ end }) {
  return end.slice(0, 4);
}
