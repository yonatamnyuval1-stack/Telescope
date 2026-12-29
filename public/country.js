import { hackathonCard } from "/hackathon-card.js";
import { count, drawRanking, getJson, pair, textLink } from "/helpers.js";
import { projectCard } from "/project-card.js";
import { drawWeeks } from "/weeks.js";
import { drawRegion } from "/world-map.js";

// With fewer projects than this, a chart of weeks is mostly empty.
const ENOUGH_FOR_WEEKS = 10;

const byId = (id) => document.getElementById(id);
const names = new Intl.DisplayNames("en", { type: "region" });

export async function showCountry(code) {
  byId("country").hidden = false;
  let country;
  try {
    country = await getJson(`/api/countries/${code}`);
  } catch (error) {
    console.error(error);
    byId("country-status").textContent = "Couldn't load this country. Refresh the page to try again.";
    return;
  }

  document.title = country.name;
  byId("country-name").textContent = country.name;
  byId("country-rank").textContent = ranking(country);
  byId("country-links").replaceChildren(...links(country, code));
  byId("country-numbers").replaceChildren(...numbers(country));
  byId("country-numbers").hidden = !byId("country-numbers").children.length;

  byId("country-weeks-panel").hidden = country.projects < ENOUGH_FOR_WEEKS;
  if (country.projects >= ENOUGH_FOR_WEEKS) {
    drawWeeks(byId("country-weeks"), byId("country-weeks-reading"), country.weeks);
  }
  showPrograms(country, code);
  byId("country-latest").hidden = !country.latest.length;
  byId("country-latest-list").replaceChildren(...country.latest.map(projectCard));
  showHackathons(country);

  // The map is measured while it is drawn, so its place has to be on the page first.
  byId("country-status").hidden = true;
  byId("country-content").hidden = false;
  showMap(country, code);
}

function ranking({ name, projects, rank, countryTotal, share, days }) {
  if (!projects) return `No approved projects from ${name} in the last ${days} days.`;
  const part = share < 0.001 ? "under 0.1" : (share * 100).toFixed(1).replace(/\.0$/, "");
  return `Number ${rank} of ${countryTotal} countries, with ${part}% of all the projects approved in the last ${days} days.`;
}

function links({ projects, hackathonTotal }, code) {
  const all = [];
  if (projects) all.push(textLink("See all projects", `/projects?country=${code}`));
  if (hackathonTotal) all.push(textLink("See all hackathons", `/hackathons?country=${code}`));
  all.forEach((link, index) => {
    link.className = index ? "program-link program-link-slack" : "program-link";
  });
  return all;
}

function numbers({ projects, hours, averageHours, programs, hacking }) {
  const items = [];
  if (projects) {
    items.push([projects === 1 ? "approved project" : "approved projects", projects]);
    items.push([hours === 1 ? "approved hour" : "approved hours", hours]);
    if (averageHours) items.push(["hours per project on average", averageHours]);
    items.push([programs.length === 1 ? "program" : "programs", programs.length]);
  }
  if (hacking !== null) items.push([hacking === 1 ? "person hacking now" : "people hacking now", hacking]);
  return items.map(([label, value]) => pair(label, value.toLocaleString("en-US")));
}

function showPrograms({ programs }, code) {
  byId("country-programs").hidden = !programs.length;
  if (!programs.length) return;
  const more = byId("country-programs-more");
  const draw = (everything) =>
    drawRanking(byId("country-programs-rows"), more, programs, everything, (program) => ({
      content: textLink(program.name, `/projects?${new URLSearchParams({ program: program.key, country: code })}`),
      share: program.projects / programs[0].projects,
      value: count(program.projects, "project"),
    }));
  more.addEventListener("click", () => draw(true));
  draw(false);
}

function showHackathons({ hackathons, hackathonTotal }) {
  byId("country-hackathons").hidden = !hackathonTotal;
  byId("country-hackathons-title").textContent =
    hackathonTotal > hackathons.length ? `Hackathons (${hackathons.length} of ${hackathonTotal})` : "Hackathons";
  byId("country-hackathons-list").replaceChildren(...hackathons.map(hackathonCard));
}

function showMap({ known }, code) {
  const reading = byId("country-reading");
  const hint = matchMedia("(hover: none)").matches
    ? "Tap a nearby country to see its name, and tap it again to open its page."
    : "Click a nearby country to open its page.";
  reading.textContent = hint;
  drawRegion(byId("country-map"), code, new Set(known), {
    onPoint: (other) => {
      reading.textContent = other ? names.of(other) : hint;
    },
    onOpen: (other) => location.assign(`/countries/${other}`),
  }).catch((error) => {
    console.error(error);
    reading.textContent = "Couldn't load the map.";
  });
}
