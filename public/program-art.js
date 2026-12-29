// A logo normally spells the program's name. These two need the name written out.
const LOGO_WITHOUT_NAME = new Set(["recznby8D4DZZd4hm"]); // Hacklet: symbol only
const UNREADABLE_LOGO = new Set(["recz7h9xjtp8J5SNF"]); // Fellows: black lettering over a dark photo

// Fills an element with a program's own colours, background and logo.
export function drawProgram(element, program) {
  if (!program.color.includes("url(")) element.style.background = program.color;
  element.style.color = program.textColor;
  element.classList.toggle("program-text-shadow", program.textShadow);

  if (program.hasBackground) {
    element.append(programImage(program, "background", ""));
  }

  if (UNREADABLE_LOGO.has(program.id)) {
    element.append(programName(program));
    return;
  }

  const logo = programImage(program, "logo", program.name);
  element.append(logo);
  if (LOGO_WITHOUT_NAME.has(program.id)) {
    element.classList.add("program-named-logo");
    logo.alt = "";
    logo.addEventListener("error", () => logo.remove());
    element.append(programName(program));
  } else {
    logo.addEventListener("error", () => logo.replaceWith(programName(program)));
  }
}

function programImage(program, kind, alt) {
  const image = document.createElement("img");
  image.className = `program-${kind}`;
  image.loading = "lazy";
  image.alt = alt;
  image.src = `/api/programs/${program.id}/${kind}`;
  return image;
}

function programName(program) {
  const name = document.createElement("span");
  name.className = "program-name";
  name.textContent = program.name;
  return name;
}
