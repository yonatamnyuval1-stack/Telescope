import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { archiveFacts, archiveOf, calendarOf, endingSoon, startingSoon } from "./calendar.mjs";
import { countryName } from "./countries.mjs";
import { repoDetails, repoReadme } from "./github.mjs";
import { hackathonList, loadHackathons } from "./hackathons.mjs";
import { history, leaderboard, overview, startHistory } from "./hackatime.mjs";
import { findOrganizations, latestMovements, moneyFacts, moneyOf, organizations } from "./money.mjs";
import { newsEvents, noticesFor, recordNews } from "./news.mjs";
import { loadOpenSource, openTasks, readyRepos } from "./open-source.mjs";
import {
  compareHours,
  filterChoices,
  findProject,
  loadProjects,
  nameKey,
  newestProjects,
  projectImage,
  repoOf,
  sameMaker,
  searchProjects,
} from "./projects.mjs";
import { searchEverything } from "./search.mjs";
import { countryStats, lastWeek, statsOf } from "./stats.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
loadEnv(path.join(root, ".env"));

const PREFERRED_PORT = Number(process.env.PORT || 47821);
const SESSION_SECRET = process.env.SESSION_SECRET || "dev-session-secret";
const DATA_DIR = path.join(root, "data");
const PUBLIC_DIR = path.join(root, "public");
const PAGES = new Set([
  "/",
  "/programs",
  "/projects",
  "/hackatime",
  "/stats",
  "/calendar",
  "/archive",
  "/hackathons",
  "/money",
  "/open-source",
  "/sky",
]);

// Official Hack Club Events API: https://hackclub.com/api/v1/docs
const PROGRAMS_URL = "https://hackclub.com/api/v1/events";
const PROGRAMS_FILE = path.join(DATA_DIR, "programs", "list.json");
const PROGRAM_IMAGES_DIR = path.join(DATA_DIR, "programs", "images");
const PROGRAMS_MAX_AGE = 5 * 60 * 1000;
const PROGRAM_IMAGE_MAX_AGE = 24 * 60 * 60 * 1000;
// Pictures come from other people, so one opened by itself can't run anything.
const IMAGE_HEADERS = {
  "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; sandbox",
  "X-Content-Type-Options": "nosniff",
};
const MAKER_PROJECTS = 3;
const COUNTRY_HACKATHONS = 6;
// An average of fewer projects than this says little about a program.
const ENOUGH_PROJECTS = 5;
// The list of programs doesn't wait longer than this for the approved projects.
const PROJECTS_PATIENCE = 2000;
// The parts of the dashboard in their usual order. Everyone can hide them or change the order.
const HOME_PARTS = ["numbers", "ending", "starting", "week", "projects", "hackathons"];
// What a person chose for themselves, kept with their account.
const SETTINGS = ["dashboardName", "home", "follows", "seen"];
const NEWS_EVERY = 10 * 60 * 1000;
// How long a login lasts, in seconds.
const SESSION_LASTS = 60 * 60 * 24 * 30;
const CLEAN_EVERY = 6 * 60 * 60 * 1000;
const SEEN_KEPT = 500;
// Far more than any settings need.
const LONGEST_BODY = 100 * 1024;
const HOME_ROW = 3;
// Projects approved this recently twinkle on the star map.
const FRESH = 7 * 24 * 60 * 60 * 1000;
const HOME_STARTING = 4;
// More than the dashboard shows, because the last day depends on where the reader is.
const HOME_ENDING = 12;
// A country page doesn't wait longer than this for Hackatime.
const HACKATIME_PATIENCE = 3000;

let programs = null;
let programsRequest = null;
let sky = null;
const imageRequests = new Map();

let PORT = PREFERRED_PORT;
let APP_URL = (process.env.APP_URL || "").replace(/\/$/, "");
let REDIRECT_URI = "";

// Online, a secret that is written in the code would let anyone sign a login.
if (APP_URL.startsWith("https:") && [undefined, "", "change-me"].includes(process.env.SESSION_SECRET)) {
  console.error("Set SESSION_SECRET in .env to a long random text before putting the site online.");
  process.exit(1);
}

