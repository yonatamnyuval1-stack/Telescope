import { count, DAY, getJson, outsideLink, shortDate, textLink, today } from "/helpers.js";
import { closable } from "/window.js";

const CHECK_EVERY = 5 * 60 * 1000;

const byId = (id) => document.getElementById(id);
const dialog = byId("news");
const button = byId("news-open");
const badge = byId("news-count");
const status = byId("news-status");

export function startBell(session) {
  closable(dialog);
  if (!session.authenticated) {
    status.textContent = "Log in to see what's new.";
    button.addEventListener("click", () => dialog.showModal());
    return;
  }

  button.addEventListener("click", open);
  // Following or muting a program changes what belongs here.
  document.addEventListener("followchange", check);
  check();
  setInterval(check, CHECK_EVERY);
}

async function check() {
  if (dialog.open) return;
  try {
    showCount(await load());
  } catch (error) {
    console.error(error);
  }
}

async function open() {
  dialog.showModal();
  try {
    const notices = await load();
    byId("news-list").replaceChildren(...notices.map(noticeRow));
    status.textContent = notices.length ? "" : "Nothing new right now.";
    const ids = notices.filter(({ unread }) => unread).flatMap((notice) => notice.ids);
    if (ids.length) await markSeen(ids);
    showCount([]);
  } catch (error) {
    console.error(error);
    status.textContent = "Couldn't load what's new. Try again in a moment.";
  }
}

async function load() {
  const day = new Date(today()).toISOString().slice(0, 10);
  return (await getJson(`/api/news?today=${day}`)).notices;
}

async function markSeen(ids) {
  const response = await fetch("/api/news/seen", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ids }),
  });
  if (!response.ok) throw new Error(`News answered ${response.status}`);
}

function showCount(notices) {
  const unread = notices.filter((notice) => notice.unread).length;
  badge.hidden = !unread;
  badge.textContent = unread;
  button.setAttribute("aria-label", unread ? `Notifications, ${unread} new` : "Notifications");
}

function noticeRow({ title, detail, address, items, followed, unread, daysLeft, at }) {
  const row = document.createElement("li");
  if (unread) row.className = "news-new";

  const head = document.createElement("p");
  head.className = "news-title";
  if (unread) head.append(hidden("New: "));
  head.append(address ? link(title, address) : title);
  row.append(head, line("news-when", at ? when(at) : left(daysLeft)));
  if (detail) row.append(line("news-detail", detail));
  if (items.length) row.append(line("news-detail", ...names(items)));
  if (followed) row.append(line("news-followed", "Following"));
  return row;
}

function names(items) {
  return items.flatMap(({ name, address }, index) => [index ? ", " : "", address ? link(name, address) : name]);
}

function link(label, address) {
  return address.startsWith("/") ? textLink(label, address) : outsideLink(label, address);
}

function line(className, ...content) {
  const element = document.createElement("p");
  element.className = className;
  element.append(...content);
  return element;
}

function hidden(text) {
  const element = document.createElement("span");
  element.className = "for-readers";
  element.textContent = text;
  return element;
}

function left(days) {
  return days ? `${count(days, "day")} left` : "Last day";
}

function when(at) {
  const date = new Date(at);
  const day = Date.UTC(date.getFullYear(), date.getMonth(), date.getDate());
  const ago = Math.round((today() - day) / DAY);
  return ["Today", "Yesterday"][ago] || shortDate(day);
}
