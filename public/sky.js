import { count, getJson } from "/helpers.js";

// Sizes in the sky itself, before zooming.
const ROOM_PER_STAR = 6.2;
const GAP = 28;
const FARTHEST_STAR = 5.2;
// Stars can be picked once there are this many pixels between them. Before that, a click flies closer.
const CLOSE = 9;
const NEAREST_ZOOM = 9;
const REACH = 16;
const DRAG = 5;
// On a tall screen the choice of program is above the sky and the zoom buttons sit over the corner.
const ROOM_FOR_TOOLS = 66;
const TWINKLE_EVERY = 45;
const FLIGHT = 900;
const GOLDEN_ANGLE = Math.PI * (3 - Math.sqrt(5));
// Hack Club's own colors: https://hackclub.com/brand
const COLORS = ["#ec3750", "#ff8c37", "#f1c40f", "#33d6a6", "#5bc0de", "#338eda", "#a633d6"];
const FIELD = 1600;

const byId = (id) => document.getElementById(id);
const section = byId("sky");
const holder = byId("sky-holder");
const canvas = byId("sky-canvas");
const card = byId("sky-card");
const choice = byId("sky-program");
const context = canvas.getContext("2d");
const calm = matchMedia("(prefers-reduced-motion: reduce)");
const pointers = new Map();

let programs = [];
let stars = [];
let field = [];
let sprites = [];
let edges;
let width = 0;
let height = 0;
// The middle of the screen in the sky, and how many pixels one step there takes.
const view = { x: 0, y: 0, zoom: 1 };
let flight = null;
let dirty = true;
let drawnAt = 0;
let pointed = null;
let moved = false;
let pinch = 0;

export async function showSky() {
  document.title = "Star map";
  section.hidden = false;
  const status = byId("sky-status");
  let sky;
  try {
    sky = await getJson("/api/sky");
  } catch (error) {
    console.error(error);
    status.textContent = "Couldn't load the projects. Refresh the page to try again.";
    return;
  }

  status.textContent = `${count(sky.stars.length, "project")} approved in the last ${sky.days} days, one star each`;
  measure();
  arrange(sky);
  sprites = COLORS.map(sprite);
  choice.append(
    ...programs
      .map(({ name, stars: own }) => [`${name} (${own.length.toLocaleString("en-US")})`, name])
      .sort(([a], [b]) => a.localeCompare(b, "en", { sensitivity: "base" }))
      .map(([label, name]) => new Option(label, name)),
  );
  if (calm.matches) byId("sky-twinkle").hidden = true;
  canvas.hidden = false;
  byId("sky-tools").hidden = false;

  const back = history.state?.sky;
  const wanted = programs.find(({ name }) => name === new URLSearchParams(location.search).get("program"));
  Object.assign(view, back?.shape === shape() ? back : wanted ? aroundProgram(wanted) : everything());
  choice.value = wanted?.name || "";
  listen();
  // Labels are drawn on the canvas, which doesn't wait for a font by itself.
  document.fonts.load('700 16px "Gabarito"').then(() => (dirty = true));
  requestAnimationFrame(frame);
}

// Wide screens get a wide sky and phones a tall one.
function shape() {
  return width > height ? "wide" : "tall";
}

function arrange(sky) {
  programs = sky.programs.map((name) => ({ name, stars: [] }));
  stars = sky.stars.map(([id, program, title, hours, fresh]) => {
    const heft = Math.min(1, Math.sqrt(hours) / 8);
    return {
      id,
      program: programs[program],
      title,
      hours,
      fresh: Boolean(fresh),
      order: hash(id),
      // Most projects are a few hours, so the long ones have to stand out.
      size: Math.min(FARTHEST_STAR, 0.8 + 2.1 * heft),
      glow: 0.72 + 0.28 * heft,
      spike: hours >= 22,
    };
  });
  for (const star of stars) star.program.stars.push(star);
  programs.sort((a, b) => b.stars.length - a.stars.length);
  for (const program of programs) {
    program.radius = ROOM_PER_STAR * Math.sqrt(program.stars.length) + 6;
    const stretch = 0.92 + (hash(`${program.name} stretch`) % 18) / 100;
    program.reach = program.radius * Math.max(stretch, 1 / stretch);
  }
  place();
  paint();
  for (const program of programs) {
    spread(program);
  }
  edges = {
    left: Math.min(...programs.map(({ x, reach }) => x - reach)),
    right: Math.max(...programs.map(({ x, reach }) => x + reach)),
    top: Math.min(...programs.map(({ y, reach }) => y - reach)) - GAP,
    bottom: Math.max(...programs.map(({ y, reach }) => y + reach)),
  };
  field = makeField();
}

