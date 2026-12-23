// Library parts: plain and divided boxes, boxes with lids, and risers.
import { box, riser } from "./holders.js";

const range = [1, 2, 3, 4, 5, 6];
const every = range.flatMap((width) => range.map((depth) => [width, depth]));
const general = (suffix, detail, keywords, label) =>
  every.map((cells) => ({
    name: `Box ${cells.join(" × ")}${suffix}`,
    detail,
    keywords: ["bin", "plain", "general", "storage", cells.join("x")].concat(
      keywords,
    ),
    ...box({ cells, units: 6, heights: [3, 6, 9], label }),
  }));

// For each number of compartments: size in cells, then columns and rows.
const layouts = {
  2: { "2,1": [2, 1], "1,1": [2, 1], "1,2": [1, 2], "2,2": [2, 1] },
  3: { "3,1": [3, 1], "2,1": [3, 1], "1,3": [1, 3], "3,2": [3, 1] },
  4: { "2,2": [2, 2], "1,1": [2, 2], "4,1": [4, 1], "3,2": [2, 2] },
  6: { "3,2": [3, 2], "2,1": [3, 2], "2,3": [2, 3], "4,2": [3, 2] },
};
const divided = Object.entries(layouts).map(([count, compartments]) => {
  const sizes = Object.keys(compartments).map((key) =>
    key.split(",").map(Number),
  );
  return {
    name: `Divided box, ${count} compartments`,
    detail: `${count} equal compartments`,
    keywords: ["bin", "divider", "dividers", "sorting", "organizer"],
    ...box({
      cells: sizes[0],
      sizes,
      units: 6,
      heights: [3, 6, 9],
      scoop: [false, true],
      compartments,
    }),
  };
});

const square = [
  [2, 2],
  [3, 3],
  [4, 4],
  [3, 2],
  [4, 2],
  [4, 3],
];
const diagonal = [2, 3, 4, 5].map((slots) => ({
  name: `Diagonal box, ${slots} compartments`,
  detail: "For things longer than the box is wide",
  keywords: ["bin", "divider", "dividers", "angled", "slanted", "organizer"],
  ...box({
    // Each compartment keeps a useful width.
    cells: slots < 4 ? [2, 2] : [4, 4],
    sizes: square.filter(([w, d]) => w * d >= (slots < 4 ? 4 : 9)),
    units: 6,
    heights: [3, 6, 9],
    diagonal: true,
    slots,
    angle: 45,
    lean: "right",
  }),
}));

const lidded = [
  ["Box with snap-on lid", "snap", "Clicks onto the box", {}],
  ["Box with flat lid", "flat", "Lifts off", {}],
  [
    "Box with stackable lid",
    "stack",
    "Another box fits on the lid",
    { stackable: [true] },
  ],
  [
    "Box with hinged lid",
    "hinged",
    "Turns on a piece of 1.75 mm filament",
    { stackable: [false] },
  ],
  [
    "Box with latching lid",
    "latch",
    "Hinged, stays shut",
    { stackable: [false] },
  ],
].map(([name, type, detail, options]) => ({
  name,
  detail,
  keywords: ["bin", "cover", "closed", "case", "dust", "top"],
  ...box({
    cells: [2, 2],
    sizes: [
      [1, 1],
      [2, 1],
      [2, 2],
      [3, 2],
      [3, 3],
      [4, 2],
    ],
    units: 6,
    heights: [3, 6, 9],
    lid: { type, gap: 0.2 },
    ...options,
  }),
}));

const risers = [1, 2, 3, 6].map((units) => ({
  name: `Riser, ${units} U`,
  detail: `Lifts a bin by ${7 * units} mm`,
  keywords: ["raise", "lift", "spacer", "level", "extender", "stand"],
  ...riser({
    sizes: [
      [1, 1],
      [1, 2],
      [2, 1],
      [2, 2],
      [3, 2],
    ],
    usual: [2, 2],
    units,
  }),
}));

export default {
  id: "boxes",
  name: "Boxes",
  groups: [
    {
      id: "plain",
      name: "No label",
      items: general("", "No label", ["unlabeled"], null),
    },
    {
      id: "blank-label",
      name: "Blank label",
      items: general(", blank label", "Shelf for a sticker", ["shelf"], ""),
    },
    { id: "divided", name: "Divided", items: divided },
    { id: "diagonal", name: "Diagonal dividers", items: diagonal },
    { id: "lids", name: "With a lid", items: lidded },
    { id: "risers", name: "Risers", items: risers },
  ],
};