fs.mkdirSync(DATA_DIR, { recursive: true });

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url || "/", APP_URL || `http://localhost:${PORT}`);

    if (url.pathname === "/auth/login") return startLogin(req, res);
    if (url.pathname === "/auth/callback") return await finishLogin(url, req, res);
    if (url.pathname === "/auth/logout") return logout(req, res);
    if (url.pathname === "/api/session") return sendSession(req, res);
    if (url.pathname === "/api/settings" && req.method === "POST") return await saveSettings(req, res);
    if (url.pathname === "/api/account/delete" && req.method === "POST") return deleteAccount(req, res);
    if (url.pathname === "/api/programs") return await sendPrograms(res);

    if (url.pathname === "/api/news") return await sendNews(url, req, res);
    if (url.pathname === "/api/news/seen" && req.method === "POST") return await saveSeen(req, res);
    if (url.pathname === "/api/home") return await sendHome(res);
    if (url.pathname === "/api/search") return await sendSearch(url, res);
    if (url.pathname === "/api/calendar") return await sendCalendar(res);
    if (url.pathname === "/api/archive") return await sendArchive(res);
    if (url.pathname === "/api/stats") return await sendStats(res);
    if (url.pathname === "/api/money") return await sendMoney(res);
    if (url.pathname === "/api/money/organizations") return sendOrganizations(url, res);
    if (url.pathname === "/api/money/movements") return await sendMovements(res);
    if (url.pathname === "/api/open-source") return await sendOpenSource(res);

    if (url.pathname === "/api/hackathons") return await sendHackathons(res);
    const hackathonImage = url.pathname.match(/^\/api\/hackathons\/([\w-]+)\/(logo|banner)$/);
    if (hackathonImage) return await sendHackathonImage(hackathonImage[1], hackathonImage[2], res);

    const country = url.pathname.match(/^\/(api\/)?countries\/([A-Z]{2})$/);
    if (country) return await (country[1] ? sendCountry : sendCountryPage)(country[2], res);

    if (url.pathname === "/api/hackatime") return sendJson(res, 200, await overview());
    if (url.pathname === "/api/hackatime/leaderboard") return await sendLeaderboard(url, res);
    if (url.pathname === "/api/hackatime/history") return sendJson(res, 200, history());

    if (url.pathname === "/api/projects") return await sendProjects(url, res);

    if (url.pathname === "/api/projects/filters") return await sendProjectFilters(res);
    if (url.pathname === "/api/sky") return await sendSky(req, res);

    const project = url.pathname.match(/^\/api\/projects\/(rec\w+)(?:\/(image|repo|readme))?$/);
    if (project?.[2] === "image") return await sendProjectImage(project[1], res);
    if (project?.[2]) return await sendRepo(project[1], project[2] === "repo" ? repoDetails : repoReadme, res);
    if (project) return await sendProject(project[1], res);

    const programImage = url.pathname.match(/^\/api\/programs\/(rec\w+)\/(logo|background)$/);
    if (programImage) return await sendProgramImage(programImage[1], programImage[2], res);

    const programDetails = url.pathname.match(/^\/api\/programs\/([\w-]+)(\/stats)?$/);
    if (programDetails) {
      const send = programDetails[2] ? sendProgramStats : sendProgram;
      return await send(programDetails[1], res);
    }

    const programPage = url.pathname.match(/^\/programs\/([\w-]+)$/);
    if (programPage) return await sendProgramPage(programPage[1], res);

    const projectPage = url.pathname.match(/^\/projects\/(rec\w+)$/);
    if (projectPage) return await sendProjectPage(projectPage[1], res);

    return serveStatic(PAGES.has(url.pathname) ? "/index.html" : url.pathname, res);
  } catch (error) {
    console.error(error);
    res.writeHead(500, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Server error");
  }
});

listenOnFreePort(PREFERRED_PORT);
startHistory();
// The first copy of these takes from seconds to minutes, so it starts before anyone asks.
organizations();
latestMovements();
loadOpenSource();
lookForNews();
setInterval(lookForNews, NEWS_EVERY).unref();
removeOldSessions();
setInterval(removeOldSessions, CLEAN_EVERY).unref();

function listenOnFreePort(port) {
  const onError = (error) => {
    server.off("listening", onListening);
    if (error.code === "EADDRINUSE" && port < PREFERRED_PORT + 40) {
      listenOnFreePort(port + 1);
      return;
    }
    console.error(error);
    process.exit(1);
  };

  const onListening = () => {
    server.off("error", onError);
    PORT = port;
    if (!process.env.APP_URL) APP_URL = `http://localhost:${PORT}`;
    REDIRECT_URI = `${APP_URL}/auth/callback`;
    console.log(`Dashboard: http://localhost:${PORT}`);
    if (PORT !== PREFERRED_PORT) console.warn(`Port ${PREFERRED_PORT} was taken, so this one is on ${PORT}.`);
  };

  server.once("error", onError);
  server.once("listening", onListening);
  server.listen(port);
}

function startLogin(req, res) {
  const clientId = process.env.HCA_CLIENT_ID;
  if (!clientId || !process.env.HCA_CLIENT_SECRET) {
    res.writeHead(503, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Hack Club Auth is not configured yet. Add HCA_CLIENT_ID and HCA_CLIENT_SECRET to .env.");
    return;
  }

  const state = crypto.randomBytes(24).toString("hex");
  const authorize = new URL("https://auth.hackclub.com/oauth/authorize");
  authorize.searchParams.set("client_id", clientId);
  authorize.searchParams.set("redirect_uri", callbackUri(req));
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "openid profile name slack_id");
  authorize.searchParams.set("state", state);

  res.writeHead(302, {
    Location: authorize.toString(),
    "Set-Cookie": cookie("oauth_state", state, 600),
  });
  res.end();
}

