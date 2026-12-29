import { getJson } from "/helpers.js";

const SVG = "http://www.w3.org/2000/svg";
const EMPTY = "#f3dfe2";
const LIGHTEST = [250, 190, 199];
const DARKEST = [150, 15, 38];
const CHOSEN = "#ec3750";
const NEARBY = "#f3b9c2";
// A region is drawn 16 by 10, like the pictures of projects.
const REGION_SHAPE = 1.6;
const ROOM = 1.7;
const SMALLEST_VIEW = 45;
const MAIN_PART = 0.15;

// Country shapes from Natural Earth (public domain), drawn in the Equal Earth projection.
export async function drawMap(holder, countries, { onPoint, onOpen }) {
  const { width, height, countries: shapes, dots } = await getJson("/images/world-map.json");
  const known = new Map(countries.map((country) => [country.code, country]));
  const most = Math.max(...countries.map((country) => country.projects));

  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
  // The ranking under the map holds the same numbers as text and links.
  svg.setAttribute("aria-hidden", "true");
  for (const [code, outline] of Object.entries(shapes)) {
    svg.append(area("path", { d: outline }, known.get(code), most));
  }
  // The smallest countries would be too small to see or point at.
  for (const [code, [x, y]] of Object.entries(dots)) {
    if (known.has(code)) svg.append(area("circle", { cx: x, cy: y, r: 3.5 }, known.get(code), most));
  }

  watch(svg, (code) => onPoint(known.get(code)), (code) => onOpen(known.get(code)));
  holder.replaceChildren(svg);
  // On a phone the map is wider than its place, and starts from the middle.
  holder.scrollLeft = (holder.scrollWidth - holder.clientWidth) / 2;
}

// A mouse points first and then clicks. A finger can only tap, so its first tap points and its second one opens.
function watch(svg, onPoint, onOpen) {
  const codeAt = (event) => event.target.dataset?.code;
  let tapped;
  svg.addEventListener("pointermove", (event) => {
    if (event.pointerType !== "touch") onPoint(codeAt(event));
  });
  svg.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch") onPoint();
  });
  svg.addEventListener("click", (event) => {
    const code = codeAt(event);
    if (event.pointerType === "touch" && code !== tapped) {
      tapped = code;
      onPoint(code);
    } else if (code) onOpen(code);
  });
}

function area(name, attributes, country, most) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  element.setAttribute("fill", country ? shade(country.projects, most) : EMPTY);
  if (country) element.dataset.code = country.code;
  return element;
}

// One country in the middle, with its neighbours around it.
export async function drawRegion(holder, code, known, { onPoint, onOpen }) {
  const { width, height, countries: shapes, dots } = await getJson("/images/world-map.json");
  const svg = document.createElementNS(SVG, "svg");
  svg.setAttribute("aria-hidden", "true");
  holder.replaceChildren(svg);
  const view = viewAround(svg, shapes[code], dots[code], width, height);
  svg.setAttribute("viewBox", `${view.x} ${view.y} ${view.width} ${view.height}`);

  const colour = (other) => (other === code ? CHOSEN : known.has(other) ? NEARBY : EMPTY);
  const draw = (name, attributes, other) => {
    const element = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    element.setAttribute("fill", colour(other));
    if (known.has(other) && other !== code) element.dataset.code = other;
    svg.append(element);
  };
  for (const [other, outline] of Object.entries(shapes)) draw("path", { d: outline }, other);
  for (const [other, [x, y]] of Object.entries(dots)) {
    if (known.has(other)) draw("circle", { cx: x, cy: y, r: view.width / (other === code ? 45 : 90) }, other);
  }

  watch(svg, onPoint, onOpen);
}

// Far-away islands would shrink the country itself, so only its larger parts set the frame.
function viewAround(svg, outline, dot, mapWidth, mapHeight) {
  const parts = (outline || "")
    .split(/(?=M)/)
    .filter(Boolean)
    .map((d) => {
      const path = document.createElementNS(SVG, "path");
      path.setAttribute("d", d);
      svg.append(path);
      const box = path.getBBox();
      path.remove();
      return box;
    });
  const largest = Math.max(...parts.map((box) => box.width * box.height));
  const main = parts.filter((box) => box.width * box.height >= largest * MAIN_PART);
  if (!main.length) main.push({ x: dot?.[0] ?? mapWidth / 2, y: dot?.[1] ?? mapHeight / 2, width: 0, height: 0 });
  const left = Math.min(...main.map((box) => box.x));
  const right = Math.max(...main.map((box) => box.x + box.width));
  const top = Math.min(...main.map((box) => box.y));
  const bottom = Math.max(...main.map((box) => box.y + box.height));

  const wanted = Math.max((right - left) * ROOM, (bottom - top) * ROOM * REGION_SHAPE, SMALLEST_VIEW);
  const width = Math.min(wanted, mapWidth, mapHeight * REGION_SHAPE);
  const height = width / REGION_SHAPE;
  const inside = (value, most) => Math.min(Math.max(value, 0), most);
  return {
    x: inside((left + right - width) / 2, mapWidth - width),
    y: inside((top + bottom - height) / 2, mapHeight - height),
    width,
    height,
  };
}

// A few countries have thousands of projects and most have a handful, so the shades follow a log scale.
function shade(projects, most) {
  const strength = most > 1 ? Math.log(projects) / Math.log(most) : 1;
  const mix = LIGHTEST.map((light, index) => Math.round(light + (DARKEST[index] - light) * strength));
  return `rgb(${mix.join(" ")})`;
}
