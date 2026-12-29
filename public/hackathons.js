import { addChoices, growingList, isFiltered, startFilters } from "/filters.js";
import { hackathonCard } from "/hackathon-card.js";
import { count, getJson, plainText } from "/helpers.js";

const byId = (id) => document.getElementById(id);
const form = byId("hackathon-filters");

export async function showHackathons() {
  document.title = "Hackathons";
  byId("hackathons").hidden = false;
  let hackathons;
  try {
    ({ hackathons } = await getJson("/api/hackathons"));
  } catch (error) {
    console.error(error);
    byId("hackathons-summary").textContent = "Couldn't load the hackathons. Refresh the page to try again.";
    return;
  }

  const years = [...new Set(hackathons.map(yearOf))].sort().reverse();
  addChoices(form.elements.year, years.map((year) => [year]));
  addChoices(form.elements.country, countriesOf(hackathons));

  const drawPast = growingList(byId("hackathons-past-list"), byId("hackathons-more"), hackathonCard);
  startFilters(form, byId("hackathons-clear"), () => {
    const found = filtered(hackathons);
    const coming = found.filter(({ over }) => !over);
    const past = found.filter(({ over }) => over);
    const total = count(found.length, "hackathon");
    byId("hackathons-summary").textContent = isFiltered(form) ? `${total} found` : `${total} since ${years.at(-1)}`;
    byId("hackathons-coming").hidden = !coming.length;
    byId("hackathons-coming-list").replaceChildren(...coming.map(hackathonCard));
    byId("hackathons-past").hidden = !past.length;
    drawPast(past);
  });
}

function countriesOf(hackathons) {
  const countries = new Map();
  for (const { country, countryName } of hackathons) {
    if (!country) continue;
    const { total = 0 } = countries.get(country) || {};
    countries.set(country, { name: countryName, total: total + 1 });
  }
  return [...countries]
    .sort(([, a], [, b]) => a.name.localeCompare(b.name))
    .map(([code, { name, total }]) => [`${name} (${total})`, code]);
}

function filtered(hackathons) {
  const words = plainText(form.elements.q.value).split(/\s+/).filter(Boolean);
  const { year, country, format } = Object.fromEntries(new FormData(form));
  return hackathons.filter((hackathon) => {
    if (year && yearOf(hackathon) !== year) return false;
    if (country && hackathon.country !== country) return false;
    if (format && hackathon.format !== format) return false;
    const content = plainText(`${hackathon.name} ${hackathon.place} ${hackathon.countryName}`);
    return words.every((word) => content.includes(word));
  });
}

function yearOf({ start }) {
  return start.slice(0, 4);
}
