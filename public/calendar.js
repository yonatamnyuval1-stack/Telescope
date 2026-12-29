import { DAY, countdown, dateRange, formatDate, getJson, outsideLink, startsIn, textLink, today } from "/helpers.js";

// The timeline shows this much around today.
const DAYS_BEFORE = 30;
const DAYS_AFTER = 120;

const byId = (id) => document.getElementById(id);

let programs = [];
let hackathons = [];
let month;

export async function showCalendar() {
  document.title = "Calendar";
  byId("calendar").hidden = false;
  try {
    ({ programs, hackathons } = await getJson("/api/calendar"));
  } catch (error) {
    console.error(error);
    byId("calendar-status").textContent = "Couldn't load the calendar. Refresh the page to try again.";
    return;
  }

  byId("calendar-status").hidden = true;
  byId("month-previous").addEventListener("click", () => openMonth(-1));
  byId("month-next").addEventListener("click", () => openMonth(1));
  byId("month-today").addEventListener("click", () => openMonth(0));
  openMonth(0);
  drawTimeline();
  drawEndless();
  byId("calendar-content").hidden = false;
}

// Moves by whole months, or back to the current one.
function openMonth(step) {
  const now = new Date(today());
  month = step
    ? Date.UTC(new Date(month).getUTCFullYear(), new Date(month).getUTCMonth() + step, 1)
    : Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1);

  const first = new Date(month);
  const next = Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 1);
  const dates = [...programs, ...hackathons].flatMap(({ start, end }) => [start, end]).filter(Boolean).map(Date.parse);
  byId("month-title").textContent = first.toLocaleDateString("en-US", { month: "long", year: "numeric", timeZone: "UTC" });
  byId("month-previous").disabled = Math.min(...dates) >= month;
  byId("month-next").disabled = Math.max(...dates) < next;
  byId("month-today").hidden = month <= today() && today() < next;

  const weeks = [];
  for (let day = month - first.getUTCDay() * DAY; day < next; day += 7 * DAY) {
    const row = document.createElement("tr");
    row.append(...Array.from({ length: 7 }, (_, index) => dayCell(day + index * DAY, next)));
    weeks.push(row);
  }
  byId("month-days").replaceChildren(...weeks);
}

function dayCell(day, next) {
  const cell = document.createElement("td");
  if (day < month || day >= next) return cell;
  const date = new Date(day).toISOString().slice(0, 10);
  const number = document.createElement("time");
  number.dateTime = date;
  number.textContent = new Date(day).getUTCDate();
  // Only a phone shows it, where the month is a list without columns.
  const weekday = document.createElement("span");
  weekday.className = "month-weekday";
  weekday.textContent = new Date(day).toLocaleDateString("en-US", { weekday: "short", timeZone: "UTC" });
  cell.append(weekday, number);
  cell.className = "month-day";
  if (day === today()) cell.setAttribute("aria-current", "date");

  const moments = [
    ...programs.filter((program) => program.end === date).map((program) => [program, "ends"]),
    ...programs.filter((program) => program.start === date).map((program) => [program, "starts"]),
  ];
  const starting = hackathons.filter((hackathon) => hackathon.start === date);
  if (moments.length || starting.length) {
    const list = document.createElement("ul");
    list.append(...moments.map(([program, change]) => momentItem(program, change, day)), ...starting.map(hackathonItem));
    cell.append(list);
  }
  return cell;
}

function momentItem(program, change, day) {
  const item = document.createElement("li");
  const label = programName(program);
  label.classList.add("moment", `moment-${change}`);
  const verb = day < today() ? { ends: "ended", starts: "started" }[change] : change;
  label.title = `${program.name} ${verb}`;
  label.setAttribute("aria-label", label.title);
  item.append(label);
  return item;
}

// A hackathon lasts a day or two, so it is only marked where it starts.
function hackathonItem(hackathon) {
  const item = document.createElement("li");
  const label = programName(hackathon);
  label.classList.add("moment", "moment-hackathon");
  label.title = `${hackathon.name}, hackathon, ${dateRange(hackathon)}`;
  label.setAttribute("aria-label", label.title);
  item.append(label);
  return item;
}

function programName({ name, address }) {
  if (address.startsWith("/")) return textLink(name, address);
  if (address) return outsideLink(name, address);
  const label = document.createElement("span");
  label.textContent = name;
  return label;
}

function drawTimeline() {
  const from = today() - DAYS_BEFORE * DAY;
  const to = today() + DAYS_AFTER * DAY;
  const place = (time) => (Math.min(Math.max((time - from) / (to - from), 0), 1) * 100).toFixed(2);
  const shown = programs
    .filter((program) => program.status !== "ended" && program.end)
    .sort((a, b) => a.end.localeCompare(b.end) || a.name.localeCompare(b.name));

  const marks = [];
  for (let first = nextMonth(from); first < to; first = nextMonth(first)) {
    const mark = document.createElement("span");
    mark.style.left = `${place(first)}%`;
    mark.textContent = new Date(first).toLocaleDateString("en-US", { month: "short", timeZone: "UTC" });
    marks.push(mark);
  }
  byId("timeline-months").replaceChildren(...marks);
  byId("timeline").style.setProperty("--today", place(today() + DAY / 2) / 100);

  byId("timeline-rows").replaceChildren(
    ...shown.map((program) => {
      const row = document.createElement("li");
      const name = programName(program);
      name.classList.add("timeline-name");
      const track = document.createElement("span");
      track.className = "timeline-track";
      const bar = document.createElement("span");
      const start = Date.parse(program.start);
      // A program runs through its last day.
      const end = Date.parse(program.end) + DAY;
      bar.className = program.status === "upcoming" ? "timeline-bar timeline-upcoming" : "timeline-bar";
      if (start < from) bar.classList.add("timeline-earlier");
      if (end > to) bar.classList.add("timeline-later");
      bar.style.left = `${place(start)}%`;
      bar.style.right = `${100 - place(end)}%`;
      bar.title = `${formatDate(program.start)} – ${formatDate(program.end)}`;
      track.append(bar);
      const left = document.createElement("span");
      left.className = "timeline-left";
      left.textContent = program.status === "upcoming" ? startsIn(start) : countdown(program.end);
      row.append(name, track, left);
      return row;
    }),
  );
}

function nextMonth(time) {
  const date = new Date(time);
  return Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 1);
}

function drawEndless() {
  const endless = programs
    .filter((program) => program.status === "ongoing" && !program.end)
    .sort((a, b) => a.name.localeCompare(b.name));
  byId("endless").hidden = !endless.length;
  byId("endless-list").replaceChildren(
    ...endless.map((program) => {
      const item = document.createElement("li");
      const link = programName(program);
      link.classList.add("moment", "moment-starts");
      item.append(link);
      return item;
    }),
  );
}
