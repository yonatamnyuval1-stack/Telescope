const RANKS_SHOWN = 10;

export async function getJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url} answered ${response.status}`);
  return response.json();
}

export function pair(label, value) {
  const group = document.createElement("div");
  const term = document.createElement("dt");
  const description = document.createElement("dd");
  term.textContent = label;
  description.append(value);
  group.append(term, description);
  return group;
}

export function formatDate(date) {
  return new Date(date).toLocaleDateString("en-US", {
    day: "numeric",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function count(number, one, many = `${one}s`) {
  return `${number.toLocaleString("en-US")} ${number === 1 ? one : many}`;
}

export function textLink(label, address) {
  const link = document.createElement("a");
  link.textContent = label;
  link.href = address;
  return link;
}

export function outsideLink(label, address, className = "") {
  const link = textLink(label, address);
  if (className) link.className = className;
  link.target = "_blank";
  link.rel = "noopener noreferrer";
  return link;
}

// A row of a ranking: place, name, a bar compared with first place, and the amount.
export function rankRow(rank, content, share, value) {
  const row = document.createElement("tr");
  const place = document.createElement("td");
  place.className = "board-rank";
  if (rank <= 3) place.dataset.place = rank;
  place.textContent = rank.toLocaleString("en-US");

  const who = document.createElement("th");
  who.scope = "row";
  const label = document.createElement("div");
  label.append(content);
  who.append(label);

  const compared = document.createElement("td");
  compared.className = "board-bar";
  const bar = document.createElement("span");
  bar.style.width = `${share * 100}%`;
  compared.append(bar);

  const amount = document.createElement("td");
  amount.className = "board-time";
  amount.textContent = value;
  row.append(place, who, compared, amount);
  return row;
}

export const DAY = 24 * 60 * 60 * 1000;

// Program dates carry no time of day, so today is the local date at the same midnight.
export function today() {
  const now = new Date();
  return Date.UTC(now.getFullYear(), now.getMonth(), now.getDate());
}

export function countdown(endDate) {
  if (!endDate) return "No end date";
  const days = Math.round((Date.parse(endDate) - today()) / DAY);
  if (days < 0) return "Ended";
  if (days === 0) return "Last day";
  return days === 1 ? "1 day left" : `${days} days left`;
}

export function startsIn(start) {
  const days = Math.round((start - today()) / DAY);
  if (days <= 0) return "Starts today";
  return days === 1 ? "Starts tomorrow" : `Starts in ${count(days, "day")}`;
}

export function dateRange({ start, end }) {
  return start === end ? formatDate(start) : `${formatDate(start)} – ${formatDate(end)}`;
}

export function shortDate(date) {
  return new Date(date).toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function ago(date) {
  const minutes = Math.max(0, Math.floor((Date.now() - Date.parse(date)) / 60000));
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${count(minutes, "minute")} ago`;
  if (minutes < 24 * 60) return `${count(Math.floor(minutes / 60), "hour")} ago`;
  const days = Math.floor(minutes / (24 * 60));
  return days < 30 ? `${count(days, "day")} ago` : `on ${formatDate(date)}`;
}

export function dollars(amount) {
  return amount.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    minimumFractionDigits: Number.isInteger(amount) ? 0 : 2,
  });
}

// A small picture that leaves its colored place empty when it's missing or broken.
export function picture(address, className = "avatar") {
  const frame = document.createElement("span");
  frame.className = className;
  if (!address) return frame;
  const image = document.createElement("img");
  image.alt = "";
  image.loading = "lazy";
  image.referrerPolicy = "no-referrer";
  image.addEventListener("error", () => image.remove());
  image.src = address;
  frame.append(image);
  return frame;
}

// Lower case and without accents, for searching.
export function plainText(value) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}

// The first places of a ranking, or all of them.
export function drawRanking(rows, more, items, everything, describe) {
  const shown = everything ? items : items.slice(0, RANKS_SHOWN);
  rows.replaceChildren(
    ...shown.map((item, index) => {
      const { content, share, value } = describe(item);
      return rankRow(index + 1, content, share, value);
    }),
  );
  more.hidden = shown.length === items.length;
  more.textContent = `Show all ${items.length}`;
}
