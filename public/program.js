import { countdown, dollars, formatDate, getJson, outsideLink, pair } from "/helpers.js";
import { drawProgram } from "/program-art.js";

const FORMATS = { online: "Online", "in-person": "In person", both: "Online and in person" };

const byId = (id) => document.getElementById(id);

export async function showProgram(slug) {
  const banner = document.querySelector(".program-banner");
  banner.hidden = true;
  byId("program").hidden = false;

  try {
    const program = await getJson(`/api/programs/${slug}`);
    document.title = program.name;
    drawProgram(byId("program-title"), program);
    const ended = program.status === "ended";
    byId("program-countdown").textContent = ended ? "Ended" : countdown(program.endDate);
    if (ended) moveToArchive();
    byId("program-description").textContent = program.description.trim();
    setLink(byId("program-website"), program.url);
    setLink(byId("program-slack"), program.slackUrl);
    byId("program-slack").textContent = `#${program.slackChannel}`;
    byId("program-facts").replaceChildren(...facts(program));
    banner.hidden = false;
  } catch (error) {
    console.error(error);
    byId("program-error").hidden = false;
    return;
  }

  // The numbers come from a slower source, so the banner does not wait for them.
  try {
    const { stats, days } = await getJson(`/api/programs/${slug}/stats`);
    if (!stats) return;
    byId("program-stats").replaceChildren(...numbers(stats, days));
    byId("program-stats").hidden = false;
  } catch (error) {
    console.error(error);
  }
}

// An ended program belongs to the archive's tab.
function moveToArchive() {
  document.querySelector('.menu-tab[aria-current="page"]')?.removeAttribute("aria-current");
  document.querySelector('.menu-tab[href="/archive"]').setAttribute("aria-current", "page");
}

function setLink(link, address) {
  const valid = /^https?:\/\//i.test(address);
  link.hidden = !valid;
  if (valid) link.href = address;
}

function facts(program) {
  const dates = program.endDate
    ? `${formatDate(program.startDate)} – ${formatDate(program.endDate)}`
    : `Since ${formatDate(program.startDate)}`;
  return [
    ["Dates", dates],
    ["Format", FORMATS[program.format]],
    ["Location", program.location],
    ["What you can make", program.projectTypes.join(", ")],
    ["Requirements", program.requirements],
    ...moneyFacts(program.money),
  ]
    .filter(([, value]) => value)
    .map(([label, value]) => pair(label, value));
}

function moneyFacts(money) {
  if (!money?.received) return [];
  return [
    ["Money received", dollars(money.received)],
    ["Balance now", outsideLink(`${dollars(money.left)} on HCB`, money.address)],
  ];
}

function numbers(stats, days) {
  const projects = stats.projects === 1 ? "approved project" : "approved projects";
  const items = [[`${projects} in the last ${days} days`, stats.projects]];
  if (stats.averageHours) items.push(["hours per project on average", stats.averageHours]);
  if (stats.countries) items.push([stats.countries === 1 ? "country" : "countries", stats.countries]);
  return items.map(([label, value]) => pair(label, value.toLocaleString("en-US")));
}
