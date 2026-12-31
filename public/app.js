const officialName = document.getElementById("official-name");
const slackName = document.getElementById("slack-name");
const slackDisplayName = document.getElementById("slack-display-name");
const slackId = document.getElementById("slack-id");
const dashboardName = document.getElementById("dashboard-name");
const welcome = document.getElementById("welcome");
const setup = document.getElementById("setup");
const setupForm = document.getElementById("setup-form");
const setupStatus = document.getElementById("setup-status");
const dashboardNameInput = document.getElementById("dashboard-name-input");
const authRetry = document.getElementById("auth-retry");

const session = await fetch("/api/session").then((response) => response.json());

// Until a person names their dashboard, the bar shows the site's own name.
dashboardName.textContent = session.dashboardName || "Telescope";

if (session.authenticated && session.profile) {
  officialName.textContent = session.profile.officialName || "";
  slackName.textContent = session.profile.slackName || "";
  slackDisplayName.textContent = session.profile.slackDisplayName || "";
  slackId.textContent = session.profile.slackId || "";
  // A new person names the dashboard before anything else.
  if (session.needsSetup) setup.hidden = false;
  else openPage();
} else {
  welcome.hidden = false;
  authRetry.hidden = !new URLSearchParams(location.search).has("auth");
  import("/welcome.js").then(({ showWelcome }) => showWelcome());
}

async function openPage() {
  // The page of one program or project still belongs to its list's tab.
  const section = location.pathname.split("/")[1];
  const tab = { countries: "/stats", sky: "/projects" }[section] || `/${section}`;
  document.querySelector(`a.menu-tab[href="${tab}"]`)?.setAttribute("aria-current", "page");
  document.getElementById("menu").hidden = false;
  import("/menu.js").then(({ startMenu }) => startMenu());
  import("/search.js").then(({ startSearch }) => startSearch());
  if (location.pathname === "/") {
    const { showHome } = await import("/home.js");
    showHome(session.home);
  } else if (location.pathname === "/programs") {
    const { showPrograms } = await import("/programs.js");
    showPrograms(session.follows);
  } else if (location.pathname === "/projects") {
    const { showProjects } = await import("/projects.js");
    showProjects();
  } else if (location.pathname === "/hackatime") {
    const { showHackatime } = await import("/hackatime.js");
    showHackatime();
  } else if (location.pathname === "/stats") {
    const { showStats } = await import("/stats.js");
    showStats();
  } else if (location.pathname === "/calendar") {
    const { showCalendar } = await import("/calendar.js");
    showCalendar();
  } else if (location.pathname === "/hackathons") {
    const { showHackathons } = await import("/hackathons.js");
    showHackathons();
  } else if (section === "countries") {
    const { showCountry } = await import("/country.js");
    showCountry(location.pathname.split("/")[2]);
  } else if (location.pathname === "/archive") {
    const { showArchive } = await import("/archive.js");
    showArchive();
  } else if (location.pathname === "/money") {
    const { showMoney } = await import("/money.js");
    showMoney();
  } else if (location.pathname === "/open-source") {
    const { showOpenSource } = await import("/open-source.js");
    showOpenSource();
  } else if (location.pathname === "/sky") {
    const { showSky } = await import("/sky.js");
    showSky();
  } else if (tab === "/programs") {
    const { showProgram } = await import("/program.js");
    showProgram(location.pathname.split("/")[2]);
  } else if (tab === "/projects") {
    const { showProject } = await import("/project.js");
    showProject(location.pathname.split("/")[2]);
  }
}

import("/bell.js").then(({ startBell }) => startBell(session));
import("/settings.js").then(({ startSettings }) => startSettings(session, showName));

function showName(name) {
  dashboardName.textContent = name;
  session.dashboardName = name;
  if (setup.hidden) return;
  setup.hidden = true;
  openPage();
}

setupForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  try {
    const response = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dashboardName: dashboardNameInput.value }),
    });
    if (!response.ok) throw new Error(`Settings answered ${response.status}`);
    showName((await response.json()).dashboardName);
  } catch (error) {
    console.error(error);
    setupStatus.textContent = "Couldn't save the name. Try again.";
  }
});