async function finishLogin(url, req, res) {
  const error = url.searchParams.get("error");
  if (error) {
    res.writeHead(302, { Location: `/?auth=${encodeURIComponent(error)}` });
    res.end();
    return;
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const expected = readCookie(req, "oauth_state");
  if (!code || !state || !expected || state !== expected) {
    console.error("Login callback could not be verified.");
    res.writeHead(302, { Location: "/?auth=retry" });
    res.end();
    return;
  }

  const tokenResponse = await fetch("https://auth.hackclub.com/oauth/token", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({
      client_id: process.env.HCA_CLIENT_ID,
      client_secret: process.env.HCA_CLIENT_SECRET,
      redirect_uri: callbackUri(req),
      code,
      grant_type: "authorization_code",
    }),
  });

  if (!tokenResponse.ok) {
    console.error("Hack Club Auth token exchange failed.", tokenResponse.status);
    res.writeHead(302, { Location: "/?auth=retry" });
    res.end();
    return;
  }

  const tokens = await tokenResponse.json();
  const meResponse = await fetch("https://auth.hackclub.com/api/v1/me", {
    headers: {
      Authorization: `Bearer ${tokens.access_token}`,
      Accept: "application/json",
    },
  });

  if (!meResponse.ok) {
    console.error("Hack Club Auth profile request failed.", meResponse.status);
    res.writeHead(302, { Location: "/?auth=retry" });
    res.end();
    return;
  }

  const me = await meResponse.json();
  const identity = me.identity || {};
  const slack = identity.slack_id ? await loadSlackProfile(identity.slack_id) : null;

  const identityId = identity.id || "";
  const saved = identityId ? readUser(identityId) : null;
  const sessionId = crypto.randomBytes(24).toString("hex");
  const profile = {
    identityId,
    officialName: [identity.first_name, identity.last_name].filter(Boolean).join(" "),
    slackName: "",
    slackDisplayName: slack?.displayName || "",
    slackId: identity.slack_id || "",
    ...settingsOf(saved),
  };
  writeSession(sessionId, profile);
  if (identityId) writeUser(identityId, profile);

  res.writeHead(302, {
    Location: "/",
    "Set-Cookie": [
      cookie("session", sign(sessionId), SESSION_LASTS),
      cookie("oauth_state", "", 0),
    ],
  });
  res.end();
}

function logout(req, res) {
  const sessionId = readSignedCookie(req, "session");
  if (sessionId) deleteSession(sessionId);
  res.writeHead(302, {
    Location: "/",
    "Set-Cookie": cookie("session", "", 0),
  });
  res.end();
}

// Everything kept about a person, and their logins on every device.
function deleteAccount(req, res) {
  const { sessionId, session } = signedIn(req);
  if (!session) return sendJson(res, 401, { error: "Not signed in" });
  deleteSession(sessionId);
  if (session.identityId) {
    for (const id of sessionIds()) if (readSession(id)?.identityId === session.identityId) deleteSession(id);
    fs.rmSync(userPath(session.identityId), { force: true });
  }
  res.setHeader("Set-Cookie", cookie("session", "", 0));
  sendJson(res, 200, { ok: true });
}

function sendSession(req, res) {
  const sessionId = readSignedCookie(req, "session");
  const session = sessionId ? withSettings(readSession(sessionId)) : null;
  const configured = Boolean(process.env.HCA_CLIENT_ID && process.env.HCA_CLIENT_SECRET);

  res.writeHead(200, { "Content-Type": "application/json; charset=utf-8" });
  res.end(
    JSON.stringify({
      authenticated: Boolean(session),
      authConfigured: configured,
      dashboardName: session?.dashboardName || "",
      needsSetup: Boolean(session) && !session.dashboardName,
      home: homeParts(session?.home),
      follows: session?.follows || {},
      profile: session,
    }),
  );
}

async function loadSlackProfile(slackId) {
  for (let attempt = 0; attempt < 4; attempt += 1) {
    const response = await fetch(`https://cachet.dunkirk.sh/users/${encodeURIComponent(slackId)}`, {
      headers: { Accept: "application/json" },
    });
    if (response.status === 202) {
      await wait(1500);
      continue;
    }
    if (!response.ok) return null;
    return response.json();
  }
  return null;
}

async function sendProgramPage(slug, res) {
  const list = await loadPrograms();
  if (list && !findProgram(list, slug)) {
    res.writeHead(302, { Location: "/programs" });
    res.end();
    return;
  }
  serveStatic("/index.html", res);
}

async function sendPrograms(res) {
  const list = await loadPrograms();
  if (!list) return sendJson(res, 502, { error: "Hack Club programs are unavailable" });
  const running = launchedPrograms(list).filter((program) => program.status === "ongoing");
  const approved = await Promise.race([loadProjects(), wait(PROJECTS_PATIENCE)]);
  sendJson(res, 200, {
    programs: running.map((program) => {
      const stats = approved?.byProgram[nameKey(program.name)];
      return {
        ...programCard(program),
        description: program.description || "",
        types: program.projectTypes || [],
        end: program.endDate || "",
        hours: stats?.projects >= ENOUGH_PROJECTS ? stats.averageHours : null,
      };
    }),
  });
}