// The largest programs go to the middle, and each of the others takes the first free place around them.
function place() {
  const stretch = shape() === "wide" ? 1.35 : 0.86;
  const placed = [];
  for (const program of programs) {
    const from = (hash(program.name) % 360) * (Math.PI / 180);
    search: for (let distance = 0; ; distance += 10) {
      for (let step = 0; step < 32; step += 1) {
        const angle = from + (step * Math.PI) / 16;
        const x = Math.cos(angle) * distance * stretch;
        const y = (Math.sin(angle) * distance) / stretch;
        if (placed.some((other) => Math.hypot(other.x - x, other.y - y) < other.reach + program.reach + GAP)) continue;
        Object.assign(program, { x, y });
        placed.push(program);
        break search;
      }
    }
  }
}

// Neighbouring programs get different colors, so the sky doesn't turn into matching circles.
function paint() {
  for (const program of programs) {
    let best = 0;
    let farthest = -1;
    for (let color = 0; color < COLORS.length; color += 1) {
      let nearest = Infinity;
      for (const other of programs) {
        if (other.color !== color) continue;
        nearest = Math.min(nearest, Math.hypot(other.x - program.x, other.y - program.y));
      }
      if (nearest > farthest) {
        best = color;
        farthest = nearest;
      }
    }
    program.color = best;
  }
}

// The order comes from the ids, so a project keeps its neighbours. Each program is stretched a little, so it isn't a perfect circle.
function spread(program) {
  const { stars: own, x, y, radius, name } = program;
  const turn = hash(name) % 7;
  const stretch = 0.92 + (hash(`${name} stretch`) % 18) / 100;
  const tilt = ((hash(`${name} tilt`) % 180) * Math.PI) / 180;
  const cos = Math.cos(tilt);
  const sin = Math.sin(tilt);
  own.sort((a, b) => a.order - b.order);
  own.forEach((star, index) => {
    const along = own.length === 1 ? 0 : ((index + 0.5) / own.length) ** 0.52;
    const wobble = 0.94 + ((star.order % 17) / 16) * 0.1;
    const distance = (radius - 5) * along * wobble;
    const angle = turn + index * GOLDEN_ANGLE + ((star.order % 21) - 10) * 0.018;
    const px = Math.cos(angle) * distance * stretch;
    const py = (Math.sin(angle) * distance) / stretch;
    star.x = x + px * cos - py * sin;
    star.y = y + px * sin + py * cos;
  });
}

// Faint stars in the dark between the programs. They aren't projects.
function makeField() {
  const wide = edges.right - edges.left;
  const tall = edges.bottom - edges.top;
  const made = [];
  for (let index = 0; made.length < FIELD && index < FIELD * 4; index += 1) {
    const x = edges.left + (hash(`field x ${index}`) / 2 ** 32) * wide;
    const y = edges.top + (hash(`field y ${index}`) / 2 ** 32) * tall;
    if (programs.some((program) => Math.hypot(program.x - x, program.y - y) < program.reach + 10)) continue;
    made.push({
      x,
      y,
      size: 0.4 + (hash(`field s ${index}`) % 8) / 10,
      alpha: 0.12 + (hash(`field a ${index}`) % 28) / 100,
    });
  }
  return made;
}

function hash(text) {
  let value = 2166136261;
  for (let index = 0; index < text.length; index += 1) value = Math.imul(value ^ text.charCodeAt(index), 16777619);
  return value >>> 0;
}

// A tight core and a short glow read as a star. A wide soft disc reads as a dot.
function sprite(color) {
  const picture = document.createElement("canvas");
  picture.width = picture.height = 48;
  const pen = picture.getContext("2d");
  const glow = pen.createRadialGradient(24, 24, 0, 24, 24, 24);
  glow.addColorStop(0, "#fffef6");
  glow.addColorStop(0.1, "#fff");
  glow.addColorStop(0.22, color);
  glow.addColorStop(0.42, `${color}99`);
  glow.addColorStop(0.68, `${color}33`);
  glow.addColorStop(1, `${color}00`);
  pen.fillStyle = glow;
  pen.fillRect(0, 0, 48, 48);
  return picture;
}

