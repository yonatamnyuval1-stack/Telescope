const AT_ONCE = 30;

// Fills the filters from the address and keeps them there, so Back, refresh and shared links all work.
export function startFilters(form, clear, draw) {
  const query = new URLSearchParams(location.search);
  for (const field of form.elements) field.value = query.get(field.name) || "";
  const update = () => {
    clear.hidden = !isFiltered(form);
    draw();
  };
  const change = () => {
    const chosen = new URLSearchParams();
    for (const [name, value] of new FormData(form)) {
      if (value.trim()) chosen.set(name, value.trim());
    }
    history.replaceState(null, "", chosen.size ? `${location.pathname}?${chosen}` : location.pathname);
    update();
  };

  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("input", change);
  clear.addEventListener("click", () => {
    for (const field of form.elements) field.value = "";
    change();
  });
  update();
  if (history.state?.listScroll) scrollTo(0, history.state.listScroll);
}

export function isFiltered(form) {
  return [...form.elements].some((field) => field.name !== "sort" && field.value.trim());
}

export function addChoices(select, choices) {
  select.append(...choices.map(([label, value = label]) => new Option(label, value)));
}

// A long list that opens a few rows at a time. Going back to it returns to the same place.
export function growingList(list, more, makeItem) {
  let items = [];
  const show = (shown) => {
    list.append(...items.slice(list.children.length, shown).map(makeItem));
    const left = items.length - list.children.length;
    more.hidden = left <= 0;
    more.textContent = `Show ${Math.min(left, AT_ONCE)} more`;
  };
  more.addEventListener("click", () => {
    const first = list.children.length;
    show(first + AT_ONCE);
    list.children[first].querySelector("a")?.focus({ preventScroll: true });
  });
  list.addEventListener("click", () => {
    history.replaceState({ listScroll: scrollY, shown: list.children.length }, "");
  });
  return (found) => {
    items = found;
    list.replaceChildren();
    show(history.state?.shown || AT_ONCE);
  };
}
