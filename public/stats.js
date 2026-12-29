import { count, drawRanking, formatDate, getJson, pair, textLink } from "/helpers.js";
import { drawWeeks } from "/weeks.js";
import { drawMap } from "/world-map.js";

const PROGRAM_VALUES = {
  projects: (program) => count(program.projects, "project"),
  hours: (program) => count(program.hours, "hour"),
  average: (program) => `${program.average} hours`,
};

const byId = (id) => document.getElementById(id);

export async function showStats() {
  document.title = "Stats";
  byId("stats").hidden = false;
  let stats;
  try {
    stats = await getJson("/api/stats");
  } catch (error) {
    console.error(error);
    byId("stats-status").textContent = "Couldn't load the stats. Refresh the page to try again.";
    return;
  }

  byId("stats-status").textContent = `Everything approved in the last ${stats.days} days`;
  byId("stats-numbers").replaceChildren(
    ...[
      ["approved projects", stats.projects],
      ["approved hours", stats.hours],
      ["programs", stats.programTotal],
      ["countries", stats.countryTotal],
    ].map(([label, value]) => pair(label, value.toLocaleString("en-US"))),
  );
  drawWeeks(byId("weeks"), byId("weeks-reading"), stats.weeks);
  showPrograms(stats.programs);
  showCountries(stats.countries);
  showHourGroups(stats.hourGroups);
  showRecords(stats.records);
  byId("stats-content").hidden = false;
}

function showPrograms(programs) {
  const form = byId("programs-by");
  const more = byId("programs-more");
  let everything = false;
  const draw = () => {
    const field = new FormData(form).get("by");
    const ranked = programs.filter((program) => program[field]).sort((a, b) => b[field] - a[field]);
    drawRanking(byId("programs-rows"), more, ranked, everything, (program) => ({
      content: textLink(program.name, `/projects?program=${encodeURIComponent(program.key)}`),
      share: program[field] / ranked[0][field],
      value: PROGRAM_VALUES[field](program),
    }));
    byId("programs-note").textContent = field === "average" ? "Only programs with at least 10 timed projects" : "";
  };
  form.addEventListener("change", draw);
  more.addEventListener("click", () => {
    everything = true;
    draw();
  });
  draw();
}

function showCountries(countries) {
  const more = byId("countries-more");
  const draw = (everything) =>
    drawRanking(byId("countries-rows"), more, countries, everything, (country) => ({
      content: textLink(country.name, `/countries/${country.code}`),
      share: country.projects / countries[0].projects,
      value: count(country.projects, "project"),
    }));
  more.addEventListener("click", () => draw(true));
  draw(false);

  const reading = byId("map-reading");
  const hint = matchMedia("(hover: none)").matches
    ? "Tap a country to see its projects, and tap it again to open its page."
    : "Point at a country to see its projects, or click it to open its page.";
  reading.textContent = hint;
  drawMap(byId("map"), countries, {
    onPoint: (country) => {
      reading.textContent = country ? `${country.name}: ${count(country.projects, "project")}` : hint;
    },
    onOpen: (country) => location.assign(`/countries/${country.code}`),
  }).catch((error) => {
    console.error(error);
    reading.textContent = "Couldn't load the map.";
  });
}

function showHourGroups(groups) {
  const total = groups.reduce((sum, group) => sum + group.projects, 0);
  const most = Math.max(...groups.map((group) => group.projects));
  byId("hour-groups").replaceChildren(
    ...groups.map(({ value, label, projects }) => {
      const item = document.createElement("li");
      const link = textLink(label, `/projects?hours=${value}`);
      const amount = document.createElement("span");
      amount.textContent = `${projects.toLocaleString("en-US")} (${Math.round((projects / total) * 100)}%)`;
      const bar = document.createElement("span");
      bar.className = "hour-bar";
      bar.style.width = `${(projects / most) * 100}%`;
      item.append(link, amount, bar);
      return item;
    }),
  );
}

function showRecords({ day, hours, stars }) {
  const project = (record, value) => {
    const place = document.createElement("span");
    place.append(textLink(record.title, `/projects/${record.id}`), ` in ${record.program}, ${value}`);
    return place;
  };
  byId("records").replaceChildren(
    pair("Most hours", project(hours, count(hours.value, "hour"))),
    ...(stars ? [pair("Most stars", project(stars, count(stars.value, "star")))] : []),
    pair("Busiest day", `${formatDate(day.at)}, ${count(day.projects, "project")}`),
  );
}
