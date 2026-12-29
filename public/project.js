import { count, formatDate, getJson, outsideLink, pair, textLink } from "/helpers.js";
import { hasDemo, projectCard, projectName, showImage, sourceOf } from "/project-card.js";

const DAY = 24 * 60 * 60 * 1000;
const LANGUAGE_COLORS = ["#ec3750", "#ff8c37", "#33d6a6", "#338eda", "#a633d6"];
const OTHER_COLOR = "#8492a6";

const byId = (id) => document.getElementById(id);

export async function showProject(id) {
  byId("project").hidden = false;
  let project;
  try {
    project = await getJson(`/api/projects/${id}`);
  } catch (error) {
    console.error(error);
    byId("project-error").hidden = false;
    return;
  }

  document.title = projectName(project);
  showImage(byId("project-image"), project);
  byId("project-title").textContent = projectName(project);
  byId("project-source").append(...sourceOf(project));
  byId("project-description").textContent = project.description;
  byId("project-links").append(...links(project));
  showNumbers(project);
  showApproval(project);
  showMaker(project);
  byId("project-dashboard").hidden = false;
  await showRepo(project);
}

function links(project) {
  const main = project.onGithub ? "Open repo" : "Open code";
  return [
    project.code && outsideLink(main, project.code, "program-link"),
    hasDemo(project) && outsideLink("Open demo", project.demo, "program-link program-link-slack"),
    project.archivedCode && outsideLink("Archived code", project.archivedCode, "program-link program-link-slack"),
    project.archivedDemo && outsideLink("Archived demo", project.archivedDemo, "program-link program-link-slack"),
  ].filter(Boolean);
}

function showNumbers(project, repo) {
  const items = [];
  if (project.hours) items.push([project.hours === 1 ? "hour approved" : "hours approved", project.hours]);
  if (repo) {
    items.push([repo.stars === 1 ? "star" : "stars", repo.stars]);
    items.push([repo.forks === 1 ? "fork" : "forks", repo.forks]);
    if (repo.commitsBeforeApproval !== null) {
      const commits = repo.commitsBeforeApproval === 1 ? "commit" : "commits";
      items.push([`${commits} before approval`, repo.commitsBeforeApproval]);
    }
  } else if (project.onGithub) {
    items.push([project.stars === 1 ? "star" : "stars", project.stars]);
  }
  byId("project-numbers").hidden = !items.length;
  byId("project-numbers").replaceChildren(
    ...items.map(([label, value]) => pair(label, value.toLocaleString("en-US"))),
  );
}

function showApproval(project, repo) {
  const compared = project.hoursCompared;
  const facts = [
    ["Approved", formatDate(project.approvedAt)],
    ["Waiting time (estimate)", repo && waitingTime(project, repo)],
    ["Hours compared", compared && `${project.program} average is ${compared.average}`],
    ["Rank by hours", compared && `More than ${compared.morePercent}% of ${project.program} projects`],
    ["Approvals", project.approvals.length > 1 && approvalList(project)],
    [project.countries.length === 1 ? "Country" : "Countries", project.countries.length && countryLinks(project)],
  ];
  byId("project-approval").replaceChildren(...rows(facts));
}

function countryLinks({ countries }) {
  const list = document.createElement("span");
  countries.forEach(({ code, name }, index) => {
    list.append(index ? ", " : "", textLink(name, `/countries/${code}`));
  });
  return list;
}

// Nobody publishes when a project was submitted. The last commit before the approval is the closest sign.
function waitingTime(project, repo) {
  if (!repo.lastCommitBeforeApproval) return "";
  const days = daysBetween(repo.lastCommitBeforeApproval, project.approvedAt);
  if (days <= 0) return "Same day as the last commit";
  return `About ${count(days, "day")} after the last commit`;
}

// Teammates are approved separately, often on the same day.
function approvalList(project) {
  const days = new Map();
  for (const { approvedAt, hours } of project.approvals) {
    const day = days.get(approvedAt) || { approvals: 0, hours: 0 };
    days.set(approvedAt, { approvals: day.approvals + 1, hours: day.hours + hours });
  }
  const list = document.createElement("ul");
  for (const [approvedAt, day] of days) {
    const item = document.createElement("li");
    const times = day.approvals > 1 ? `, ${day.approvals} approvals` : "";
    item.textContent = `${formatDate(approvedAt)}: ${count(day.hours, "hour")}${times}`;
    list.append(item);
  }
  return list;
}

async function showRepo(project) {
  const status = byId("project-repo-status");
  if (!project.onGithub) {
    status.textContent = "Repo details are only available for projects on GitHub.";
    return;
  }

  status.textContent = "Loading from GitHub…";
  let repo;
  try {
    repo = await getJson(`/api/projects/${project.id}/repo`);
  } catch (error) {
    console.error(error);
    status.textContent = "Couldn't reach GitHub. Refresh the page to try again.";
    return;
  }
  if (repo.status !== "ok") {
    status.textContent = unavailable(repo, project);
    return;
  }

  status.textContent = repo.folder ? "This project is one folder in a repo, so these numbers cover the whole repo." : "";
  showNumbers(project, repo);
  showApproval(project, repo);
  byId("project-repo").replaceChildren(...rows(repoFacts(project, repo)));
  showLanguages(repo.languages);
  showReadme(project);
}

function unavailable(repo, project) {
  if (repo.status === "limit") {
    const time = new Date(repo.resetAt).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
    return `GitHub's hourly limit is used up. Repo details will load again at ${time}.`;
  }
  const archived = project.archivedCode ? " The archived code may still open." : "";
  return `This repo was deleted or made private.${archived}`;
}

