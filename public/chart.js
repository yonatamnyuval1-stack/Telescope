const SVG = "http://www.w3.org/2000/svg";
const WIDTH = 600;
const HEIGHT = 200;
// A line needs a few points before it says anything.
const ENOUGH_POINTS = 3;

// Draws one value over time. `step` is the usual time between points, and a longer pause leaves a gap.
export function drawChart(chart, points, step, valueOf, format) {
  const reading = chart.querySelector(".chart-reading");
  const plot = chart.querySelector(".chart-plot");
  const [from, to] = chart.querySelectorAll(".chart-times span");
  if (points.length < ENOUGH_POINTS) {
    const since = points.length ? ` since ${moment(points[0].at)}` : "";
    reading.textContent = `Collecting numbers${since}. The graph appears after about half an hour.`;
    plot.replaceChildren();
    return;
  }

  const start = points[0].at;
  const length = points.at(-1).at - start;
  const top = Math.max(...points.map(valueOf), 1) * 1.1;
  const x = (point) => ((point.at - start) / length) * WIDTH;
  const y = (point) => HEIGHT - (valueOf(point) / top) * HEIGHT;

  const svg = shape("svg", { viewBox: `0 0 ${WIDTH} ${HEIGHT}`, preserveAspectRatio: "none", "aria-hidden": "true" });
  for (const stretch of stretches(points, step)) {
    const line = stretch.map((point) => `${x(point).toFixed(1)},${y(point).toFixed(1)}`).join(" L");
    svg.append(
      shape("path", { class: "chart-area", d: `M${x(stretch[0])},${HEIGHT} L${line} L${x(stretch.at(-1))},${HEIGHT} Z` }),
      shape("path", { class: "chart-line", d: `M${line}` }),
    );
  }
  const marker = shape("line", { class: "chart-marker", y1: 0, y2: HEIGHT, visibility: "hidden" });
  svg.append(marker);
  plot.replaceChildren(svg);
  from.textContent = moment(start);
  to.textContent = moment(points.at(-1).at);

  const showLatest = () => {
    marker.setAttribute("visibility", "hidden");
    reading.textContent = format(valueOf(points.at(-1)));
  };
  plot.onpointermove = (event) => {
    const box = plot.getBoundingClientRect();
    const at = start + ((event.clientX - box.left) / box.width) * length;
    const nearest = points.reduce((best, point) => (Math.abs(point.at - at) < Math.abs(best.at - at) ? point : best));
    marker.setAttribute("x1", x(nearest));
    marker.setAttribute("x2", x(nearest));
    marker.setAttribute("visibility", "visible");
    reading.textContent = `${format(valueOf(nearest))}, ${moment(nearest.at)}`;
  };
  plot.onpointerleave = showLatest;
  showLatest();
}

function stretches(points, step) {
  const all = [[points[0]]];
  for (let index = 1; index < points.length; index += 1) {
    if (points[index].at - points[index - 1].at > step * 2.5) all.push([]);
    all.at(-1).push(points[index]);
  }
  return all;
}

function shape(name, attributes) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

function moment(time) {
  return new Date(time).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}