async function sendProgram(slug, res) {
  const list = await loadPrograms();
  if (!list) return sendJson(res, 502, { error: "Hack Club programs are unavailable" });
  const program = findProgram(list, slug);
  if (!program) return sendJson(res, 404, { error: "Program not found" });

  sendJson(res, 200, {
    ...programCard(program),
    status: program.status,
    description: program.description || "",
    url: program.url || "",
    slackChannel: program.slackChannel || "",
    slackUrl: program.slackUrl || "",
    startDate: program.startDate || "",
    endDate: program.endDate || "",
    format: program.format || "",
    location: program.inPerson?.location || "",
    projectTypes: program.projectTypes || [],
    requirements: program.requirements || "",
    money: moneyOf(program),
  });
}

async function sendProgramStats(slug, res) {
  const list = await loadPrograms();
  const program = list && findProgram(list, slug);
  if (!program) return sendJson(res, 404, { error: "Program not found" });
  const approved = await loadProjects();
  if (!approved) return sendJson(res, 502, { error: "Approved projects are unavailable" });
  sendJson(res, 200, { days: approved.days, stats: approved.byProgram[nameKey(program.name)] || null });
}

async function lookForNews() {
  try {
    const [list, hackathons] = await Promise.all([loadPrograms(), listHackathons()]);
    const programs = list?.data || [];
    recordNews(programs, hackathons);
    return { programs, hackathons, events: newsEvents() };
  } catch (error) {
    console.error("Looking for news failed.", error);
    return null;
  }
}

async function sendNews(url, req, res) {
  const news = await lookForNews();
  if (!news) return sendJson(res, 502, { error: "News is unavailable" });
  const { session } = signedIn(req);
  if (!session) return sendJson(res, 401, { error: "Not signed in" });
  const { follows, seen } = session;
  sendJson(res, 200, { notices: noticesFor(news, { today: readerDay(url.searchParams.get("today")), follows, seen }) });
}

// The reader's own date, which is at most a day away from the date here.
function readerDay(wanted) {
  const isDay = /^\d{4}-\d\d-\d\d$/.test(wanted || "") && Math.abs(Date.parse(wanted) - Date.now()) < 48 * 60 * 60 * 1000;
  return isDay ? wanted : new Date().toISOString().slice(0, 10);
}

async function saveSeen(req, res) {
  const wanted = await readSent(req);
  const { sessionId, session } = signedIn(req);
  if (!session) return sendJson(res, 401, { error: "Not signed in" });
  if (!Array.isArray(wanted?.ids)) return sendJson(res, 400, { error: "Invalid request" });
  const ids = wanted.ids.filter((id) => typeof id === "string" && id.length < 100);
  session.seen = [...new Set([...(session.seen || []), ...ids])].slice(-SEEN_KEPT);
  saveSession(sessionId, session);
  sendJson(res, 200, { ok: true });
}

async function sendHome(res) {
  const [list, approved, pages, hackathons] = await Promise.all([
    loadPrograms(),
    loadProjects(),
    programPages(),
    listHackathons(),
  ]);
  if (!list && !approved) return sendJson(res, 502, { error: "The dashboard is unavailable" });
  const programs = list?.data || [];
  sendJson(res, 200, {
    running: list ? launchedPrograms(list).filter((program) => program.status === "ongoing").length : null,
    ending: endingSoon(programs)
      .slice(0, HOME_ENDING)
      .map((program) => ({ ...programCard(program), description: program.description || "", end: program.endDate })),
    starting: startingSoon(programs).slice(0, HOME_STARTING),
    week: approved && lastWeek(approved),
    projects: approved ? newestProjects(approved, HOME_ROW).map((project) => projectCard(project, pages)) : [],
    hackathons: hackathons.filter((hackathon) => !hackathon.over).slice(0, HOME_ROW),
  });
}

async function sendSearch(url, res) {
  const [list, approved, pages, hackathons] = await Promise.all([
    loadPrograms(),
    loadProjects(),
    programPages(),
    listHackathons(),
  ]);
  if (!list && !approved) return sendJson(res, 502, { error: "Search is unavailable" });
  // An upcoming program without a website has nowhere to lead.
  const programs = calendarOf(list?.data || []).filter((program) => program.address);
  const groups = searchEverything(url.searchParams.get("q") || "", {
    programs,
    hackathons: hackathons.filter((hackathon) => hackathon.address),
    approved,
    repos: readyRepos(),
    organizations: organizations() || [],
  });
  for (const group of groups) {
    if (group.kind === "projects") group.items = group.items.map((project) => projectCard(project, pages));
  }
  sendJson(res, 200, { groups });
}

async function sendCalendar(res) {
  const list = await loadPrograms();
  if (!list) return sendJson(res, 502, { error: "The calendar is unavailable" });
  const hackathons = await listHackathons();
  sendJson(res, 200, {
    programs: calendarOf(list.data),
    hackathons: hackathons.map(({ name, address, start, end }) => ({ name, address, start, end })),
  });
}