function repoFacts(project, repo) {
  return [
    ["Repo", outsideLink(repo.fullName, repo.url)],
    ["Owner", outsideLink(repo.fullName.split("/")[0], repo.ownerUrl)],
    ["Fork of", repo.forkOf && outsideLink(repo.forkOf, `https://github.com/${repo.forkOf}`)],
    ["Created", withDistance(repo.createdAt, project.approvedAt)],
    [
      "Last commit before approval",
      repo.lastCommitBeforeApproval && withDistance(repo.lastCommitBeforeApproval, project.approvedAt),
    ],
    ["Last push", repo.pushedAt && withDistance(repo.pushedAt, project.approvedAt)],
    ["Watchers", repo.watchers.toLocaleString("en-US")],
    ["Open issues and pull requests", repo.openIssues.toLocaleString("en-US")],
    ["License", repo.license || "None"],
    ["Size", formatSize(repo.sizeKb)],
    ["Topics", repo.topics.join(", ")],
    ["Status", repo.archived && "Archived by its owner"],
  ];
}

function withDistance(date, approvedAt) {
  const days = daysBetween(date, approvedAt);
  if (days === 0) return `${formatDate(date)} (approval day)`;
  return `${formatDate(date)} (${count(Math.abs(days), "day")} ${days > 0 ? "before" : "after"} approval)`;
}

function daysBetween(from, to) {
  return Math.floor(new Date(to) / DAY) - Math.floor(new Date(from) / DAY);
}

function formatSize(kilobytes) {
  if (kilobytes < 1024) return `${kilobytes} KB`;
  return `${(kilobytes / 1024).toLocaleString("en-US", { maximumFractionDigits: 1 })} MB`;
}

function showLanguages(languages) {
  const all = Object.entries(languages);
  const total = all.reduce((sum, [, bytes]) => sum + bytes, 0);
  if (!total) return;

  const shown = all.slice(0, LANGUAGE_COLORS.length).map(([name, bytes], index) => ({
    name,
    share: bytes / total,
    color: LANGUAGE_COLORS[index],
  }));
  const rest = 1 - shown.reduce((sum, { share }) => sum + share, 0);
  if (all.length > shown.length) shown.push({ name: "Other", share: rest, color: OTHER_COLOR });

  const panel = byId("project-languages");
  panel.querySelector(".language-bar").replaceChildren(
    ...shown.map(({ share, color }) => {
      const part = document.createElement("span");
      part.style.flexGrow = share;
      part.style.background = color;
      return part;
    }),
  );
  panel.querySelector(".language-list").replaceChildren(
    ...shown.map(({ name, share, color }) => {
      const item = document.createElement("li");
      item.style.setProperty("--color", color);
      item.textContent = `${name} ${share < 0.001 ? "under 0.1" : (share * 100).toFixed(1)}%`;
      return item;
    }),
  );
  panel.hidden = false;
}

// The README costs another GitHub request, so it only loads when asked for.
function showReadme(project) {
  const panel = byId("project-readme");
  const button = panel.querySelector("button");
  const status = panel.querySelector(".panel-note");
  panel.hidden = false;

  button.addEventListener("click", async () => {
    button.disabled = true;
    status.textContent = "Loading README…";
    try {
      const readme = await getJson(`/api/projects/${project.id}/readme`);
      if (readme.status === "ok") {
        status.textContent = "";
        button.remove();
        panel.append(readmeFrame(readme));
        return;
      }
      status.textContent = readme.status === "limit" ? unavailable(readme, project) : "This repo has no README.";
      if (readme.status === "missing") button.remove();
    } catch (error) {
      console.error(error);
      status.textContent = "Couldn't load the README.";
    }
    button.disabled = false;
  });
}

// Other people wrote this page, so it opens in a frame that can't run scripts.
function readmeFrame({ html, repo }) {
  const page = new DOMParser().parseFromString(html, "text/html");
  for (const link of page.querySelectorAll("a[href]")) {
    const address = link.getAttribute("href");
    const base = address.startsWith("#") ? `https://github.com/${repo}` : `https://github.com/${repo}/blob/HEAD/`;
    if (URL.canParse(address, base)) link.href = new URL(address, base).href;
  }
  for (const image of page.querySelectorAll("img[src]")) {
    // The frame gets its height once it loads, and lazy images don't hold that up.
    image.loading = "lazy";
    const base = `https://raw.githubusercontent.com/${repo}/HEAD/`;
    const address = image.getAttribute("src").replace(/^\/(?!\/)/, "");
    if (URL.canParse(address, base)) image.src = new URL(address, base).href;
  }

  const frame = document.createElement("iframe");
  frame.className = "readme";
  frame.title = "README";
  frame.sandbox = "allow-same-origin allow-popups allow-popups-to-escape-sandbox";
  frame.srcdoc = `<!DOCTYPE html><base target="_blank"><link rel="stylesheet" href="/readme.css"><body>${page.body.innerHTML}</body>`;
  frame.addEventListener("load", () => {
    const content = frame.contentDocument.body;
    const fit = () => (frame.style.height = `${content.offsetHeight}px`);
    new ResizeObserver(fit).observe(content);
    fit();
  });
  return frame;
}

function showMaker(project) {
  if (!project.makerTotal) return;
  const panel = byId("project-maker");
  const shown = project.makerProjects.length;
  panel.querySelector("h3").textContent =
    project.makerTotal > shown
      ? `More from this maker (${shown} of ${project.makerTotal})`
      : "More from this maker";
  panel.querySelector("ul").replaceChildren(...project.makerProjects.map(projectCard));
  panel.hidden = false;
}

function rows(facts) {
  return facts.filter(([, value]) => value).map(([label, value]) => pair(label, value));
}
