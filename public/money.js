import { startFilters, isFiltered } from "/filters.js";
import { ago, count, dollars, drawRanking, getJson, outsideLink, pair, picture, textLink } from "/helpers.js";

const ASK_AGAIN = 5000;

const byId = (id) => document.getElementById(id);
const form = byId("money-filters");
const more = byId("money-more");
const rows = byId("money-rows");
const summary = byId("money-summary");

let latest = 0;

export async function showMoney() {
  document.title = "Money";
  byId("money").hidden = false;
  const status = byId("money-status");
  let money;
  try {
    money = await getJson("/api/money");
  } catch (error) {
    console.error(error);
    status.textContent = "Couldn't load the money page. Refresh the page to try again.";
    return;
  }
  if (money.collecting) {
    status.textContent = "Collecting every organization from HCB. The first time takes a minute or two…";
    setTimeout(showMoney, ASK_AGAIN);
    return;
  }

  status.textContent = "Public accounts on HCB, where Hack Club and its teams keep their money";
  byId("money-numbers").replaceChildren(
    pair("organizations", money.organizations.toLocaleString("en-US")),
    pair("opened in the last 30 days", money.opened.toLocaleString("en-US")),
    pair("held in all of them right now", shortDollars(money.held)),
  );
  showPrograms(money.programs);
  showMovements();
  showKinds(money.kinds);
  form.elements.kind.append(...money.kinds.map(({ label, kind }) => new Option(label, kind)));
  byId("money-content").hidden = false;
  more.addEventListener("click", () => load(rows.children.length));
  startFilters(form, byId("money-clear"), () => load(0));
}

function showPrograms(programs) {
  const by = byId("money-by");
  const all = byId("money-programs-more");
  let everything = false;
  byId("money-programs").hidden = !programs.length;
  const draw = () => {
    const field = new FormData(by).get("by");
    const ranked = programs.filter((program) => program[field] > 0).sort((a, b) => b[field] - a[field]);
    drawRanking(byId("money-programs-rows"), all, ranked, everything, (program) => ({
      content: textLink(program.name, `/programs/${program.slug}`),
      share: program[field] / ranked[0][field],
      value: dollars(program[field]),
    }));
  };
  by.addEventListener("change", draw);
  all.addEventListener("click", () => {
    everything = true;
    draw();
  });
  draw();
}

// These come straight from HCB, which is slow, so the page doesn't wait for them.
async function showMovements() {
  const panels = [byId("money-income"), byId("money-purchases")];
  const say = (text) => panels.forEach((panel) => (panel.querySelector(".panel-note").textContent = text));
  say("Loading from HCB…");
  try {
    const { income, purchases } = await getJson("/api/money/movements");
    drawMovements(panels[0], income);
    drawMovements(panels[1], purchases);
  } catch (error) {
    console.error(error);
    say("Couldn't reach HCB. Refresh the page to try again.");
  }
}

function drawMovements(panel, movements) {
  panel.querySelector(".panel-note").textContent = movements.length ? "" : "Nothing in the last few hours.";
  panel.querySelector("ul").replaceChildren(
    ...movements.map(({ what, name, address, amount, at }) => {
      const item = document.createElement("li");
      const link = outsideLink(name, address);
      link.dir = "auto";
      item.append(link, part("movement-amount", dollars(amount)), part("movement-detail", `${what}, ${ago(at)}`));
      return item;
    }),
  );
}

function showKinds(kinds) {
  const most = Math.max(...kinds.map(({ held }) => held), 1);
  byId("money-kinds").replaceChildren(
    ...kinds.map(({ kind, label, organizations, held }) => {
      const item = document.createElement("li");
      const button = document.createElement("button");
      button.type = "button";
      button.className = "text-button";
      button.textContent = label;
      button.addEventListener("click", () => {
        form.elements.kind.value = kind;
        form.dispatchEvent(new Event("input"));
        byId("money-list").scrollIntoView();
      });
      const bar = part("hour-bar", "");
      bar.style.width = `${(held / most) * 100}%`;
      item.append(button, part("", `${shortDollars(held)} in ${count(organizations, "account")}`), bar);
      return item;
    }),
  );
}

async function load(start) {
  const turn = (latest += 1);
  const query = new URLSearchParams(new FormData(form));
  query.set("start", start);
  more.disabled = true;
  try {
    const { total, organizations } = await getJson(`/api/money/organizations?${query}`);
    // A newer search was sent in the meantime.
    if (turn !== latest) return;
    const added = organizations.map(organizationRow);
    if (start) rows.append(...added);
    else rows.replaceChildren(...added);
    summary.textContent = `${count(total, "organization")}${isFiltered(form) ? " found" : ""}`;
    byId("money-table").hidden = !total;
    more.hidden = rows.children.length >= total;
    if (start) added[0]?.querySelector("a").focus({ preventScroll: true });
  } catch (error) {
    if (turn !== latest) return;
    console.error(error);
    summary.textContent = "Couldn't load the organizations. Try again in a moment.";
  }
  more.disabled = false;
}

function organizationRow({ name, address, kind, logo, received, left }) {
  const row = document.createElement("tr");
  const who = document.createElement("th");
  who.scope = "row";
  const label = document.createElement("div");
  const text = document.createElement("div");
  const link = outsideLink(name, address);
  link.dir = "auto";
  text.append(link, part("account-kind", kind));
  const frame = picture(logo, "account-logo");
  frame.dataset.letter = [...name][0].toUpperCase();
  label.append(frame, text);
  who.append(label);
  row.append(who, amountCell("Received", received), amountCell("Balance", left));
  return row;
}

function amountCell(label, amount) {
  const cell = document.createElement("td");
  cell.dataset.label = label;
  cell.textContent = dollars(amount);
  return cell;
}

function part(className, text) {
  const element = document.createElement("span");
  if (className) element.className = className;
  element.textContent = text;
  return element;
}

function shortDollars(amount) {
  return amount.toLocaleString("en-US", {
    style: "currency",
    currency: "USD",
    notation: "compact",
    maximumFractionDigits: 1,
  });
}
