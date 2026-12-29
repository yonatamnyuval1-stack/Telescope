import { DAY, dateRange, outsideLink, startsIn, today } from "/helpers.js";

export function hackathonCard(hackathon) {
  const card = document.createElement("li");
  card.className = "project hackathon";

  const banner = document.createElement("div");
  banner.className = "project-image";
  if (hackathon.hasBanner) banner.append(picture(hackathon, "banner"));
  card.append(banner);
  if (!hackathon.over) {
    const flag = document.createElement("p");
    flag.className = "card-flag";
    flag.textContent = timing(hackathon);
    card.append(flag);
  }

  const about = document.createElement("div");
  about.className = "hackathon-about";
  if (hackathon.hasLogo) {
    const logo = picture(hackathon, "logo");
    logo.className = "hackathon-logo";
    about.append(logo);
  }
  const text = document.createElement("div");
  const title = document.createElement("h3");
  title.className = "project-title";
  const name = hackathon.address
    ? outsideLink(hackathon.name, hackathon.address, "project-open")
    : document.createElement("span");
  name.textContent = hackathon.name;
  name.dir = "auto";
  title.append(name);
  text.append(title, line(dateRange(hackathon)), line(whereabouts(hackathon)));
  about.append(text);
  card.append(about);
  return card;
}

export function whereabouts({ format, place }) {
  if (format === "online") return "Online";
  if (format === "hybrid") return place ? `${place} and online` : "In person and online";
  return place || "In person";
}

function timing({ start, end }) {
  if (Date.parse(start) >= today()) return startsIn(Date.parse(start));
  return Date.parse(end) - today() < DAY ? "Last day" : "Happening now";
}

function picture({ id }, kind) {
  const image = document.createElement("img");
  image.alt = "";
  image.loading = "lazy";
  image.addEventListener("error", () => image.remove());
  image.src = `/api/hackathons/${id}/${kind}`;
  return image;
}

function line(text) {
  const element = document.createElement("p");
  element.className = "project-source";
  element.textContent = text;
  return element;
}
