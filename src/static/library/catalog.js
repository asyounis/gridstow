import { standard } from "../engine/grid.js";
import batteries from "./batteries.js";
import bits from "./bits.js";
import cards from "./cards.js";
import nozzles from "./nozzles.js";
import screws from "./screws.js";

// `items` holds every part for the standard grid. For another grid size, call
// `item.build({ pitch })`, which returns a new type, holds, cells and design.
// Two levels: each category has groups, and each group has parts.
export const categories = [batteries, bits, screws, cards, nozzles];
export const items = categories.flatMap((category) =>
  category.groups.flatMap((group) =>
    group.items.map((item) => ({
      ...item,
      ...item.build(),
      category,
      group,
    })),
  ),
);

// The same part, in the same size option, made for another grid size.
export function forGrid(part, pitch) {
  const cells = part.sizes ? { cells: part.cells } : {};
  const built = part.build({ pitch, ...cells });
  return { ...part, ...built, design: { ...built.design, pitch } };
}
// The project's grid size. Parts are made for it once, so pictures are too.
let grid = standard,
  made = new Map();
export function setGrid(pitch) {
  if (pitch === grid) return;
  grid = pitch;
  made = new Map();
}
export function onGrid(part) {
  if (grid === standard) return part;
  if (!made.has(part)) made.set(part, forGrid(part, grid));
  return made.get(part);
}

// People type 1/4", 1/4 in or 1/4-inch for the same thing.
const plain = (text) =>
  text
    .toLowerCase()
    .replace(/["”″'’]|[\s-]?\b(?:inch(?:es)?|in)\b/g, "")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/[×*]/g, "x")
    .replace(/[^\p{L}\p{N}./+]+/gu, " ")
    .trim();
const words = new Map(
  items.map((item) => [
    item,
    plain(
      [
        item.name,
        item.detail,
        item.category.name,
        item.group.name,
        ...(item.keywords ?? []),
      ].join(" "),
    ).split(" "),
  ]),
);
export const sizeName = (cells) => cells.join(" × ");
// Most parts come in one size, bins for small parts in several. The usual size
// is the item itself. The others are made once, so that each picture is too.
const versions = new Map(
  items.map((item) => [
    item,
    (item.sizes ?? [item.cells]).map((cells) =>
      sizeName(cells) === sizeName(item.cells)
        ? item
        : { ...item, ...item.build({ cells }) },
    ),
  ]),
);
export const versionsOf = (item) => versions.get(item);

// To add a filter, add a row. `value` reads a number from a part.
export const filters = [
  { id: "width", name: "Width", unit: "cells", value: (p) => p.cells[0] },
  { id: "depth", name: "Depth", unit: "cells", value: (p) => p.cells[1] },
  { id: "height", name: "Height", unit: "U, 7 mm each", value: (p) => p.units },
].map((filter) => ({
  ...filter,
  options: [...new Set([...versions.values()].flat().map(filter.value))].sort(
    (a, b) => a - b,
  ),
}));
// `chosen` maps filter ids to sets of values. Values of one filter widen the
// choice, and different filters narrow it.
const passes = (part, chosen) =>
  filters.every(
    ({ id, value }) => !chosen[id]?.size || chosen[id].has(value(onGrid(part))),
  );

// Every typed word has to start a word of the part, in any order. Returns each
// matching item with the sizes that pass the filters.
export function search(query, chosen = {}) {
  const terms = plain(query).split(" ").filter(Boolean);
  return new Map(
    items
      .filter((item) =>
        terms.every((term) => words.get(item).some((w) => w.startsWith(term))),
      )
      .map((item) => [
        item,
        versionsOf(item).filter((part) => passes(part, chosen)),
      ])
      .filter(([, sizes]) => sizes.length),
  );
}

// What a part takes up and holds, for its card.
export function summary({ holds, cells, units, detail }) {
  return [
    ...(holds ? ["Holds " + holds] : []),
    sizeName(cells) + (cells.join() === "1,1" ? " cell" : " cells"),
    units + " U",
    detail,
  ].join(" · ");
}

// "AA battery holder", then "AA battery holder 2".
export function freeName(name, parts) {
  const taken = new Set(parts.map((part) => part.name));
  let next = name;
  for (let i = 2; taken.has(next); i++) next = name + " " + i;
  return next;
}
