// The list of ready-made parts, with their categories, search and filters. The
// parts themselves are in the other files of this folder, one per kind of
// thing.
import { standard } from "../engine/grid.js";
import batteries from "./batteries.js";
import bits from "./bits.js";
import boxes from "./boxes.js";
import cards from "./cards.js";
import nozzles from "./nozzles.js";
import screws from "./screws.js";
import desk from "./desk.js";
import sewing from "./sewing.js";
import kitchen from "./kitchen.js";
import home from "./home.js";
import hardware from "./hardware.js";
import electronics from "./electronics.js";
import furniture from "./furniture.js";
import workshop from "./workshop.js";

// Two levels: each category has groups, and each group has parts.
export const categories = [
  boxes,
  furniture,
  batteries,
  screws,
  hardware,
  bits,
  workshop,
  electronics,
  cards,
  nozzles,
  kitchen,
  desk,
  home,
  sewing,
];
// Every part of the library for a grid size. The same list each time, so that
// pictures are made once.
const lists = new Map();
export function itemsFor(pitch = standard) {
  if (!lists.has(pitch))
    lists.set(
      pitch,
      categories.flatMap((category) =>
        category.groups.flatMap((group) =>
          group.items.map((item) => {
            const build = (choice) => item.build({ pitch, ...choice });
            return { ...item, build, ...build(), category, group };
          }),
        ),
      ),
    );
  return lists.get(pitch);
}
export const items = itemsFor();
// Remember a result for as long as its part exists.
const remember = (make) => {
  const made = new WeakMap();
  return (item) => {
    if (!made.has(item)) made.set(item, make(item));
    return made.get(item);
  };
};

// People type 1/4", 1/4 in or 1/4-inch for the same thing.
const plain = (text) =>
  text
    .toLowerCase()
    .replace(/["”″'’]|[\s-]?\b(?:inch(?:es)?|in)\b/g, "")
    .replace(/(\d),(\d)/g, "$1.$2")
    .replace(/[×*]/g, "x")
    .replace(/[^\p{L}\p{N}./+]+/gu, " ")
    .trim();
// Everything below works on any part with a name, cells, units and stackable.
const words = remember((item) =>
  plain(
    [
      item.name,
      item.detail,
      item.category?.name,
      item.group?.name,
      ...(item.keywords ?? []),
    ].join(" "),
  ).split(" "),
);
function labelOf({ type, design }) {
  if (type === "Cutout")
    return design.labels.length ? "Labeled" : "Not labeled";
  if (type !== "Box") return null;
  const { label, picture, labelMode, tilt } = design;
  if (tilt)
    return tilt.rows.flat().some((hole) => hole.text)
      ? "Labeled"
      : "Not labeled";
  if (label == null) return "Not labeled";
  return labelMode !== "blank" && (label.trim() || picture)
    ? "Labeled"
    : "Blank label";
}
export const sizeName = (cells) => cells.join(" × ");
const sameChoice = (a, b) =>
  Object.keys(a).every((id) => String(a[id]) === String(b[id]));
// Every combination of a part's options. The usual one is the item itself.
export const versionsOf = remember((item) =>
  Object.entries(item.options ?? {})
    .reduce(
      (all, [id, values]) =>
        all.flatMap((choice) =>
          values.map((value) => ({ ...choice, [id]: value })),
        ),
      [{}],
    )
    .map((choice) =>
      sameChoice(choice, item.choice ?? {})
        ? item
        : { ...item, ...item.build(choice) },
    ),
);
// The version that differs from `part` in one option.
export const versionWith = (item, part, id, value) =>
  versionsOf(item).find((other) =>
    sameChoice({ ...part.choice, [id]: value }, other.choice),
  );

// To add a filter, add a row. `value` reads a number or a word from a part.
export const filters = [
  {
    id: "stacking",
    name: "Stacking",
    unit: "",
    value: ({ stackable }) =>
      stackable == null ? null : stackable ? "Stackable" : "Not stackable",
  },
  { id: "label", name: "Label", unit: "", value: (p) => labelOf(p) },
  { id: "width", name: "Width", unit: "cells", value: (p) => p.cells?.[0] },
  { id: "depth", name: "Depth", unit: "cells", value: (p) => p.cells?.[1] },
  { id: "height", name: "Height", unit: "U, 7 mm each", value: (p) => p.units },
];
// The values of a filter that occur in a list of parts. A part without a value,
// such as an empty cutout, is left out when the filter is used.
export const valuesOf = ({ value }, list) =>
  [...new Set(list.flatMap(versionsOf).map(value))]
    .filter((v) => v != null)
    .sort((a, b) => (a < b ? -1 : 1));
// `chosen` maps filter ids to sets of values. Values of one filter widen the
// choice, and different filters narrow it.
const passes = (part, chosen) =>
  filters.every(
    ({ id, value }) => !chosen[id]?.size || chosen[id].has(value(part)),
  );

// Every typed word has to start a word of the part, in any order. Returns each
// matching item with the versions that pass the filters.
export function search(list, query, chosen = {}) {
  const terms = plain(query).split(" ").filter(Boolean);
  return new Map(
    list
      .filter((item) =>
        terms.every((term) => words(item).some((w) => w.startsWith(term))),
      )
      .map((item) => [
        item,
        versionsOf(item).filter((part) => passes(part, chosen)),
      ])
      .filter(([, versions]) => versions.length),
  );
}

// What a part takes up and holds, for its card.
export function summary({ holds, cells, units, detail }) {
  return [
    ...(holds ? ["Holds " + holds] : []),
    // Empty cutouts have no size yet, and baseplates no height in units.
    ...(cells
      ? [sizeName(cells) + (cells.join() === "1,1" ? " cell" : " cells")]
      : []),
    ...(units == null ? [] : [units + " U"]),
    detail,
  ].join(" · ");
}

// "AA battery holder", then "AA battery holder 2". Files with names over 80
// characters are rejected, so a long name is cut to make room for the number.
export function freeName(name, parts) {
  const taken = new Set(parts.map((part) => part.name));
  let next = name;
  for (let i = 2; taken.has(next); i++) {
    const number = " " + i;
    next = name.slice(0, 80 - number.length) + number;
  }
  return next;
}