function measure() {
  const sharpness = Math.min(devicePixelRatio || 1, 2);
  width = holder.clientWidth;
  height = holder.clientHeight;
  canvas.width = Math.round(width * sharpness);
  canvas.height = Math.round(height * sharpness);
  context.setTransform(sharpness, 0, 0, sharpness, 0, 0);
  dirty = true;
}

function everything() {
  const free = shape() === "tall" ? height - 2 * ROOM_FOR_TOOLS : height;
  const zoom = Math.min(width / (edges.right - edges.left), free / (edges.bottom - edges.top)) * 0.94;
  return { x: (edges.left + edges.right) / 2, y: (edges.top + edges.bottom) / 2, zoom };
}

function aroundProgram({ x, y, reach }) {
  return { x, y, zoom: Math.min((Math.min(width, height) * 0.46) / reach, NEAREST_ZOOM * 0.6) };
}

function frame(now) {
  if (flight) {
    const part = Math.min(1, (now - flight.start) / FLIGHT);
    const eased = part < 0.5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2;
    view.zoom = flight.from.zoom * (flight.to.zoom / flight.from.zoom) ** eased;
    view.x = flight.from.x + (flight.to.x - flight.from.x) * eased;
    view.y = flight.from.y + (flight.to.y - flight.from.y) * eased;
    if (part === 1) flight = null;
    dirty = true;
  }
  if (dirty || (!calm.matches && now - drawnAt > TWINKLE_EVERY)) {
    dirty = false;
    drawnAt = now;
    draw(now);
  }
  requestAnimationFrame(frame);
}

function flyTo(to) {
  point(null);
  if (calm.matches) {
    Object.assign(view, to);
    dirty = true;
  } else flight = { from: { ...view }, to, start: performance.now() };
}

function onScreen({ x, y }) {
  return { x: (x - view.x) * view.zoom + width / 2, y: (y - view.y) * view.zoom + height / 2 };
}

function inSky(x, y) {
  return { x: (x - width / 2) / view.zoom + view.x, y: (y - height / 2) / view.zoom + view.y };
}

function draw(now) {
  context.fillStyle = "#0b0c12";
  context.fillRect(0, 0, width, height);
  const mist = context.createRadialGradient(width * 0.5, height * 0.42, height * 0.08, width * 0.5, height * 0.5, Math.max(width, height) * 0.72);
  mist.addColorStop(0, "#1a1730");
  mist.addColorStop(0.55, "#10111a");
  mist.addColorStop(1, "#07080d");
  context.fillStyle = mist;
  context.fillRect(0, 0, width, height);

  context.fillStyle = "#e7eef8";
  for (const star of field) {
    const { x, y } = onScreen(star);
    if (x < -2 || y < -2 || x > width + 2 || y > height + 2) continue;
    context.globalAlpha = star.alpha;
    context.fillRect(x, y, star.size, star.size);
  }
  context.globalAlpha = 1;

  for (const star of stars) {
    const { x, y } = onScreen(star);
    const size = Math.max(1.05, star.size * view.zoom ** 0.78);
    const reach = size * 2.7;
    if (x < -reach || y < -reach || x > width + reach || y > height + reach) continue;
    const twinkles = star.fresh && !calm.matches;
    const pulse = twinkles ? 0.62 + 0.38 * Math.sin(now / 420 + (star.order % 628) / 100) : 1;
    context.globalAlpha = star.glow * pulse;
    context.drawImage(sprites[star.program.color], x - reach, y - reach, reach * 2, reach * 2);
    if (star.spike && size > 2.1) drawSpike(x, y, size, star.glow * pulse * 0.7);
  }
  context.globalAlpha = 1;
  drawNames();

  if (pointed?.id) {
    const { x, y } = onScreen(pointed);
    context.strokeStyle = "#fff";
    context.lineWidth = 1.5;
    context.beginPath();
    context.arc(x, y, Math.max(7, pointed.size * view.zoom ** 0.72 * 2.1), 0, Math.PI * 2);
    context.stroke();
  }
}

function drawSpike(x, y, size, alpha) {
  const arm = size * 2.4;
  context.strokeStyle = `rgba(255, 252, 245, ${alpha})`;
  context.lineWidth = Math.max(0.6, size * 0.12);
  context.beginPath();
  context.moveTo(x - arm, y);
  context.lineTo(x + arm, y);
  context.moveTo(x, y - arm);
  context.lineTo(x, y + arm);
  context.stroke();
}