async function listHackathons() {
  return hackathonList((await loadHackathons()) || []);
}

async function sendHackathons(res) {
  const hackathons = await listHackathons();
  if (!hackathons.length) return sendJson(res, 502, { error: "Hackathons are unavailable" });
  sendJson(res, 200, { hackathons });
}

// These links lead to a new address every time, so a browser could never keep the pictures. From here it can.
async function sendHackathonImage(id, kind, res) {
  const source = (await loadHackathons())?.find((hackathon) => hackathon.id === id)?.[kind];
  if (!source) return sendJson(res, 404, { error: "Image not found" });
  try {
    const response = await fetch(source, { signal: AbortSignal.timeout(30000) });
    const type = response.headers.get("content-type") || "";
    if (!response.ok || !type.startsWith("image/")) throw new Error(`Image answered ${response.status} ${type}`);
    // Read whole before answering, so a reader who leaves in the middle can't break anything here.
    const image = Buffer.from(await response.arrayBuffer());
    res.writeHead(200, { "Content-Type": type, ...IMAGE_HEADERS, "Cache-Control": "private, max-age=86400" });
    res.end(image);
  } catch (error) {
    console.error(`Hackathon image ${id} ${kind} failed.`, error);
    sendJson(res, 502, { error: "Image is unavailable" });
  }
}

async function sendCountryPage(code, res) {
  const [approved, hackathons] = await Promise.all([loadProjects(), listHackathons()]);
  if (approved && !knownCountries(approved, hackathons).has(code)) {
    res.writeHead(302, { Location: "/stats" });
    res.end();
    return;
  }
  serveStatic("/index.html", res);
}

async function sendCountry(code, res) {
  const [approved, hackathons, pages, hackatime] = await Promise.all([
    loadProjects(),
    listHackathons(),
    programPages(),
    Promise.race([overview(), wait(HACKATIME_PATIENCE)]),
  ]);
  if (!approved) return sendJson(res, 502, { error: "Approved projects are unavailable" });
  const known = knownCountries(approved, hackathons);
  if (!known.has(code)) return sendJson(res, 404, { error: "Country not found" });

  const { latest, ...stats } = countryStats(approved, code);
  const local = hackathons.filter((hackathon) => hackathon.country === code);
  sendJson(res, 200, {
    name: countryName(code),
    days: approved.days,
    ...stats,
    countryTotal: statsOf(approved).countryTotal,
    hacking: hackatime?.people?.filter((person) => person.country === code).length ?? null,
    latest: latest.map((project) => projectCard(project, pages)),
    hackathonTotal: local.length,
    hackathons: local.slice(0, COUNTRY_HACKATHONS),
    known: [...known],
  });
}

// Countries with a page here: the ones with approved projects or hackathons.
function knownCountries(approved, hackathons) {
  const codes = [...statsOf(approved).countries, ...hackathons.map(({ country }) => ({ code: country }))];
  return new Set(codes.map(({ code }) => code).filter(Boolean));
}

async function sendArchive(res) {
  const list = await loadPrograms();
  if (!list) return sendJson(res, 502, { error: "The archive is unavailable" });
  const { programs, plain } = archiveOf(list.data);
  sendJson(res, 200, {
    programs: programs.map((program) => ({ ...programCard(program), ...archiveFacts(program) })),
    plain,
  });
}

async function sendStats(res) {
  const approved = await loadProjects();
  if (!approved) return sendJson(res, 502, { error: "Approved projects are unavailable" });
  sendJson(res, 200, statsOf(approved));
}

// Before the first list of organizations is ready there is nothing to show yet, which isn't an error.
async function sendMoney(res) {
  const all = organizations();
  if (!all) return sendJson(res, 200, { collecting: true });
  const list = await loadPrograms();
  const running = list ? launchedPrograms(list).filter((program) => program.status === "ongoing") : [];
  sendJson(res, 200, {
    ...moneyFacts(all),
    programs: running
      .map((program) => ({ name: program.name, slug: program.slug, money: moneyOf(program) }))
      .filter(({ money }) => money)
      .map(({ name, slug, money }) => ({ name, slug, received: money.received, left: money.left })),
  });
}

function sendOrganizations(url, res) {
  const all = organizations();
  if (!all) return sendJson(res, 503, { error: "The organizations are still being collected" });
  sendJson(res, 200, findOrganizations(all, url.searchParams));
}

async function sendMovements(res) {
  const movements = await latestMovements();
  if (!movements) return sendJson(res, 502, { error: "HCB is unavailable" });
  sendJson(res, 200, movements);
}

async function sendOpenSource(res) {
  const openSource = await loadOpenSource();
  if (!openSource) return sendJson(res, 502, { error: "GitHub is unavailable" });
  sendJson(res, 200, { repos: openSource.repos, tasks: openTasks(openSource) });
}

async function sendLeaderboard(url, res) {
  const board = await leaderboard(url.searchParams);
  if (!board) return sendJson(res, 502, { error: "Hackatime is unavailable" });
  sendJson(res, 200, board);
}

