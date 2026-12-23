import { box } from "./holders.js";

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
  ],
};
