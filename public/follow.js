const LABELS = { follow: "Following", mute: "Muted" };
const GAP = 8;

const menu = document.getElementById("follow");
const form = menu.querySelector("form");
const status = menu.querySelector("[role=status]");
const buttonTemplate = document.getElementById("program-settings");
// What is chosen on the page, and what the server has already saved.
let follows = {};
let kept = {};
let saving = Promise.resolve();
// The program whose menu is open, with its button and its label on the square.
let current = null;

export function startFollows(saved) {
  follows = { ...saved };
  kept = { ...saved };
  form.addEventListener("change", save);
  form.addEventListener("submit", (event) => event.preventDefault());
}

// The button on a program's square, and the label that shows what was chosen.
export function followButton(program) {
  const button = buttonTemplate.content.firstElementChild.cloneNode(true);
  const label = document.createElement("span");
  label.className = "program-follow";
  const choice = { program, button, label };
  showChoice(choice);

  button.popoverTargetElement = menu;
  button.addEventListener("click", (event) => {
    const isOpen = menu.matches(":popover-open");
    if (isOpen && current?.button === button) return;
    // The menu is shared, so opening it on another square only moves it there.
    event.preventDefault();
    if (isOpen) menu.hidePopover();
    current = choice;
    form.querySelector("legend").textContent = program.name;
    form.elements.notify.value = follows[program.id] || "normal";
    status.textContent = "";
    menu.showPopover({ source: button });
    place(button);
    form.querySelector(":checked").focus({ preventScroll: true });
  });
  return [button, label];
}

// It belongs to the page and not to the screen, so it scrolls together with its square.
function place(button) {
  const at = button.getBoundingClientRect();
  const { width, height } = menu.getBoundingClientRect();
  const fitsBelow = at.bottom + GAP + height <= innerHeight || at.top - GAP - height < 0;
  const top = fitsBelow ? at.bottom + GAP : at.top - GAP - height;
  const left = Math.min(at.left, document.documentElement.clientWidth - width - GAP);
  menu.style.top = `${top + scrollY}px`;
  menu.style.left = `${left + scrollX}px`;
}

function showChoice({ program, button, label }) {
  const text = LABELS[follows[program.id]] || "";
  label.textContent = text;
  label.hidden = !text;
  button.setAttribute("aria-label", [`${program.name} notifications`, text.toLowerCase()].filter(Boolean).join(", "));
}

// The square changes right away. The changes are sent one at a time, in the order they were made.
function save() {
  const choice = current;
  const notify = form.elements.notify.value;
  follows[choice.program.id] = notify;
  showChoice(choice);
  status.textContent = "";
  saving = saving.then(() => send(choice, notify));
}

async function send(choice, notify) {
  const { id } = choice.program;
  // A newer choice for the same program has its own turn, and its own message.
  const isLatest = () => follows[id] === notify;
  try {
    const response = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ program: { id, notify } }),
    });
    if (!response.ok) throw new Error(`Settings answered ${response.status}`);
    kept[id] = notify;
    if (current === choice && isLatest()) status.textContent = "Saved";
    document.dispatchEvent(new Event("followchange"));
  } catch (error) {
    console.error(error);
    if (!isLatest()) return;
    follows[id] = kept[id] || "normal";
    showChoice(choice);
    if (current !== choice) return;
    form.elements.notify.value = follows[id];
    status.textContent = "Couldn't save. Try again.";
  }
}