async function sendProjects(url, res) {
  const approved = await loadProjects();
  if (!approved) return sendJson(res, 502, { error: "Approved projects are unavailable" });
  const found = searchProjects(approved, url.searchParams);
  const pages = await programPages();
  sendJson(res, 200, {
    ...found,
    days: approved.days,
    projects: found.projects.map((project) => projectCard(project, pages)),
  });
}

async function sendProjectFilters(res) {
  const approved = await loadProjects();
  if (!approved) return sendJson(res, 502, { error: "Approved projects are unavailable" });
  sendJson(res, 200, filterChoices(approved));
}

// Every approved project in as few letters as possible: id, program, title, hours, and whether it's new.
async function sendSky(req, res) {
  const approved = await loadProjects();
  if (!approved) return sendJson(res, 502, { error: "Approved projects are unavailable" });
  if (sky?.approved !== approved) {
    const pages = await programPages();
    const programs = new Map();
    const stars = approved.projects.map((project) => {
      const { program, title } = projectCard(project, pages);
      if (!programs.has(program)) programs.set(program, programs.size);
      const isFresh = Date.now() - project.approvedAt < FRESH;
      return [project.id, programs.get(program), title || `${program} project`, project.hours || 0, isFresh ? 1 : 0];
    });
    const body = Buffer.from(JSON.stringify({ days: approved.days, programs: [...programs.keys()], stars }));
    sky = { approved, body, zipped: zlib.gzipSync(body) };
  }
  const zips = /\bgzip\b/.test(req.headers["accept-encoding"] || "");
  res.writeHead(200, {
    "Content-Type": "application/json; charset=utf-8",
    Vary: "Accept-Encoding",
    ...(zips && { "Content-Encoding": "gzip" }),
  });
  res.end(zips ? sky.zipped : sky.body);
}

async function sendProjectPage(id, res) {
  const approved = await loadProjects();
  if (approved && !findProject(approved, id)) {
    res.writeHead(302, { Location: "/projects" });
    res.end();
    return;
  }
  serveStatic("/index.html", res);
}

async function sendProject(id, res) {
  const approved = await loadProjects();
  if (!approved) return sendJson(res, 502, { error: "Approved projects are unavailable" });
  const project = findProject(approved, id);
  if (!project) return sendJson(res, 404, { error: "Project not found" });

  const pages = await programPages();
  const others = sameMaker(approved, project);
  sendJson(res, 200, {
    ...projectCard(project, pages),
    days: approved.days,
    countries: project.countries.map((code) => ({ code, name: countryName(code) })),
    usernames: project.usernames,
    stars: project.stars,
    approvals: project.approvals,
    hoursCompared: compareHours(approved, project),
    archivedCode: project.archivedCode,
    archivedDemo: project.archivedDemo,
    onGithub: Boolean(repoOf(project.code)),
    makerTotal: others.length,
    makerProjects: others.slice(0, MAKER_PROJECTS).map((other) => projectCard(other, pages)),
  });
}

async function sendRepo(id, load, res) {
  const project = findProject(await loadProjects(), id);
  if (!project || !repoOf(project.code)) return sendJson(res, 404, { error: "Repo not found" });
  try {
    sendJson(res, 200, await load(project));
  } catch (error) {
    console.error("GitHub request failed.", error);
    sendJson(res, 502, { error: "GitHub is unavailable" });
  }
}

async function programPages() {
  const list = await loadPrograms();
  return new Map(list ? launchedPrograms(list).map((program) => [nameKey(program.name), program]) : []);
}

function projectCard(project, pages) {
  const program = pages.get(nameKey(project.program));
  return {
    id: project.id,
    title: project.title,
    description: project.description,
    authors: project.authors,
    hours: project.hours,
    approvedAt: project.approvedAt,
    code: project.code,
    demo: project.demo,
    hasImage: Boolean(project.image),
    program: program?.name || project.program,
    programSlug: program?.slug || "",
  };
}

async function sendProjectImage(id, res) {
  const image = await projectImage(id);
  if (!image) return sendJson(res, 404, { error: "Image not found" });
  res.writeHead(302, { Location: image, "Cache-Control": "no-store" });
  res.end();
}

// Programs with a page here, running or ended. One without a logo is listed by the API but has not really launched.
function launchedPrograms(list) {
  return list.data.filter((program) => program.logoUrl && program.status !== "upcoming");
}

function findProgram(list, slug) {
  return launchedPrograms(list).find((program) => program.slug === slug);
}

function programCard(program) {
  return {
    id: program.id,
    slug: program.slug,
    name: program.name,
    color: program.background?.color || "",
    textColor: program.theme?.text || "",
    textShadow: Boolean(program.theme?.textShadow),
    hasBackground: Boolean(program.background?.imageUrl),
  };
}

function sendJson(res, status, body) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(body));
}

