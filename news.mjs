import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

// The sources only tell how things are now, so changes are found by comparing with what was seen before.
const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "news.json");
const DAY = 24 * 60 * 60 * 1000;
const EVENTS_KEPT = 30 * DAY;
const EVENTS_SHOWN = 14 * DAY;
const WARN_DAYS = 3;
const NAMES_SHOWN = 5;

let memory = null;

export function recordNews(programs, hackathons) {
  memory ??= readSaved();
  const next = compare(memory, programs, hackathons, Date.now());
  if (!next) return;
  memory = next;
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(memory));
}

export function newsEvents() {
  return memory?.events || [];
}

// What is known after this look at the sources, or null when nothing changed. The first look has nothing to compare with.
export function compare(before, programs, hackathons, now) {
  const known = { programs: { ...before?.programs }, hackathons: new Set(before?.hackathons) };
  const events = [];
  let changed = false;

  for (const program of programs) {
    const old = known.programs[program.id];
    const open = isOpen(program);
    const end = dayOf(program.endDate);
    // Once opened stays opened, so a program that disappears for a while isn't new again.
    const opened = Boolean(old?.opened) || open || program.status === "ended";
    if (old && old.opened === opened && old.end === end) continue;
    changed = true;
    known.programs[program.id] = { opened, end };
    if (!before?.programs || !open) continue;
    if (!old?.opened) events.push({ kind: "opened", program: program.id, at: now });
    else if (old.end !== end) events.push({ kind: "moved", program: program.id, from: old.end, to: end, at: now });
  }

  // A source that couldn't be reached is an empty list here, and the first full list is not news.
  const firstHackathons = !known.hackathons.size;
  for (const hackathon of hackathons) {
    if (known.hackathons.has(hackathon.id)) continue;
    changed = true;
    known.hackathons.add(hackathon.id);
    if (!firstHackathons && !hackathon.over) events.push({ kind: "hackathon", hackathon: hackathon.id, at: now });
  }

  if (!changed) return null;
  return {
    programs: programs.length || before?.programs ? known.programs : null,
    hackathons: [...known.hackathons],
    events: [...(before?.events || []).filter((event) => event.at > now - EVENTS_KEPT), ...events],
  };
}

// One person's list: followed programs first, then what ends soonest, then the latest news.
export function noticesFor({ programs, hackathons, events }, { today, follows = {}, seen = [], now = Date.now() }) {
  const open = new Map(programs.filter((program) => isOpen(program) && follows[program.id] !== "mute").map((program) => [program.id, program]));
  const recent = events.filter((event) => event.at > now - EVENTS_SHOWN);
  const found = [...endings(open, today), ...programNews(open, recent)];

  const groups = new Map();
  for (const notice of found) {
    notice.followed = follows[notice.program.id] === "follow";
    // A followed program and a changed date always get their own row.
    const key = notice.followed || notice.kind === "moved" ? notice.id : notice.group;
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(notice);
  }
  const rows = [...groups.values()].map(programRow);
  rows.push(...hackathonRows(hackathons, recent));

  const already = new Set(seen);
  return rows
    .map((row) => ({ ...row, unread: row.ids.some((id) => !already.has(id)) }))
    .sort(
      (a, b) =>
        Boolean(b.followed) - Boolean(a.followed) ||
        (a.daysLeft ?? Infinity) - (b.daysLeft ?? Infinity) ||
        (b.at || 0) - (a.at || 0),
    );
}

function endings(open, today) {
  const found = [];
  for (const program of open.values()) {
    const end = dayOf(program.endDate);
    if (!end) continue;
    const daysLeft = Math.round((Date.parse(end) - Date.parse(today)) / DAY);
    if (daysLeft < 0 || daysLeft > WARN_DAYS) continue;
    // The last day is news again for someone who already saw the first warning.
    const id = `${daysLeft ? "ending" : "last"}:${program.id}:${end}`;
    found.push({ kind: "ending", id, group: `ending:${end}`, program, daysLeft, end });
  }
  return found;
}

function programNews(open, events) {
  const found = new Map();
  for (const event of events) {
    const program = open.get(event.program);
    // A date that moved again since then is old news.
    if (!program || (event.kind === "moved" && event.to !== dayOf(program.endDate))) continue;
    const id = `${event.kind}:${event.program}:${event.at}`;
    const group = `${event.kind}:${dayOf(new Date(event.at).toISOString())}`;
    found.set(`${event.kind}:${event.program}`, { ...event, id, group, program });
  }
  return [...found.values()];
}

function programRow(notices) {
  const [{ kind, program, followed, daysLeft, end, from, to, at }] = notices;
  const single = notices.length === 1;
  const row = { kind, ids: notices.map(({ id }) => id), followed, daysLeft, at, detail: "", address: "", items: [] };
  const who = single ? program.name : `${notices.length} programs`;
  if (single) row.address = `/programs/${program.slug}`;
  else row.items = notices.map(({ program: { name, slug } }) => ({ name, address: `/programs/${slug}` }));

  if (kind === "ending") {
    const when = ["today", "tomorrow"][daysLeft] || `on ${shortDay(end)}`;
    row.title = `${who} ${single ? "ends" : "end"} ${when}`;
  } else if (kind === "opened") {
    row.title = single ? `${who} is open` : `${who} opened`;
    if (single) row.detail = program.description || "";
  } else {
    row.title = to ? `${who} now ends on ${shortDay(to)}` : `${who} no longer has an end date`;
    row.detail = from ? `It was ${shortDay(from)}.` : "It had no end date before.";
  }
  return row;
}

function hackathonRows(hackathons, events) {
  const coming = new Map(hackathons.filter(({ over }) => !over).map((hackathon) => [hackathon.id, hackathon]));
  const days = new Map();
  for (const event of events) {
    const hackathon = event.kind === "hackathon" && coming.get(event.hackathon);
    if (!hackathon) continue;
    const day = dayOf(new Date(event.at).toISOString());
    if (!days.has(day)) days.set(day, []);
    days.get(day).push({ hackathon, at: event.at });
  }
  return [...days.values()].map((added) => {
    const row = { kind: "hackathon", ids: added.map(({ hackathon }) => `hackathon:${hackathon.id}`), at: added.at(-1).at };
    if (added.length === 1) {
      const [{ hackathon }] = added;
      const { start, end, place, format } = hackathon;
      const dates = start === end ? shortDay(start) : `${shortDay(start)} – ${shortDay(end)}`;
      const where = place || (format === "online" ? "Online" : "");
      return {
        ...row,
        title: `New hackathon: ${hackathon.name}`,
        detail: [dates, where].filter(Boolean).join(", "),
        address: hackathon.address || "/hackathons",
        items: [],
      };
    }
    const items = added.slice(0, NAMES_SHOWN).map(({ hackathon }) => ({ name: hackathon.name, address: hackathon.address }));
    if (added.length > NAMES_SHOWN) items.push({ name: `${added.length - NAMES_SHOWN} more`, address: "/hackathons" });
    return { ...row, title: `${added.length} new hackathons`, detail: "", address: "/hackathons", items };
  });
}

// Without a logo a program is listed by the source but has not really launched.
function isOpen(program) {
  return program.status === "ongoing" && Boolean(program.logoUrl);
}

function dayOf(date) {
  return date?.slice(0, 10) || "";
}

function shortDay(day) {
  return new Date(day).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

function readSaved() {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return null;
  }
}
