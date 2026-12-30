import { countryCode } from "./countries.mjs";
import { filterChoices, matchProjects, nameKey, plainText } from "./projects.mjs";

const SHORTEST = 2;
const SHOWN = { programs: 5, countries: 3, hackathons: 4, projects: 6, repos: 3, organizations: 3 };
const STATUS_ORDER = ["ongoing", "upcoming", "ended"];

// Groups with the closest names come first, and so do the closest names inside each group.
export function searchEverything(query, { programs, hackathons, approved, repos, organizations }) {
  const wanted = plainText(query).trim().replace(/\s+/g, " ");
  if (wanted.length < SHORTEST) return [];

  return [
    group("programs", findPrograms(wanted, programs)),
    group("countries", approved ? findCountries(wanted, approved) : []),
    group("hackathons", findHackathons(wanted, hackathons)),
    group("projects", approved ? findProjects(wanted, approved) : []),
    group("repos", findNamed(wanted, repos)),
    group("organizations", findNamed(wanted, organizations)),
  ]
    .filter(({ total }) => total)
    .sort((a, b) => b.closeness - a.closeness);
}

function group(kind, found) {
  return {
    kind,
    total: found.length,
    closeness: found[0]?.closeness || 0,
    items: found.slice(0, SHOWN[kind]).map(({ item }) => item),
  };
}

function findPrograms(wanted, programs) {
  const order = ({ item }) => STATUS_ORDER.indexOf(item.status);
  return programs
    .map((item) => ({ item, closeness: closeness(item.name, wanted) }))
    .filter((found) => found.closeness)
    .sort((a, b) => b.closeness - a.closeness || order(a) - order(b) || b.item.start.localeCompare(a.item.start));
}

function findCountries(wanted, approved) {
  // Also finds a country by its code, a short name or its name in another language.
  const code = countryCode(wanted);
  return filterChoices(approved)
    .countries.map((item) => ({
      item,
      closeness: Math.max(closeness(item.label, wanted), item.value === code ? 3 : 0),
    }))
    .filter((found) => found.closeness)
    .sort((a, b) => b.closeness - a.closeness || b.item.projects - a.item.projects);
}

// The list arrives with the coming ones first, and equal matches stay in that order.
function findHackathons(wanted, hackathons) {
  return hackathons
    .map((item) => ({
      item,
      closeness: Math.max(closeness(item.name, wanted), closeness(item.place, wanted) ? 1 : 0),
    }))
    .filter((found) => found.closeness)
    .sort((a, b) => b.closeness - a.closeness);
}

function findProjects(wanted, approved) {
  return matchProjects(approved, wanted)
    .map((item) => ({
      item,
      closeness: Math.max(closeness(item.title, wanted), ...item.authors.map((author) => closeness(author, wanted))),
    }))
    .sort((a, b) => b.closeness - a.closeness || b.item.approvedAt - a.item.approvedAt);
}

// Equal matches stay in the order they arrived.
function findNamed(wanted, items) {
  return items
    .map((item) => ({ item, closeness: closeness(item.name, wanted) }))
    .filter((found) => found.closeness)
    .sort((a, b) => b.closeness - a.closeness);
}

// 4 for the same name, 3 for its beginning, 2 for the beginning of a word in it, 1 for anywhere else.
function closeness(name, wanted) {
  const plain = plainText(name);
  if (plain === wanted) return 4;
  if (plain.startsWith(wanted)) return 3;
  if (plain.includes(` ${wanted}`)) return 2;
  const key = nameKey(wanted);
  return key && nameKey(plain).includes(key) ? 1 : 0;
}
