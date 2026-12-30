import { addChoices, isFiltered, startFilters } from "/filters.js";
import { followButton, startFollows } from "/follow.js";
import { count, DAY, getJson, plainText, textLink, today } from "/helpers.js";
import { drawProgram } from "/program-art.js";

const TYPE_NAMES = { Gamedev: "Games", CAD: "3D design" };
const NO_END = "9999";
const SORTS = {
  ending: (a, b) => (a.end || NO_END).localeCompare(b.end || NO_END),
  name: (a, b) => a.name.localeCompare(b.name, "en", { sensitivity: "base" }),
};

const byId = (id) => document.getElementById(id);
const form = byId("program-filters");
const list = byId("programs-list");

export async function showPrograms(follows) {
  document.title = "YSWS programs";
  byId("programs").hidden = false;
  startFollows(follows);
  let programs;
  try {
    ({ programs } = await getJson("/api/programs"));
  } catch (error) {
    console.error(error);
    byId("programs-summary").textContent = "Couldn't load the programs. Refresh the page to try again.";
    return;
  }

  const types = [...new Set(programs.flatMap((program) => program.types))].filter((type) => type !== "Other").sort();
  addChoices(form.elements.type, types.map((type) => [TYPE_NAMES[type] || type, type]));
  // Every square is made once and only moves, so its pictures don't load again.
  const cards = new Map(programs.map((program) => [program, programCard(program)]));
  startFilters(form, byId("programs-clear"), () => {
    const { found, unclear } = filtered(programs);
    byId("programs-summary").textContent = `${count(found.length, "program")} ${isFiltered(form) ? "found" : "running now"}`;
    list.replaceChildren(...found.map((program) => cards.get(program)));
    showUnclear(unclear);
  });
  // Going back from a program returns to the same place in the list.
  list.addEventListener("click", () => history.replaceState({ listScroll: scrollY }, ""));
}

// Some programs don't say what to make, or are too new for an average. They are neither a match nor ruled out.
function filtered(programs) {
  const words = plainText(form.elements.q.value).split(/\s+/).filter(Boolean);
  const { type, ends, hours } = Object.fromEntries(new FormData(form));
  const found = [];
  const unclear = [];
  for (const program of programs) {
    const content = plainText(`${program.name} ${program.description}`);
    const answers = [
      words.every((word) => content.includes(word)),
      !type || (program.types.length ? program.types.includes(type) : null),
      !ends || endsWithin(program, ends),
      !hours || (program.hours === null ? null : isBetween(program.hours, hours)),
    ];
    if (answers.includes(false)) continue;
    (answers.includes(null) ? unclear : found).push(program);
  }
  const sort = SORTS[form.elements.sort.value];
  return { found: sort ? found.sort(sort) : found, unclear };
}

function endsWithin({ end }, wanted) {
  if (wanted === "never") return !end;
  if (!end) return false;
  const days = Math.round((Date.parse(end) - today()) / DAY);
  return wanted === "later" ? days > 30 : days <= Number(wanted);
}

function isBetween(hours, wanted) {
  const [from, to] = wanted.split("-");
  return hours >= Number(from) && (!to || hours < Number(to));
}

function showUnclear(programs) {
  const note = byId("programs-unclear");
  note.hidden = !programs.length;
  note.replaceChildren("Might fit too, but there isn't enough information: ");
  programs.forEach((program, index) => {
    note.append(index ? ", " : "", textLink(program.name, `/programs/${program.slug}`));
  });
}

function programCard(program) {
  const item = document.createElement("li");
  item.className = "program-item";
  const card = document.createElement("a");
  card.className = "program";
  card.href = `/programs/${program.slug}`;
  drawProgram(card, program);
  item.append(card, ...followButton(program));
  return item;
}
