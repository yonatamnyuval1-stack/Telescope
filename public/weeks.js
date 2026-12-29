import { count, shortDate } from "/helpers.js";

// A bar for each week. Pointing at one describes it in the line above.
export function drawWeeks(list, reading, weeks) {
  const most = Math.max(...weeks.map((week) => week.projects));
  const describe = (week) => {
    const top = week.programs.map(({ name, projects }) => `${name} (${projects.toLocaleString("en-US")})`).join(", ");
    const from = top ? ` Most from ${top}.` : "";
    reading.textContent = `${shortDate(week.from)} to ${shortDate(week.to)}: ${count(week.projects, "project")}.${from}`;
  };
  const busiest = weeks.find((week) => week.projects === most);

  list.replaceChildren(
    ...weeks.map((week) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      const total = document.createElement("span");
      const bar = document.createElement("span");
      const date = document.createElement("span");
      button.type = "button";
      total.className = "week-total";
      total.textContent = week.projects.toLocaleString("en-US");
      bar.className = "week-bar";
      bar.style.height = `${(week.projects / most) * 100}%`;
      date.className = "week-date";
      date.textContent = shortDate(week.from);
      const column = document.createElement("span");
      column.className = "week-column";
      column.append(total, bar);
      button.append(column, date);
      for (const event of ["pointerenter", "focus", "click"]) button.addEventListener(event, () => describe(week));
      item.append(button);
      return item;
    }),
  );
  list.addEventListener("pointerleave", () => describe(busiest));
  describe(busiest);
}
