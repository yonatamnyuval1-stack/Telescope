import { count, formatDate, outsideLink, textLink } from "/helpers.js";

const template = document.getElementById("project-card");

export function projectCard(project) {
  const card = template.content.firstElementChild.cloneNode(true);
  showImage(card.querySelector("img"), project);

  const open = card.querySelector(".project-open");
  open.textContent = projectName(project);
  open.href = `/projects/${project.id}`;
  card.querySelector(".project-source").append(...sourceOf(project));
  card.querySelector(".project-approved").textContent = [
    project.hours && count(project.hours, "hour"),
    `approved ${formatDate(project.approvedAt)}`,
  ]
    .filter(Boolean)
    .join(", ");
  card.querySelector(".project-description").textContent = project.description;

  const links = card.querySelector(".project-links");
  if (hasDemo(project)) links.append(outsideLink("Demo", project.demo, "program-link"));
  if (project.code) links.append(outsideLink("Code", project.code, "program-link"));
  return card;
}

export function projectName(project) {
  return project.title || `${project.program} project`;
}

export function hasDemo(project) {
  return Boolean(project.demo) && project.demo !== project.code;
}

// "Maker in Program", with the program linked when it has a page here.
export function sourceOf(project) {
  const program = project.programSlug
    ? textLink(project.program, `/programs/${project.programSlug}`)
    : project.program;
  return project.authors.length ? [`${project.authors.join(", ")} in `, program] : [program];
}

export function showImage(image, project) {
  if (!project.hasImage) return image.remove();
  image.addEventListener("error", () => image.remove());
  image.src = `/api/projects/${project.id}/image`;
}
