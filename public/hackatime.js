import { count, getJson, outsideLink, pair, picture, rankRow } from "/helpers.js";
import { startLiveMap } from "/live-map.js";

const REFRESH = 5 * 60 * 1000;
const PEOPLE_SHOWN = 24;

const byId = (id) => document.getElementById(id);
const country = byId("hacking-country");
const peopleList = byId("hacking-list");
const morePeople = byId("hacking-more");
const boardForm = byId("board-form");
const rows = byId("board-rows");
const moreRows = byId("board-more");

let people = [];
// How many people are hacking in each country, by its code.
let totals = new Map();
let drawLights;
let showEveryone = false;
let latest = 0;
let typing;

export function showHackatime() {
  document.title = "Hackatime";
  byId("hackatime").hidden = false;

  country.addEventListener("change", chooseCountry);
  morePeople.addEventListener("click", () => {
    showEveryone = true;
    drawPeople();
  });

  boardForm.addEventListener("submit", (event) => event.preventDefault());
  boardForm.addEventListener("change", () => loadBoard());
  boardForm.elements.q.addEventListener("input", () => {
    clearTimeout(typing);
    typing = setTimeout(loadBoard, 300);
  });
  moreRows.addEventListener("click", () => loadBoard(rows.children.length));

  loadOverview();
  loadBoard();
  loadHistory();
  setInterval(() => {
    if (document.hidden) return;
    loadOverview();
    loadHistory();
  }, REFRESH);
}

function chooseCountry() {
  showEveryone = false;
  drawPeople();
  drawMap();
}

async function drawMap() {
  byId("live").hidden = !totals.size;
  if (!totals.size) return;
  try {
    drawLights ??= startLiveMap(byId("live-map"), {
      onPoint: readMap,
      onPick: (code) => {
        country.value = country.value === code ? "" : code;
        chooseCountry();
        if (country.value) byId("hacking").scrollIntoView({ block: "nearest" });
      },
    });
    (await drawLights)(totals, country.value);
    readMap();
  } catch (error) {
    // The next refresh tries again.
    drawLights = null;
    console.error(error);
    byId("live-reading").textContent = "Couldn't load the map.";
  }
}

function readMap(code = country.value) {
  const place = totals.get(code);
  byId("live-reading").textContent = place
    ? `${place.name}: ${count(place.people, "person", "people")}`
    : `${count(totals.size, "country", "countries")} right now. Pick one to see who is hacking there.`;
}

async function loadOverview() {
  try {
    const { hacking, dayHours, weekHours, people: found } = await getJson("/api/hackatime");
    const numbers = [
      [hacking === 1 ? "person hacking right now" : "people hacking right now", hacking],
      ["hours in the last 24 hours", dayHours],
      ["hours in the last 7 days", weekHours],
    ].filter(([, value]) => value !== null);
    byId("hackatime-numbers").hidden = !numbers.length;
    byId("hackatime-numbers").replaceChildren(
      ...numbers.map(([label, value]) => pair(label, value.toLocaleString("en-US"))),
    );
    if (!found) throw new Error("Hackatime didn't list who is hacking");
    people = found;
    fillCountries();
    drawPeople();
    drawMap();
  } catch (error) {
    console.error(error);
    if (!people.length) byId("hacking-status").textContent = "Couldn't reach Hackatime. Refresh the page to try again.";
  }
}

function fillCountries() {
  const chosen = country.value;
  totals = new Map();
  for (const { country: code, countryName } of people) {
    if (!code) continue;
    totals.set(code, { name: countryName, people: (totals.get(code)?.people || 0) + 1 });
  }
  const options = [...totals]
    .sort(([, a], [, b]) => b.people - a.people || a.name.localeCompare(b.name))
    .map(([code, { name, people: total }]) => new Option(`${name} (${total})`, code));
  country.replaceChildren(new Option("All countries", ""), ...options);
  country.value = totals.has(chosen) ? chosen : "";
}

function drawPeople() {
  const found = people.filter((person) => !country.value || person.country === country.value);
  const shown = showEveryone ? found : found.slice(0, PEOPLE_SHOWN);
  byId("hacking-status").textContent = found.length ? "" : "Nobody is hacking right now.";
  peopleList.replaceChildren(...shown.map(personCard));
  morePeople.hidden = shown.length === found.length;
  morePeople.textContent = `Show all ${found.length}`;
}

function personCard({ name, avatar, countryName, project, repo }) {
  const card = document.createElement("li");
  card.className = "hacker";
  const text = document.createElement("div");
  text.append(line("hacker-name", name), line("hacker-country", countryName));
  if (project) text.append(line("hacker-project", repo ? outsideLink(project, repo) : project));
  card.append(picture(avatar), text);
  return card;
}

function line(className, content) {
  const paragraph = document.createElement("p");
  paragraph.className = className;
  paragraph.dir = "auto";
  paragraph.append(content);
  return paragraph;
}

async function loadBoard(start = 0) {
  clearTimeout(typing);
  const turn = (latest += 1);
  const status = byId("board-status");
  const query = new URLSearchParams(new FormData(boardForm));
  if (start) query.set("start", start);
  if (!rows.children.length) status.textContent = "Loading the leaderboard…";
  try {
    const board = await getJson(`/api/hackatime/leaderboard?${query}`);
    if (turn !== latest) return;
    status.textContent = query.get("q").trim()
      ? `${count(board.total, "person", "people")} found`
      : `${count(board.total, "person", "people")} coded in the last ${query.get("period") === "weekly" ? "7 days" : "24 hours"}`;
    const fresh = board.rows.map((row) => boardRow(row, board.topSeconds));
    if (start) rows.append(...fresh);
    else rows.replaceChildren(...fresh);
    byId("board-table").hidden = !rows.children.length;
    moreRows.hidden = rows.children.length >= board.total;
  } catch (error) {
    if (turn !== latest) return;
    console.error(error);
    status.textContent = "Couldn't load the leaderboard. Refresh the page to try again.";
  }
}

function boardRow({ rank, name, avatar, seconds }, topSeconds) {
  const label = document.createElement("span");
  label.className = "board-name";
  label.dir = "auto";
  label.textContent = name;
  const who = document.createDocumentFragment();
  who.append(picture(avatar), label);
  return rankRow(rank, who, seconds / topSeconds, duration(seconds));
}

function duration(seconds) {
  const minutes = Math.floor(seconds / 60);
  return minutes < 60 ? `${minutes}m` : `${Math.floor(minutes / 60).toLocaleString("en-US")}h ${minutes % 60}m`;
}

async function loadHistory() {
  try {
    const { points, step } = await getJson("/api/hackatime/history");
    const { drawChart } = await import("/chart.js");
    drawChart(byId("chart-hacking"), points, step, (point) => point.hacking, (value) => count(value, "person", "people"));
    drawChart(byId("chart-hours"), points, step, (point) => point.dayHours, (value) => count(value, "hour"));
  } catch (error) {
    console.error(error);
  }
}
