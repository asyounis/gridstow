import { watchThumbnail } from "../thumbnails.js";
import { partIcon } from "../partCards.js";
import { categories, items, search, summary } from "./catalog.js";

const $ = (id) => document.getElementById(id);
const dialog = $("partLibrary");
const open = new Set();
let choose,
  place = {};

function element(tag, className, text = "") {
  const el = document.createElement(tag);
  el.className = className;
  el.textContent = text;
  return el;
}

// Cards are made once. Searching only hides and shows them.
const cards = new Map();
const sections = categories.flatMap((category) =>
  category.groups.map((group) => {
    const section = element("section", "");
    const list = element("ul", "libraryCards");
    section.append(element("h3", "", category.name + " · " + group.name), list);
    for (const item of items.filter((i) => i.group === group)) {
      const li = document.createElement("li");
      const button = element("button", "");
      const img = new Image();
      const name = element("span", "", item.name);
      img.alt = "";
      name.append(element("small", "", summary(item)));
      button.type = "button";
      button.append(img, name);
      button.onclick = () => {
        dialog.close();
        choose(item);
      };
      li.append(button);
      list.append(li);
      cards.set(item, { li, img });
    }
    $("libraryResults").append(section);
    return section;
  }),
);

function treeButton(label, count, target, expanded) {
  const button = element("button", "", label);
  button.type = "button";
  button.append(element("small", "", count));
  const current =
    place.category === target.category && place.group === target.group;
  button.setAttribute("aria-current", current);
  if (expanded !== undefined) button.setAttribute("aria-expanded", expanded);
  button.onclick = () => {
    // A second click on the open category folds it.
    if (target.category && !target.group) {
      const fold = current && open.has(target.category);
      open.clear();
      if (!fold) open.add(target.category);
    }
    place = target;
    render();
    $("libraryResults").scrollTop = 0;
  };
  return button;
}

function render() {
  const query = $("librarySearch").value;
  const found = search(query);
  const count = (key, value) => found.filter((i) => i[key] === value).length;
  // The tree is rebuilt, so put the focus back on the same row.
  const tree = $("libraryTree");
  const focused = [...tree.querySelectorAll("button")].indexOf(
    document.activeElement,
  );
  const label = document.activeElement.firstChild?.data;
  tree.replaceChildren(
    treeButton("All parts", found.length, {}),
    ...categories.flatMap((category) => {
      const expanded = open.has(category) || !!query.trim();
      const total = count("category", category);
      if (!total && query.trim()) return [];
      const row = treeButton(category.name, total, { category }, expanded);
      if (!expanded) return [row];
      const branch = element("div", "branch");
      branch.setAttribute("role", "group");
      branch.setAttribute("aria-label", category.name);
      branch.append(
        ...category.groups
          .map((group) => [group, count("group", group)])
          .filter(([, n]) => n)
          .map(([group, n]) => treeButton(group.name, n, { category, group })),
      );
      return [row, branch];
    }),
  );
  if (focused >= 0)
    [...tree.querySelectorAll("button")]
      .find((button) => button.firstChild.data === label)
      ?.focus();
  const shown = new Set(
    found.filter(
      (i) =>
        (!place.category || i.category === place.category) &&
        (!place.group || i.group === place.group),
    ),
  );
  for (const [item, { li }] of cards) li.hidden = !shown.has(item);
  for (const section of sections)
    section.hidden = !section.querySelector("li:not([hidden])");
  $("libraryCount").textContent = shown.size
    ? shown.size + (shown.size === 1 ? " part" : " parts")
    : "No parts match “" +
      query.trim() +
      "”. Try another word, or make your own from a box or cutout.";
}

$("librarySearch").oninput = () => {
  // Look everywhere again when the search changes.
  place = {};
  $("libraryResults").scrollTop = 0;
  render();
};
$("closePartLibrary").onclick = () => dialog.close();

// Let the user pick a part, then hand its design to `add`.
export function openLibrary(add) {
  choose = add;
  place = {};
  $("librarySearch").value = "";
  render();
  dialog.showModal();
  $("librarySearch").focus();
  // The project list resets the shared thumbnail queue, so watch again.
  for (const [item, { img }] of cards) {
    img.dataset.fallback = partIcon(item.type);
    watchThumbnail(img, item);
  }
}