// Newest list available: memory, then the API, then the last copy saved on disk.
async function loadPrograms() {
  if (programs && Date.now() - programs.fetchedAt < PROGRAMS_MAX_AGE) return programs;

  programsRequest ??= fetchPrograms().finally(() => {
    programsRequest = null;
  });
  try {
    programs = await programsRequest;
  } catch (error) {
    console.error("Hack Club programs request failed.", error);
    programs ??= readJson(PROGRAMS_FILE);
  }
  return programs;
}

async function fetchPrograms() {
  const response = await fetch(PROGRAMS_URL, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok) throw new Error(`Events API answered ${response.status}`);
  const { data } = await response.json();
  if (!Array.isArray(data)) throw new Error("Events API answered without a list");

  const list = { fetchedAt: Date.now(), data };
  fs.mkdirSync(path.dirname(PROGRAMS_FILE), { recursive: true });
  fs.writeFileSync(PROGRAMS_FILE, JSON.stringify(list));
  return list;
}

// Image links from the API expire after about two hours, so the files are kept here.
async function sendProgramImage(id, kind, res) {
  const filePath = path.join(PROGRAM_IMAGES_DIR, `${id}-${kind}`);
  let info = readJson(`${filePath}.json`);

  if (!info || Date.now() - info.fetchedAt > PROGRAM_IMAGE_MAX_AGE) {
    if (!imageRequests.has(filePath)) {
      const request = downloadProgramImage(id, kind, filePath).finally(() => imageRequests.delete(filePath));
      imageRequests.set(filePath, request);
    }
    try {
      info = await imageRequests.get(filePath);
    } catch (error) {
      console.error(`Program image ${id} ${kind} failed.`, error);
    }
  }

  if (!info) {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
    res.end("Not found");
    return;
  }

  const image = await fs.promises.readFile(filePath);
  res.writeHead(200, {
    "Content-Type": info.type,
    "Cache-Control": "private, max-age=3600",
    ...IMAGE_HEADERS,
  });
  res.end(image);
}

async function downloadProgramImage(id, kind, filePath) {
  const list = await loadPrograms();
  const program = list?.data.find((item) => item.id === id);
  const source = kind === "logo" ? program?.logoUrl : program?.background?.imageUrl;
  if (!source) return null;

  const response = await fetch(source, { signal: AbortSignal.timeout(30000) });
  const type = response.headers.get("content-type") || "";
  if (!response.ok || !type.startsWith("image/")) throw new Error(`Image answered ${response.status} ${type}`);

  const info = { type, fetchedAt: Date.now() };
  await fs.promises.mkdir(PROGRAM_IMAGES_DIR, { recursive: true });
  await fs.promises.writeFile(filePath, Buffer.from(await response.arrayBuffer()));
  await fs.promises.writeFile(`${filePath}.json`, JSON.stringify(info));
  return info;
}

function readJson(filePath) {
  try {
    return JSON.parse(fs.readFileSync(filePath, "utf8"));
  } catch {
    return null;
  }
}

function serveStatic(pathname, res) {
  const relative = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(PUBLIC_DIR, relative));
  if (!filePath.startsWith(PUBLIC_DIR)) {
    res.writeHead(403);
    res.end();
    return;
  }

  fs.readFile(filePath, (error, data) => {
    if (error) {
      res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      res.end("Not found");
      return;
    }

    res.writeHead(200, { "Content-Type": contentType(filePath), "Cache-Control": "no-cache" });
    res.end(relative === "/index.html" ? data.toString("utf8").replace("{{APP_URL}}", APP_URL) : data);
  });
}

function contentType(filePath) {
  if (filePath.endsWith(".html")) return "text/html; charset=utf-8";
  if (filePath.endsWith(".css")) return "text/css; charset=utf-8";
  if (filePath.endsWith(".js")) return "text/javascript; charset=utf-8";
  if (filePath.endsWith(".json")) return "application/json; charset=utf-8";
  if (filePath.endsWith(".svg")) return "image/svg+xml";
  if (filePath.endsWith(".png")) return "image/png";
  if (filePath.endsWith(".woff2")) return "font/woff2";
  return "application/octet-stream";
}

// Saves the settings that were sent and leaves the others as they are.
async function saveSettings(req, res) {
  const [wanted, list] = await Promise.all([readSent(req), loadPrograms()]);
  const { sessionId, session } = signedIn(req);
  if (!session) return sendJson(res, 401, { error: "Not signed in" });
  if (!wanted) return sendJson(res, 400, { error: "Invalid request" });

  if ("dashboardName" in wanted) {
    const dashboardName = String(wanted.dashboardName || "").trim();
    if (!dashboardName) return sendJson(res, 400, { error: "Dashboard name is required" });
    session.dashboardName = dashboardName.slice(0, 48);
  }
  if ("home" in wanted) session.home = homeParts(wanted.home);
  if ("program" in wanted) {
    const { id, notify } = wanted.program || {};
    if (!list?.data.some((program) => program.id === id)) return sendJson(res, 400, { error: "Program not found" });
    const { [id]: before, ...others } = session.follows || {};
    session.follows = ["follow", "mute"].includes(notify) ? { ...others, [id]: notify } : others;
  }

  saveSession(sessionId, session);
  sendJson(res, 200, {
    dashboardName: session.dashboardName,
    home: homeParts(session.home),
    follows: session.follows || {},
  });
}

