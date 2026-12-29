const menu = document.getElementById("menu");
const button = document.getElementById("menu-open");

// On a phone the menu covers the page, and opens from its button in the top bar.
export function startMenu() {
  menu.append(whoIsHere());
  button.hidden = false;
  button.addEventListener("click", () => toggle(!menu.hasAttribute("data-open")));
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || !menu.hasAttribute("data-open")) return;
    toggle(false);
    button.focus();
  });
  document.getElementById("search").addEventListener("focusin", () => toggle(false));
  // The browser can bring this page back as it was left.
  addEventListener("pagehide", () => toggle(false));
  matchMedia("(max-width: 1000px)").addEventListener("change", () => toggle(false));
}

function toggle(open) {
  menu.toggleAttribute("data-open", open);
  button.setAttribute("aria-expanded", open);
  for (const section of document.querySelectorAll(".content")) section.inert = open;
}

// The top bar of a phone has no room for the names, so they are in the menu.
function whoIsHere() {
  const names = document.querySelector(".identity").cloneNode(true);
  names.className = "menu-identity";
  for (const line of names.children) line.removeAttribute("id");
  return names;
}