// The largest programs are named first, and a name that would cover another one waits for a closer look.
function drawNames() {
  const taken = [];
  context.textAlign = "center";
  context.textBaseline = "alphabetic";
  context.lineJoin = "round";
  for (const program of programs) {
    const radius = program.reach * view.zoom;
    if (radius < 18) continue;
    const size = Math.min(24, Math.max(13, radius * 0.16));
    const { x, y: middle } = onScreen(program);
    const y = middle - radius - 7;
    context.font = `700 ${size}px "Gabarito", sans-serif`;
    const half = context.measureText(program.name).width / 2 + 4;
    const box = { left: x - half, right: x + half, top: y - size, bottom: y + 4 };
    // A name cut off by the edge, or hidden under the controls, is harder to read than no name.
    if (box.left < 8 || box.right > width - 8 || box.top < 8 || box.bottom > height - 8) continue;
    if (underTools(box)) continue;
    const covers = (other) =>
      box.left < other.right && box.right > other.left && box.top < other.bottom && box.bottom > other.top;
    if (taken.some(covers)) continue;
    taken.push(box);
    context.strokeStyle = "#07080d";
    context.lineWidth = 4;
    context.strokeText(program.name, x, y);
    context.fillStyle = pointed === program ? "#fff" : "#f4f0e6";
    context.fillText(program.name, x, y);
  }
}

function underTools(box) {
  const canvasBox = canvas.getBoundingClientRect();
  return [choice, byId("sky-zoom")].some((tool) => {
    const rect = tool.getBoundingClientRect();
    return (
      box.left < rect.right - canvasBox.left &&
      box.right > rect.left - canvasBox.left &&
      box.top < rect.bottom - canvasBox.top &&
      box.bottom > rect.top - canvasBox.top
    );
  });
}

function isClose() {
  return ROOM_PER_STAR * Math.sqrt(Math.PI) * view.zoom >= CLOSE;
}

// The star under a point, or the whole program while the stars are too small to choose from.
function find(x, y) {
  const at = inSky(x, y);
  if (!isClose()) {
    const room = GAP / 2;
    return programs.find((program) => Math.hypot(program.x - at.x, program.y - at.y) < program.reach + room) || null;
  }
  let nearest = null;
  let shortest = REACH / view.zoom;
  for (const star of stars) {
    const distance = Math.hypot(star.x - at.x, star.y - at.y);
    if (distance >= shortest) continue;
    nearest = star;
    shortest = distance;
  }
  return nearest;
}

function point(found, byTouch = false) {
  if (found !== pointed) dirty = true;
  pointed = found;
  card.hidden = !found;
  canvas.style.cursor = found ? "pointer" : "";
  if (!found) return;

  const isStar = Boolean(found.id);
  byId("sky-card-title").textContent = isStar ? found.title : found.name;
  byId("sky-card-about").textContent = isStar
    ? [found.program.name, found.hours && count(found.hours, "hour")].filter(Boolean).join(", ")
    : count(found.stars.length, "project");
  const link = byId("sky-card-open");
  link.hidden = !isStar || !byTouch;
  if (isStar) link.href = addressOf(found);
  card.classList.toggle("sky-card-touch", byTouch);

  const at = onScreen(isStar ? found : { x: found.x, y: found.y - found.reach });
  const { offsetWidth: wide, offsetHeight: tall } = card;
  const below = at.y + 18 + tall < height;
  card.style.left = `${Math.max(8, Math.min(at.x - wide / 2, width - wide - 8))}px`;
  card.style.top = `${Math.max(8, below ? at.y + 18 : at.y - 18 - tall)}px`;
}

function addressOf({ id }) {
  return `/projects/${id}`;
}

// Going back from a project returns to the same place in the sky.
function remember() {
  history.replaceState({ sky: { ...view, shape: shape() } }, "");
}

function pick(x, y, byTouch) {
  const found = find(x, y);
  if (!found) return point(null);
  if (found.id) {
    // A finger can't point first, so its tap shows the project and the link opens it.
    if (byTouch) return point(found, true);
    remember();
    location.assign(addressOf(found));
    return;
  }
  const near = aroundProgram(found);
  // On a phone a large program fills the screen before its stars are far enough apart.
  if (view.zoom < near.zoom * 0.95) flyTo(near);
  else flyTo({ ...inSky(x, y), zoom: (CLOSE * 1.4) / (ROOM_PER_STAR * Math.sqrt(Math.PI)) });
}