// Read after everything slow is done, so two changes made together don't undo each other.
function signedIn(req) {
  const sessionId = readSignedCookie(req, "session");
  return { sessionId, session: sessionId ? withSettings(readSession(sessionId)) : null };
}

function saveSession(sessionId, session) {
  writeSession(sessionId, session);
  if (session.identityId) writeUser(session.identityId, session);
}

async function readSent(req) {
  try {
    const sent = JSON.parse(await readBody(req));
    return sent && typeof sent === "object" ? sent : null;
  } catch {
    return null;
  }
}

// Settings belong to the person, so a change made on one computer reaches the others.
function withSettings(session) {
  const saved = session?.identityId ? readUser(session.identityId) : null;
  return saved ? { ...session, ...settingsOf(saved) } : session;
}

function settingsOf(saved) {
  return Object.fromEntries(SETTINGS.map((name) => [name, saved?.[name]]));
}

// Every part exactly once: the chosen ones in their order, then any that were added since.
function homeParts(saved) {
  const chosen = new Map();
  for (const part of Array.isArray(saved) ? saved : []) {
    if (HOME_PARTS.includes(part?.id)) chosen.set(part.id, part.shown !== false);
  }
  for (const id of HOME_PARTS) if (!chosen.has(id)) chosen.set(id, true);
  return [...chosen].map(([id, shown]) => ({ id, shown }));
}

function sessionPath(id) {
  return path.join(DATA_DIR, `${id}.json`);
}

function userPath(id) {
  return path.join(DATA_DIR, "users", `${encodeURIComponent(id)}.json`);
}

function writeUser(id, data) {
  fs.mkdirSync(path.join(DATA_DIR, "users"), { recursive: true });
  fs.writeFileSync(userPath(id), JSON.stringify(data));
}

function readUser(id) {
  try {
    return JSON.parse(fs.readFileSync(userPath(id), "utf8"));
  } catch {
    return null;
  }
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let length = 0;
    req.on("data", (chunk) => {
      length += chunk.length;
      if (length > LONGEST_BODY) reject(new Error("The request is too long"));
      else chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function writeSession(id, data) {
  fs.writeFileSync(sessionPath(id), JSON.stringify(data));
}

function readSession(id) {
  try {
    return JSON.parse(fs.readFileSync(sessionPath(id), "utf8"));
  } catch {
    return null;
  }
}

function deleteSession(id) {
  fs.rmSync(sessionPath(id), { force: true });
}

function sessionIds() {
  return fs
    .readdirSync(DATA_DIR)
    .filter((name) => /^[0-9a-f]{48}\.json$/.test(name))
    .map((name) => path.basename(name, ".json"));
}

// Saving a setting renews the file but not the cookie, so a file this old can't belong to a working login.
function removeOldSessions() {
  for (const id of sessionIds()) {
    const saved = fs.statSync(sessionPath(id), { throwIfNoEntry: false });
    if (saved && Date.now() - saved.mtimeMs > SESSION_LASTS * 1000) deleteSession(id);
  }
}

function callbackUri(req) {
  const host = String(req.headers.host || "");
  if (host === `localhost:${PORT}` || host === `127.0.0.1:${PORT}`) {
    return `http://${host}/auth/callback`;
  }
  return REDIRECT_URI || `http://localhost:${PORT}/auth/callback`;
}

function cookie(name, value, maxAge) {
  const secure = APP_URL.startsWith("https:") ? "; Secure" : "";
  return `${name}=${encodeURIComponent(value)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

function readCookie(req, name) {
  const header = req.headers.cookie || "";
  const parts = header.split(";").map((part) => part.trim());
  const match = parts.find((part) => part.startsWith(`${name}=`));
  return match ? decodeURIComponent(match.slice(name.length + 1)) : "";
}

function sign(value) {
  const signature = crypto.createHmac("sha256", SESSION_SECRET).update(value).digest("hex");
  return `${value}.${signature}`;
}

function readSignedCookie(req, name) {
  const raw = readCookie(req, name);
  const split = raw.lastIndexOf(".");
  if (split < 1) return "";
  const value = raw.slice(0, split);
  const signature = raw.slice(split + 1);
  const expected = crypto.createHmac("sha256", SESSION_SECRET).update(value).digest("hex");
  const left = Buffer.from(signature);
  const right = Buffer.from(expected);
  if (left.length !== right.length || !crypto.timingSafeEqual(left, right)) return "";
  return value;
}

function loadEnv(filePath) {
  if (!fs.existsSync(filePath)) return;
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const index = trimmed.indexOf("=");
    if (index < 1) continue;
    const key = trimmed.slice(0, index).trim();
    const value = trimmed.slice(index + 1).trim();
    if (!(key in process.env)) process.env[key] = value;
  }
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
