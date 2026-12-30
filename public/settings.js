import { closable } from "/window.js";

const PART_NAMES = {
  numbers: "Numbers",
  ending: "Ending soon",
  starting: "Starting soon",
  week: "Last 7 days",
  projects: "New projects",
  hackathons: "Hackathons",
};

const byId = (id) => document.getElementById(id);
const dialog = byId("settings");
const list = byId("settings-parts");
const nameForm = byId("settings-name");
const template = byId("settings-part");
let saving = Promise.resolve();
let session;

export function startSettings(signedIn, onName) {
  session = signedIn;
  // Before login there is nothing personal to set, only the sources.
  byId("settings-personal").hidden = !session.authenticated;
  byId("settings-logout").hidden = !session.authenticated;
  byId("settings-about").open = !session.authenticated;
  list.replaceChildren(...session.home.map(partRow));
  updateArrows();

  byId("settings-open").addEventListener("click", () => {
    byId("settings-status").textContent = "";
    nameForm.elements.dashboardName.value = session.dashboardName;
    dialog.showModal();
  });
  closable(dialog);
  startDeleting();

  nameForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    const saved = await save({ dashboardName: nameForm.elements.dashboardName.value });
    if (!saved) return;
    nameForm.elements.dashboardName.value = saved.dashboardName;
    onName(saved.dashboardName);
  });
}

function startDeleting() {
  const start = byId("delete-start");
  const confirm = byId("delete-confirm");
  const status = byId("delete-status");
  const ask = (asking) => {
    start.hidden = asking;
    confirm.hidden = !asking;
    status.textContent = "";
  };
  start.addEventListener("click", () => {
    ask(true);
    byId("delete-no").focus();
  });
  byId("delete-no").addEventListener("click", () => {
    ask(false);
    start.focus();
  });
  dialog.addEventListener("close", () => ask(false));
  byId("delete-yes").addEventListener("click", async (event) => {
    event.target.disabled = true;
    try {
      // A change that is still being saved goes first.
      await saving;
      const response = await fetch("/api/account/delete", { method: "POST" });
      if (!response.ok) throw new Error(`Deleting answered ${response.status}`);
      location.assign("/");
    } catch (error) {
      console.error(error);
      status.textContent = "Couldn't delete your data. Try again.";
      event.target.disabled = false;
    }
  });
}

function partRow({ id, shown }) {
  const row = template.content.firstElementChild.cloneNode(true);
  row.dataset.part = id;
  row.querySelector("span").textContent = PART_NAMES[id];
  const box = row.querySelector("input");
  box.checked = shown;
  box.addEventListener("change", changeParts);
  for (const button of row.querySelectorAll("button")) {
    button.setAttribute("aria-label", `Move ${PART_NAMES[id]} ${button.dataset.move}`);
    button.addEventListener("click", () => move(row, button));
  }
  return row;
}

function move(row, button) {
  if (button.dataset.move === "up") row.previousElementSibling.before(row);
  else row.nextElementSibling.after(row);
  updateArrows();
  // A moved row loses the focus, and at either end one of its arrows is off.
  (button.disabled ? row.querySelector("button:enabled") : button).focus();
  changeParts();
}

function updateArrows() {
  for (const row of list.children) {
    row.querySelector('[data-move="up"]').disabled = !row.previousElementSibling;
    row.querySelector('[data-move="down"]').disabled = !row.nextElementSibling;
  }
}

async function changeParts() {
  const home = [...list.children].map((row) => ({
    id: row.dataset.part,
    shown: row.querySelector("input").checked,
  }));
  session.home = home;
  save({ home });
  if (location.pathname !== "/") return;
  const { arrangeHome } = await import("/home.js");
  arrangeHome(home);
}

// One at a time, so quick changes are saved in the order they were made.
function save(settings) {
  saving = saving.then(async () => {
    try {
      const response = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(settings),
      });
      if (!response.ok) throw new Error(`Settings answered ${response.status}`);
      byId("settings-status").textContent = "Saved";
      return await response.json();
    } catch (error) {
      console.error(error);
      byId("settings-status").textContent = "Couldn't save. Try again.";
      return null;
    }
  });
  return saving;
}