function zoomBy(times, x = width / 2, y = height / 2) {
  flight = null;
  const before = inSky(x, y);
  view.zoom = Math.min(NEAREST_ZOOM, Math.max(everything().zoom * 0.7, view.zoom * times));
  const after = inSky(x, y);
  moveBy(before.x - after.x, before.y - after.y);
}

function moveBy(x, y) {
  view.x = Math.min(edges.right, Math.max(edges.left, view.x + x));
  view.y = Math.min(edges.bottom, Math.max(edges.top, view.y + y));
  point(null);
  dirty = true;
}

function listen() {
  canvas.addEventListener("pointerdown", (event) => {
    canvas.setPointerCapture(event.pointerId);
    if (!pointers.size) moved = false;
    pointers.set(event.pointerId, { x: event.offsetX, y: event.offsetY, startX: event.offsetX, startY: event.offsetY });
    pinch = spreadOfFingers();
    flight = null;
  });
  canvas.addEventListener("pointermove", (event) => {
    const held = pointers.get(event.pointerId);
    if (!held) {
      if (event.pointerType !== "touch" && !flight) point(find(event.offsetX, event.offsetY));
      return;
    }
    const x = event.offsetX - held.x;
    const y = event.offsetY - held.y;
    if (!moved && Math.hypot(event.offsetX - held.startX, event.offsetY - held.startY) < DRAG) return;
    moved = true;
    held.x = event.offsetX;
    held.y = event.offsetY;
    // Every finger brings its own part of the movement.
    moveBy(-x / view.zoom / pointers.size, -y / view.zoom / pointers.size);
    if (pointers.size !== 2) return;
    const [a, b] = pointers.values();
    const apart = spreadOfFingers();
    if (pinch) zoomBy(apart / pinch, (a.x + b.x) / 2, (a.y + b.y) / 2);
    pinch = apart;
  });
  canvas.addEventListener("pointerup", (event) => {
    if (pointers.size === 1 && !moved && event.button === 0) {
      pick(event.offsetX, event.offsetY, event.pointerType === "touch");
    }
    letGo(event);
  });
  canvas.addEventListener("pointercancel", letGo);
  canvas.addEventListener("pointerleave", (event) => {
    if (event.pointerType !== "touch" && !pointers.size) point(null);
  });
  canvas.addEventListener(
    "wheel",
    (event) => {
      event.preventDefault();
      const lines = event.deltaMode === 1 ? 33 : 1;
      zoomBy(Math.exp(-Math.max(-300, Math.min(300, event.deltaY * lines)) / 420), event.offsetX, event.offsetY);
    },
    { passive: false },
  );
  canvas.addEventListener("keydown", moveWithKeys);
  byId("sky-card-open").addEventListener("click", remember);
  byId("sky-closer").addEventListener("click", () => zoomBy(1.6));
  byId("sky-farther").addEventListener("click", () => zoomBy(1 / 1.6));
  byId("sky-all").addEventListener("click", () => {
    choice.value = "";
    choose();
  });
  choice.addEventListener("change", choose);
  new ResizeObserver(() => {
    if (holder.clientWidth === width && holder.clientHeight === height) return;
    measure();
    point(null);
  }).observe(holder);
}

function choose() {
  const program = programs.find(({ name }) => name === choice.value);
  history.replaceState(null, "", program ? `/sky?${new URLSearchParams({ program: program.name })}` : "/sky");
  flyTo(program ? aroundProgram(program) : everything());
}

function letGo(event) {
  pointers.delete(event.pointerId);
  pinch = spreadOfFingers();
}

function spreadOfFingers() {
  if (pointers.size !== 2) return 0;
  const [a, b] = pointers.values();
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function moveWithKeys(event) {
  if (event.ctrlKey || event.metaKey || event.altKey) return;
  const step = 80 / view.zoom;
  const action = {
    ArrowLeft: () => moveBy(-step, 0),
    ArrowRight: () => moveBy(step, 0),
    ArrowUp: () => moveBy(0, -step),
    ArrowDown: () => moveBy(0, step),
    "+": () => zoomBy(1.4),
    "=": () => zoomBy(1.4),
    "-": () => zoomBy(1 / 1.4),
  }[event.key];
  if (!action) return;
  event.preventDefault();
  flight = null;
  action();
}
