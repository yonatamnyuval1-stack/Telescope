import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { countryCode, countryName } from "./countries.mjs";

// High school hackathons listed by Hack Club: https://hackathons.hackclub.com/data
const SOURCE = "https://hackathons.hackclub.com/api/events/all";
const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "data", "hackathons.json");
const MAX_AGE = 60 * 60 * 1000;
const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let current = null;
let request = null;

// Newest list available. An older copy is served while a new one loads.
export async function loadHackathons() {
  current ??= readSaved();
  if (current && Date.now() - current.fetchedAt < MAX_AGE) return current.hackathons;
  request ??= fetchHackathons()
    .then((hackathons) => {
      current = { fetchedAt: Date.now(), hackathons };
      fs.mkdirSync(path.dirname(FILE), { recursive: true });
      fs.writeFileSync(FILE, JSON.stringify(current));
    })
    .catch((error) => console.error("Hackathons request failed.", error))
    .finally(() => {
      request = null;
    });
  if (!current) await request;
  return current?.hackathons || null;
}

// What the pages show: the ones running or coming up from the soonest, then the past ones from the latest.
export function hackathonList(hackathons) {
  const all = hackathons.map(({ logo, banner, endsAt, ...hackathon }) => ({
    ...hackathon,
    over: endsAt < Date.now(),
    hasLogo: Boolean(logo),
    hasBanner: Boolean(banner),
  }));
  return [
    ...all.filter(({ over }) => !over).sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end)),
    ...all.filter(({ over }) => over).sort((a, b) => b.start.localeCompare(a.start)),
  ];
}

async function fetchHackathons() {
  const response = await fetch(SOURCE, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(30000),
  });
  if (!response.ok) throw new Error(`Hackathons answered ${response.status}`);
  const list = await response.json();
  if (!Array.isArray(list)) throw new Error("Hackathons answered without a list");

  return list
    .filter((entry) => entry.id && entry.name && Date.parse(entry.start) && Date.parse(entry.end))
    .map((entry) => {
      const format = entry.hybrid ? "hybrid" : entry.virtual ? "online" : "in-person";
      // An online hackathon isn't in one country, even when its organizers wrote theirs.
      const country = format === "online" ? "" : countryCode(entry.countryCode || entry.country || "");
      return {
        id: entry.id,
        name: entry.name.trim(),
        address: secure(entry.website) || website(entry.website),
        ...localDays(entry, format),
        endsAt: Date.parse(entry.end),
        format,
        country,
        countryName: country && countryName(country),
        place: format === "online" ? "" : placeOf(entry, country),
        logo: secure(entry.logo),
        banner: secure(entry.banner),
      };
    });
}

// Times arrive in UTC, so an evening in California is already the next day. The longitude gives the local time to
// within about an hour, and that hour is given to the side that keeps midnight on the right day.
function localDays(entry, format) {
  const day = (time) => new Date(time).toISOString().slice(0, 10);
  const starts = Date.parse(entry.start);
  const ends = Date.parse(entry.end);
  // Older entries have only dates, written as midnight.
  if (starts % DAY === 0 && ends % DAY === 0) return { start: day(starts), end: day(ends) };

  const longitude = Number(entry.longitude);
  const isPlaced = format !== "online" && entry.longitude !== null && Number.isFinite(longitude);
  const offset = isPlaced ? Math.round(longitude / 15) * HOUR : 0;
  const slack = isPlaced ? HOUR : 0;
  const start = day(starts + offset + slack);
  const end = day(ends + offset - slack - 1);
  return { start, end: end < start ? start : end };
}

function placeOf({ city, state }, country) {
  const region = country === "US" || country === "CA" ? state : country && countryName(country);
  return [city, region].filter(Boolean).join(", ") || (country && countryName(country)) || "";
}

function website(value) {
  return /^http:\/\//i.test(value || "") ? value : "";
}

function secure(value) {
  return /^https:\/\//i.test(value || "") ? value : "";
}

function readSaved() {
  try {
    return JSON.parse(fs.readFileSync(FILE, "utf8"));
  } catch {
    return null;
  }
}
