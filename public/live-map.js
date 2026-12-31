import { getJson } from "/helpers.js";

const SVG = "http://www.w3.org/2000/svg";
const GRID = 14;
const EDGE_POINTS = 90;

// A light in every country where somebody is hacking. Returns a function that draws new totals.
export async function startLiveMap(holder, { onPoint, onPick }) {
  const { width, height, countries: shapes, dots } = await getJson("/images/world-map.json");
  const svg = make("svg", { viewBox: `0 0 ${width} ${height}`, "aria-hidden": "true" });
  const land = make("g", {});
  const lights = make("g", {});
  const areas = new Map();
  for (const [code, d] of Object.entries(shapes)) {
    const area = make("path", { d, class: "live-land" });
    areas.set(code, area);
    land.append(area);
  }
  svg.append(land, lights);
  holder.replaceChildren(svg);
  holder.scrollLeft = (holder.scrollWidth - holder.clientWidth) / 2;

  const codeAt = (event) => event.target.dataset?.code;
  svg.addEventListener("pointermove", (event) => onPoint(codeAt(event)));
  svg.addEventListener("pointerleave", () => onPoint());
  svg.addEventListener("click", (event) => {
    if (codeAt(event)) onPick(codeAt(event));
  });

  const centers = new Map(Object.entries(dots));
  const centerOf = (code) => {
    if (!centers.has(code)) centers.set(code, shapes[code] ? middleOf(svg, shapes[code]) : null);
    return centers.get(code);
  };

  return (totals, chosen) => {
    for (const [code, area] of areas) {
      if (totals.has(code)) area.dataset.code = code;
      else delete area.dataset.code;
      area.classList.toggle("live-chosen", code === chosen);
    }
    // The largest lights go first, so a small one beside them stays on top.
    const lit = [...totals].filter(([code]) => centerOf(code)).sort(([, a], [, b]) => b.people - a.people);
    lights.replaceChildren(
      ...lit.flatMap(([code, { people }], index) => {
        const [cx, cy] = centerOf(code);
        const r = 1.9 + 0.75 * Math.sqrt(people);
        const wave = make("circle", { cx, cy, r, class: "live-wave" });
        wave.style.animationDelay = `${-((index * 0.37) % 2.4)}s`;
        const light = make("circle", { cx, cy, r, class: "live-light" });
        light.dataset.code = code;
        light.classList.toggle("live-chosen", code === chosen);
        return [wave, light];
      }),
    );
  };
}

function make(name, attributes) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

// The middle of a country's box can be in the country next to it, so this looks for the point farthest from any border.
function middleOf(svg, outline) {
  let largest = null;
  for (const d of outline.split(/(?=M)/).filter(Boolean)) {
    const path = make("path", { d });
    svg.append(path);
    const box = path.getBBox();
    const size = box.width * box.height;
    if (largest && largest.size >= size) {
      path.remove();
      continue;
    }
    largest?.path.remove();
    largest = { path, box, size };
  }

  const { path, box } = largest;
  const length = path.getTotalLength();
  const edge = Array.from({ length: EDGE_POINTS }, (_, index) => path.getPointAtLength((length * index) / EDGE_POINTS));
  let best = [box.x + box.width / 2, box.y + box.height / 2];
  let farthest = 0;
  for (let column = 0.5; column < GRID; column += 1) {
    for (let row = 0.5; row < GRID; row += 1) {
      const at = new DOMPoint(box.x + (box.width * column) / GRID, box.y + (box.height * row) / GRID);
      const distance = Math.min(...edge.map((other) => Math.hypot(other.x - at.x, other.y - at.y)));
      if (distance <= farthest || !path.isPointInFill(at)) continue;
      farthest = distance;
      best = [at.x, at.y];
    }
  }
  path.remove();
  return best;
}
