import { hackathonCard } from "/hackathon-card.js";
import { count, countdown, getJson, outsideLink, pair, shortDate, startsIn, textLink, today } from "/helpers.js";
import { drawProgram } from "/program-art.js";
import { projectCard } from "/project-card.js";

const ENDING_SHOWN = 4;
// Hackatime counts again about every five minutes.
const HACKING_EVERY = 5 * 60 * 1000;

// These two share a row when they are next to each other.
const HALVES = new Set(["starting", "week"]);

let parts = [];
let filled = null;

const byId = (id) => document.getElementById(id);

export async function showHome(chosen) {
  parts = chosen;
  byId("home").hidden = false;
  let home;
  try {
    home = await getJson("/api/home");
  } catch (error) {
    console.error(error);
    byId("home-status").textContent = "Couldn't load the dashboard. Refresh the page to try again.";
    return;
  }

  showNumbers(home);
  filled = new Set(["numbers"]);
  if (showEnding(home.ending)) filled.add("ending");
  fill("starting", "starting-list", home.starting.map(startingRow));
  fill("week", "week-facts", home.week?.projects ? weekFacts(home.week) : []);
  fill("projects", "home-projects-list", home.projects.map(projectCard));
  fill("hackathons", "home-hackathons-list", home.hackathons.map(hackathonCard));
  arrangeHome(parts);
}

// Puts the parts in the chosen order. The settings call this again after every change.
export function arrangeHome(chosen) {
  parts = chosen;
  if (!filled) return;
  for (const { id, shown } of parts) {
    const section = byId(`home-${id}`);
    section.hidden = !shown || !filled.has(id);
    section.classList.remove("home-half");
    byId("home-content").append(section);
  }
  const visible = parts.filter(({ id }) => !byId(`home-${id}`).hidden).map(({ id }) => id);
  const place = visible.findIndex((id, index) => HALVES.has(id) && HALVES.has(visible[index + 1]));
  if (place >= 0) for (const id of HALVES) byId(`home-${id}`).classList.add("home-half");

  byId("home-content").hidden = !visible.length;
  byId("home-status").hidden = visible.length > 0;
  byId("home-status").textContent = "Everything here is turned off. Turn parts back on in Settings.";
}

function fill(part, list, items) {
  if (items.length) filled.add(part);
  byId(list).replaceChildren(...items);
}

function showNumbers({ running, week }) {
  // Hackatime can take a while to answer, so its number arrives after the rest of the page.
  const hacking = numberLink("people hacking now", "…", "/hackatime");
  const numbers = [hacking];
  if (running !== null) numbers.push(numberLink("programs running", running, "/programs"));
  if (week) numbers.push(numberLink("projects approved in the last 7 days", week.projects, "/projects?days=7"));
  byId("home-numbers").replaceChildren(...numbers);

  const update = async () => {
    const amount = hacking.querySelector("dd");
    try {
      const { hacking: people } = await getJson("/api/hackatime");
      if (people !== null) amount.textContent = people.toLocaleString("en-US");
    } catch (error) {
      console.error(error);
    }
    if (amount.textContent === "…") amount.textContent = "–";
  };
  update();
  setInterval(update, HACKING_EVERY);
}

function numberLink(label, value, address) {
  const group = pair("", value.toLocaleString("en-US"));
  group.querySelector("dt").append(textLink(label, address));
  return group;
}

function showEnding(programs) {
  const [first, ...next] = programs.filter(({ end }) => Date.parse(end) >= today()).slice(0, ENDING_SHOWN);
  if (!first) return false;
  drawProgram(byId("ending-art"), first);
  byId("ending-left").textContent = countdown(first.end);
  byId("ending-name").textContent = first.name;
  byId("ending-description").textContent = first.description;
  byId("ending-open").href = `/programs/${first.slug}`;
  byId("ending-list").replaceChildren(...next.map(endingSquare));
  return true;
}

function endingSquare(program) {
  const item = document.createElement("li");
  item.className = "program-item";
  const square = document.createElement("a");
  square.className = "program";
  square.href = `/programs/${program.slug}`;
  drawProgram(square, program);
  const flag = document.createElement("p");
  flag.className = "card-flag";
  flag.textContent = countdown(program.end);
  item.append(square, flag);
  return item;
}

function startingRow({ name, description, start, address }) {
  const row = document.createElement("li");
  const date = document.createElement("time");
  date.dateTime = start;
  const [month, day] = shortDate(start).split(" ");
  const number = document.createElement("b");
  number.textContent = day;
  date.append(month, number);

  const text = document.createElement("div");
  const title = line(address ? outsideLink(name, address) : name);
  title.className = "starting-name";
  text.append(title);
  if (description) text.append(line(description));
  row.append(date, text, line(startsIn(Date.parse(start))));
  return row;
}

function line(content) {
  const element = document.createElement("p");
  element.append(content);
  return element;
}

function weekFacts({ projects, before, hours, program, country }) {
  const facts = [
    pair("Compared with the 7 days before", comparison(projects - before)),
    pair("Time spent on them", count(hours, "hour")),
    pair("Top program", ranked(program, { program: program.key })),
  ];
  if (country) facts.push(pair("Top country", ranked(country, { country: country.code })));
  return facts;
}

function comparison(difference) {
  if (!difference) return "The same number of projects";
  const kind = difference > 0 ? "more" : "fewer";
  return count(Math.abs(difference), `${kind} project`);
}

function ranked({ name, projects }, filter) {
  const content = document.createDocumentFragment();
  const address = `/projects?${new URLSearchParams({ ...filter, days: 7 })}`;
  content.append(textLink(name, address), `, ${count(projects, "project")}`);
  return content;
}
