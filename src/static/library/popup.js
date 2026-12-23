// The parts library window: the category tree, search, filters and part cards.
import { watchThumbnail } from "../thumbnails.js";
import { current } from "../projectSettings.js";
import { partIcon } from "../partCards.js";
import {
  categories,
  filters,
  itemsFor,
  search,
  sizeName,
  summary,
  valuesOf,
  versionWith,
} from "./catalog.js";
import { cardTools, mine, myItems, openMine, setupMine } from "./mine.js";

const $ = (id) => document.getElementById(id);
const dialog = $("partLibrary");
const open = new Set();
// `list` is what the popup shows: the user's own parts and the ready-made ones.
let choose,
  own = [],
  readyMade,
  finish,
  added = 0,
  list,
  boxes = [],
  sections = [],
  place = {};
// The ticked values of each filter.
const chosen = Object.fromEntries(filters.map(({ id }) => [id, new Set()]));

function element(tag, className, text = "") {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

// Cards are made once per list. Searching only hides and shows them.
const cards = new Map();
const toggles = {
  stackable: "Stackable",
  labeled: "Label",
  scoop: "Scooped front",
  cutouts: "Finger cutout",
};
// Build the card of one part. Its choices and picture follow what is picked on
// it.
function makeCard(item) {
  const li = document.createElement("li");
  const button = element("button", "add");
  const img = new Image();
  const name = element("span", "", item.name);
  const info = element("small", "");
  const badge = element("strong", "added");
  const card = { li, img, name, info, badge, part: null, picks: [], added: 0 };
  img.alt = "";
  name.append(info);
  button.type = "button";
  button.append(img, name, badge);
  button.onclick = () => add(card);
  li.append(button);
  const { cells = [], units = [], ...others } = item.options ?? {};
  const change = (id, value) =>
    showPart(card, versionWith(item, card.part, id, value));
  const row = (label) => {
    const div = element("div", "picks");
    div.setAttribute("role", "group");
    div.setAttribute("aria-label", label + " of " + item.name);
    li.append(div);
    return div;
  };
  const pick = (label, id, values, text) => {
    if (!values.length) return;
    const buttons = row(label);
    for (const value of values) {
      // Counts can differ on the project's grid.
      const version = versionWith(item, item, id, value);
      const button = element("button", "", text(version));
      button.type = "button";
      button.onclick = () => change(id, value);
      buttons.append(button);
      card.picks.push(({ choice }) =>
        button.setAttribute(
          "aria-pressed",
          String(choice[id]) === String(value),
        ),
      );
    }
  };
  pick("Size", "cells", cells, (part) => sizeName(part.cells));
  pick("Height", "units", units, (part) => part.units + " U");
  if (Object.keys(others).length) {
    const options = row("Options");
    for (const id in others) {
      const label = element("label", "");
      const tick = document.createElement("input");
      tick.type = "checkbox";
      tick.onchange = () => change(id, tick.checked);
      label.append(tick, toggles[id]);
      options.append(label);
      card.picks.push(({ choice }) => (tick.checked = choice[id]));
    }
  }
  if (item.category === mine) li.append(cardTools(item));
  cards.set(item, card);
  return li;
}
// The library stays open, so that several parts can be added in a row.
function add(card) {
  choose(card.part);
  card.added++;
  added++;
  card.badge.textContent = "Added" + (card.added > 1 ? " × " + card.added : "");
  // Clear it first, so that adding the same part twice is announced twice.
  $("libraryAdded").textContent = "";
  requestAnimationFrame(() => {
    $("libraryAdded").textContent =
      "Added " +
      card.part.name +
      ". " +
      (added === 1 ? "1 part" : added + " parts") +
      " so far.";
  });
  // Drawing the project's part list stopped the pictures still to come.
  for (const other of cards.values()) watchThumbnail(other.img, other.part);
}
// Put one version of a part on its card. That is also the one it adds.
function showPart(card, part) {
  card.part = part;
  card.info.textContent = summary(part);
  for (const update of card.picks) update(part);
  card.img.dataset.fallback = partIcon(part.type);
  watchThumbnail(card.img, part);
}
const myCards = element("ul", "libraryCards");
const mySection = element("section", "");
mySection.append(element("h3", "", mine.name), myCards);
function makeSections() {
  for (const item of cards.keys())
    if (item.category !== mine) cards.delete(item);
  $("libraryResults").replaceChildren(mySection);
  return categories.flatMap((category) =>
    category.groups.map((group) => {
      const section = element("section", "");
      const ul = element("ul", "libraryCards");
      const title = category.name + " · " + group.name;
      section.append(element("h3", "", title), ul);
      ul.append(...list.filter((i) => i.group === group).map(makeCard));
      $("libraryResults").append(section);
      return section;
    }),
  );
}

function makeFilter(filter) {
  const { id, name, unit } = filter;
  const group = element("fieldset", "");
  const legend = element("legend", "", name + " ");
  legend.append(element("small", "", unit));
  group.append(legend);
  $("libraryFilters").append(group);
  return valuesOf(filter, list).map((value) => {
    const label = element("label", "");
    const box = document.createElement("input");
    const count = element("small", "");
    box.type = "checkbox";
    box.name = id;
    box.value = value;
    box.checked = chosen[id].has(value);
    box.onchange = () => {
      if (box.checked) chosen[id].add(value);
      else chosen[id].delete(value);
      refresh();
    };
    label.append(box, element("span", "", value), count);
    group.append(label);
    return { filter, value, label, box, count };
  });
}
// Make the checkboxes again if a value came or went.
let shownValues;
function showFilters() {
  const values = filters.map((filter) => valuesOf(filter, list));
  if (JSON.stringify(values) === shownValues) return;
  shownValues = JSON.stringify(values);
  filters.forEach(({ id }, i) => {
    for (const value of chosen[id])
      if (!values[i].includes(value)) chosen[id].delete(value);
  });
  for (const old of $("libraryFilters").querySelectorAll("fieldset"))
    old.remove();
  boxes = filters.flatMap(makeFilter);
}
function show(next) {
  if (next === readyMade) return;
  readyMade = next;
  list = [...own, ...readyMade];
  sections = [mySection, ...makeSections()];
  showFilters();
}
// The user's own parts change while the popup is open.
async function showMine() {
  own = await myItems();
  list = [...own, ...readyMade];
  for (const item of cards.keys())
    if (item.category === mine && !own.includes(item)) cards.delete(item);
  const rows = own.map((item) => cards.get(item)?.li ?? makeCard(item));
  // Moving a card takes the focus away from it, so do it only when needed.
  if (
    rows.length !== myCards.children.length ||
    rows.some((li, i) => li !== myCards.children[i])
  ) {
    const focused = document.activeElement;
    const inside = myCards.contains(focused);
    myCards.replaceChildren(...rows);
    if (inside) focused.focus();
  }
  // Watch the pictures again, since the shared queue may have been reset.
  for (const item of own) showPart(cards.get(item), item);
  showFilters();
  refresh(true);
}
setupMine(showMine, (old, item) => {
  const card = cards.get(old);
  cards.delete(old);
  cards.set(item, card);
  card.part = item;
  card.name.firstChild.data = item.name;
  own = own.map((other) => (other === old ? item : other));
  list = [...own, ...readyMade];
});
$("clearFilters").onclick = () => {
  clearFilters();
  refresh();
  $("librarySearch").focus();
};
function clearFilters() {
  for (const { box, filter } of boxes) {
    box.checked = false;
    chosen[filter.id].clear();
  }
}

function treeButton(label, count, target, expanded) {
  const button = element("button", "", label);
  button.type = "button";
  button.append(element("small", "", count));
  const active =
    place.category === target.category && place.group === target.group;
  button.setAttribute("aria-current", active);
  if (expanded !== undefined) button.setAttribute("aria-expanded", expanded);
  button.onclick = () => {
    // A second click on the open category folds it.
    if (target.category && !target.group) {
      const fold = active && open.has(target.category);
      open.clear();
      if (!fold) open.add(target.category);
    }
    place = target;
    refresh();
  };
  return button;
}
function renderTree(found, searching) {
  const count = (key, value) =>
    [...found.keys()].filter((i) => i[key] === value).length;
  // The tree is rebuilt, so put the focus back on the same row.
  const tree = $("libraryTree");
  const focused = tree.contains(document.activeElement);
  const label = document.activeElement.firstChild?.data;
  tree.replaceChildren(
    treeButton("All parts", found.size, {}),
    treeButton(mine.name, count("category", mine), { category: mine }),
    ...categories.flatMap((category) => {
      const expanded = open.has(category) || searching;
      const total = count("category", category);
      if (!total && place.category !== category) return [];
      const row = treeButton(category.name, total, { category }, expanded);
      if (!expanded) return [row];
      const branch = element("div", "branch");
      branch.setAttribute("role", "group");
      branch.setAttribute("aria-label", category.name);
      branch.append(
        ...category.groups
          .map((group) => [group, count("group", group)])
          .filter(([group, n]) => n || place.group === group)
          .map(([group, n]) => treeButton(group.name, n, { category, group })),
      );
      return [row, branch];
    }),
  );
  if (focused)
    [...tree.querySelectorAll("button")]
      .find((button) => button.firstChild.data === label)
      ?.focus();
}

const here = (item) =>
  (!place.category || item.category === place.category) &&
  (!place.group || item.group === place.group);
// Each count is what ticking only that value of the filter would show.
function renderFilters(query) {
  for (const { filter, value, label, box, count } of boxes) {
    const only = { ...chosen, [filter.id]: new Set([value]) };
    const n = [...search(list, query, only).keys()].filter(here).length;
    count.textContent = n;
    box.disabled = !n && !box.checked;
    label.classList.toggle("none", !n);
  }
  const ticked = boxes.filter(({ box }) => box.checked).length;
  $("clearFilters").hidden = !ticked;
  $("filterCount").textContent = ticked ? ticked + " on" : "";
}

// Show the parts that match the search, category and filters.
function refresh(stay) {
  const query = $("librarySearch").value;
  const found = search(list, query, chosen);
  renderTree(found, !!query.trim());
  renderFilters(query);
  let shown = 0;
  for (const [item, card] of cards) {
    const versions = here(item) && found.get(item);
    card.li.hidden = !versions;
    if (!versions) continue;
    shown++;
    // Keep the version on the card if it passes, or else prefer the usual one.
    if (!versions.includes(card.part))
      showPart(card, versions.includes(item) ? item : versions[0]);
  }
  for (const section of sections)
    section.hidden = !section.querySelector("li:not([hidden])");
  const inMine = place.category === mine;
  $("myLibrary").hidden = !inMine;
  $("exportLibrary").disabled = !own.length;
  if (!stay) $("libraryResults").scrollTop = 0;
  if (inMine && !own.length) {
    $("libraryCount").textContent =
      "No parts yet. Open a part in a project and choose Save to my library.";
    return;
  }
  $("libraryCount").textContent = shown
    ? shown + (shown === 1 ? " part" : " parts")
    : (query.trim() ? "No parts match “" + query.trim() + "”" : "No parts") +
      ($("clearFilters").hidden ? "" : " with these filters") +
      ". Try another word, or make your own from a box or cutout.";
}

$("librarySearch").oninput = () => {
  // Look everywhere again when the search changes.
  place = {};
  refresh();
};
$("closePartLibrary").onclick = $("libraryDone").onclick = () => dialog.close();
dialog.onclose = () => added && finish();

// Hand each part that the user picks to `choice`. Call `done` after the library
// closes, if there were any.
export function openLibrary(choice, done) {
  choose = choice;
  finish = done;
  added = 0;
  $("libraryAdded").textContent = "";
  show(itemsFor(current.pitch));
  place = {};
  $("librarySearch").value = "";
  clearFilters();
  // The project list resets the shared thumbnail queue, so watch again.
  for (const [item, card] of cards) {
    card.added = 0;
    card.badge.textContent = "";
    showPart(card, item);
  }
  refresh();
  dialog.showModal();
  $("librarySearch").focus();
  // The popup opens at once. The user's own parts come from storage.
  showMine()
    .then(openMine)
    .catch((error) => ($("myLibraryStatus").textContent = error.message));
}
