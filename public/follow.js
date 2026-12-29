const LABELS = { follow: "Following", mute: "Muted" };
const GAP = 8;

const menu = document.getElementById("follow");
const form = menu.querySelector("form");
const status = menu.querySelector("[role=status]");
const buttonTemplate = document.getElementById("program-settings");
let follows = {};
// The program whose menu is open, with its button and its label on the square.
let current = null;

export function startFollows(saved) {
  follows = { ...saved };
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

async function save() {
  const choice = current;
  const { id } = choice.program;
  const notify = form.elements.notify.value;
  try {
    const response = await fetch("/api/settings", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ program: { id, notify } }),
    });
    if (!response.ok) throw new Error(`Settings answered ${response.status}`);
    follows[id] = notify;
    showChoice(choice);
    if (current === choice) status.textContent = "Saved";
    document.dispatchEvent(new Event("followchange"));
  } catch (error) {
    console.error(error);
    if (current !== choice) return;
    form.elements.notify.value = follows[id] || "normal";
    status.textContent = "Couldn't save. Try again.";
  }
}
