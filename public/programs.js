import { followButton, startFollows } from "/follow.js";
import { drawProgram } from "/program-art.js";

const section = document.getElementById("programs");
const list = section.querySelector(".program-list");
const errorMessage = document.getElementById("programs-error");

export async function showPrograms(follows) {
  section.hidden = false;
  startFollows(follows);
  try {
    const response = await fetch("/api/programs");
    if (!response.ok) throw new Error(`Programs answered ${response.status}`);
    const { programs } = await response.json();
    list.replaceChildren(...programs.map(programCard));
    // Going back from a program returns to the same place in the list.
    if (history.state?.listScroll) scrollTo(0, history.state.listScroll);
    list.addEventListener("click", () => history.replaceState({ listScroll: scrollY }, ""));
  } catch (error) {
    console.error(error);
    errorMessage.hidden = false;
  }
}

function programCard(program) {
  const item = document.createElement("li");
  item.className = "program-item";
  const card = document.createElement("a");
  card.className = "program";
  card.href = `/programs/${program.slug}`;
  drawProgram(card, program);
  item.append(card, ...followButton(program));
  return item;
}
