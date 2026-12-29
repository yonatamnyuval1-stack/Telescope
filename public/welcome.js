import { getJson, pair } from "/helpers.js";

// The live numbers of the dashboard, shown before login too. One that can't be loaded is left out.
export function showWelcome() {
  const numbers = document.getElementById("welcome-numbers");
  const home = getJson("/api/home");
  const shown = [
    ["people hacking now", getJson("/api/hackatime").then(({ hacking }) => hacking)],
    ["programs running", home.then(({ running }) => running)],
    ["projects approved in the last 7 days", home.then(({ week }) => week?.projects)],
  ];
  for (const [label, number] of shown) {
    const group = pair(label, "…");
    numbers.append(group);
    number
      .then((amount) => {
        if (typeof amount !== "number") return group.remove();
        group.querySelector("dd").textContent = amount.toLocaleString("en-US");
      })
      .catch((error) => {
        console.error(error);
        group.remove();
      });
  }
}
