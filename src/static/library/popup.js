import { watchThumbnail } from "../thumbnails.js";
import { current } from "../projectSettings.js";
import { partIcon } from "../partCards.js";
import {
  categories,
  filters,
  items,
  onGrid,
  search,
  setGrid,
  sizeName,
  summary,
  versionsOf,
} from "./catalog.js";

const $ = (id) => document.getElementById(id);
const dialog = $("partLibrary");
const open = new Set();
let choose,
  place = {};
// The ticked values of each filter.
const chosen = Object.fromEntries(filters.map(({ id }) => [id, new Set()]));

function element(tag, className, text = "") {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

// Cards are made once. Searching only hides and shows them.
const cards = new Map();
function makeCard(item) {
  const li = document.createElement("li");
  const button = element("button", "add");
  const img = new Image();
  const name = element("span", "", item.name);
  const info = element("small", "");
  const card = { li, img, info, part: null, sizes: [] };
  img.alt = "";
  name.append(info);
  button.type = "button";
  button.append(img, name);
  button.onclick = () => {
    dialog.close();
    choose(onGrid(card.part));
  };
  li.append(button);
  if (item.sizes) {
    const row = element("div", "sizes");
    row.setAttribute("role", "group");
    row.setAttribute("aria-label", "Size of " + item.name);
    card.sizes = versionsOf(item).map((part) => {
      const pick = element("button", "", sizeName(part.cells));
      pick.type = "button";
      pick.onclick = () => showPart(card, part);
      row.append(pick);
      return { pick, part };
    });
    li.append(row);
  }
  cards.set(item, card);
  return li;
}
// Put one size of a part on its card. That is also the size it adds.
function showPart(card, part) {
  // Cards and filters keep track of the standard part, and show it as it comes
  // out on the project's grid.
  const built = onGrid(part);
  card.part = part;
  card.info.textContent = summary(built);
  for (const size of card.sizes) {
    size.pick.textContent = sizeName(onGrid(size.part).cells);
    size.pick.setAttribute("aria-pressed", size.part === part);
  }
  card.img.dataset.fallback = partIcon(built.type);
  watchThumbnail(card.img, built);
}
const sections = categories.flatMap((category) =>
  category.groups.map((group) => {
    const section = element("section", "");
    const list = element("ul", "libraryCards");
    section.append(element("h3", "", category.name + " · " + group.name), list);
    list.append(...items.filter((i) => i.group === group).map(makeCard));
    $("libraryResults").append(section);
    return section;
  }),
);

const boxes = filters.flatMap((filter) => {
  const { id, name, unit, options } = filter;
  const group = element("fieldset", "");
  const legend = element("legend", "", name + " ");
  legend.append(element("small", "", unit));
  group.append(legend);
  $("libraryFilters").append(group);
  return options.map((value) => {
    const label = element("label", "");
    const box = document.createElement("input");
    const count = element("small", "");
    box.type = "checkbox";
    box.name = id;
    box.value = value;
    box.onchange = () => {
      if (box.checked) chosen[id].add(value);
      else chosen[id].delete(value);
      refresh();
    };
    label.append(box, element("span", "", value), count);
    group.append(label);
    return { filter, value, label, box, count };
  });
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
    const n = [...search(query, only).keys()].filter(here).length;
    count.textContent = n;
    box.disabled = !n && !box.checked;
    label.classList.toggle("none", !n);
  }
  $("clearFilters").hidden = !boxes.some(({ box }) => box.checked);
}

function refresh() {
  const query = $("librarySearch").value;
  const found = search(query, chosen);
  renderTree(found, !!query.trim());
  renderFilters(query);
  let shown = 0;
  for (const [item, card] of cards) {
    const sizes = here(item) && found.get(item);
    card.li.hidden = !sizes;
    if (!sizes) continue;
    shown++;
    // Keep the size on the card if it passes, or else prefer the usual one.
    if (!sizes.includes(card.part))
      showPart(card, sizes.includes(item) ? item : sizes[0]);
  }
  for (const section of sections)
    section.hidden = !section.querySelector("li:not([hidden])");
  $("libraryCount").textContent = shown
    ? shown + (shown === 1 ? " part" : " parts")
    : (query.trim() ? "No parts match “" + query.trim() + "”" : "No parts") +
      ($("clearFilters").hidden ? "" : " with these filters") +
      ". Try another word, or make your own from a box or cutout.";
  $("libraryResults").scrollTop = 0;
}

$("librarySearch").oninput = () => {
  // Look everywhere again when the search changes.
  place = {};
  refresh();
};
$("closePartLibrary").onclick = () => dialog.close();

// Let the user pick a part, then hand its design to `add`.
export function openLibrary(add) {
  choose = add;
  place = {};
  $("librarySearch").value = "";
  clearFilters();
  setGrid(current.pitch);
  // The project list resets the shared thumbnail queue, so watch again.
  for (const [item, card] of cards) showPart(card, item);
  refresh();
  dialog.showModal();
  $("librarySearch").focus();
}
