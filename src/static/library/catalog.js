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
// Every typed word has to start a word of the part, in any order.
export function search(query) {
  const terms = plain(query).split(" ").filter(Boolean);
  return items.filter((item) =>
    terms.every((term) => words.get(item).some((w) => w.startsWith(term))),
  );
}

// What a part takes up and holds, for its card.
export function summary({ holds, cells, detail }) {
  return [
    ...(holds ? ["Holds " + holds] : []),
    cells.join(" × ") + (cells.join() === "1,1" ? " cell" : " cells"),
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
