// Library parts: battery holders, upright and lying down.
import { grid, rack } from "./holders.js";

// Household, CR123A and coin cells: IEC maximum sizes,
// chemeurope.com/en/encyclopedia/Battery_sizes.html and Wikipedia's "List of
// battery sizes". 14500, 18650 and 21700: Fenix's protected cells, which are
// longer than bare ones,
// help.fenix-store.com/en-US/how-big-are-the-fenix-18650-batteries-8034125
const AA = { shape: "circle", width: 14.5 };
const AAA = { shape: "circle", width: 10.5 };
const aaWords = ["LR6", "R6", "double-A", "mignon", "NiMH", "rechargeable"];
const aaaWords = ["LR03", "R03", "triple-A", "NiMH", "rechargeable"];
const lithium = ["li-ion", "rechargeable", "flashlight", "protected"];
const coin = ["button", "watch", "lithium", "key fob"];

const upright = (type, suffix, detail, keywords, options) => {
  const name = `${type} battery holder${suffix}`;
  return {
    name,
    detail,
    keywords: [...keywords, "upright"],
    ...grid({
      name: type,
      label: type,
      shape: "circle",
      units: 4,
      ...options,
    }),
  };
};
// The usual packs, with exactly as many holes on the standard grid.
const packs = (type, detail, keywords, options, sizes) =>
  sizes.map(([count, cells, most]) =>
    upright(type, `, ${count}-pack`, detail, [...keywords, "pack"], {
      ...options,
      cells,
      most,
    }),
  );
const lying = (type, width, length, keywords, cells, sizes) => ({
  name: `${type} battery tray, lying down`,
  detail: `${width} × ${length} mm each`,
  keywords: [...keywords, "flat", "on its side", "sideways", "horizontal"],
  ...rack({ name: type, label: type, width, length, cells, sizes }),
});
// Coin cells stand on edge with about half showing.
const onEdge = (code, width, length, keywords, options) => {
  const name = code + " coin cell holder";
  return {
    name,
    detail: `${width} × ${length} mm each, on edge`,
    keywords,
    ...grid({
      name,
      label: code,
      shape: "rectangle",
      width,
      length,
      gap: 0.3,
      wall: 3.5,
      cells: [2, 1],
      ...options,
    }),
  };
};
const aaSize = "14.5 × 50.5 mm each";
const aaaSize = "10.5 × 44.5 mm each";

export default {
  id: "batteries",
  name: "Batteries",
  groups: [
    {
      id: "household",
      name: "Household",
      items: [
        ...packs("AA", aaSize, aaWords, AA, [
          [4, [1, 1], [2, 2]],
          [8, [2, 1], [4, 2]],
          [12, [2, 2], [4, 3]],
          [24, [3, 2], [6, 4]],
        ]),
        ...packs("AAA", aaaSize, aaaWords, AAA, [
          [4, [1, 1], [2, 2]],
          [8, [2, 1], [4, 2]],
          [12, [2, 1], [6, 2]],
          [24, [2, 2], [6, 4]],
        ]),
        {
          name: "AA and AAA battery holder",
          detail: "AA on the left, AAA on the right",
          keywords: ["mixed", "combo", ...aaWords, ...aaaWords],
          ...grid({
            cells: [3, 2],
            units: 4,
            sections: [
              { ...AA, shape: "circle", name: "AA", label: "AA", share: 0.55 },
              {
                ...AAA,
                shape: "circle",
                name: "AAA",
                label: "AAA",
                share: 0.45,
              },
            ],
          }),
        },
        upright("C", "", "26.2 × 50 mm each", ["LR14", "baby"], {
          width: 26.2,
          cells: [3, 2],
        }),
        upright("D", "", "34.2 × 61.5 mm each", ["LR20", "mono"], {
          width: 34.2,
          cells: [3, 2],
          units: 5,
        }),
        upright(
          "9V",
          "",
          "26.5 × 17.5 × 48.5 mm each",
          ["6LR61", "PP3", "9 volt", "block", "smoke alarm"],
          {
            shape: "rectangle",
            width: 26.5,
            length: 17.5,
            gap: 0.4,
            cells: [3, 2],
          },
        ),
      ],
    },
    {
      id: "lying-down",
      name: "Lying down",
      items: [
        lying(
          "AA",
          14.5,
          50.5,
          aaWords,
          [3, 2],
          [
            [2, 2],
            [3, 2],
            [3, 3],
            [3, 4],
          ],
        ),
        lying(
          "AAA",
          10.5,
          44.5,
          aaaWords,
          [3, 2],
          [
            [2, 2],
            [3, 2],
            [3, 3],
            [3, 4],
          ],
        ),
        lying(
          "C",
          26.2,
          50,
          ["LR14", "baby"],
          [3, 3],
          [
            [2, 2],
            [3, 3],
            [3, 4],
          ],
        ),
        lying(
          "D",
          34.2,
          61.5,
          ["LR20", "mono"],
          [4, 3],
          [
            [2, 2],
            [4, 3],
            [4, 4],
          ],
        ),
        lying(
          "18650",
          18.6,
          70,
          lithium,
          [2, 2],
          [
            [2, 2],
            [2, 3],
            [4, 3],
          ],
        ),
        lying("21700", 21.5, 76, lithium, [2, 3]),
        lying("14500", 14.5, 50, lithium, [2, 2]),
        lying("CR123A", 17, 34.5, ["CR17345", "123", "photo"], [2, 2]),
      ],
    },
    {
      id: "lithium",
      name: "Lithium cells",
      items: [
        upright("18650", "", "Up to 18.6 × 70 mm each", lithium, {
          width: 18.6,
          gap: 0.4,
          cells: [3, 2],
          units: 5,
        }),
        upright("21700", "", "Up to 21.5 × 76 mm each", lithium, {
          width: 21.5,
          gap: 0.4,
          cells: [3, 2],
          units: 5,
        }),
        upright("14500", "", "Up to 14.5 × 50 mm each", lithium, {
          width: 14.5,
          gap: 0.4,
          cells: [2, 1],
        }),
        upright(
          "CR123A",
          "",
          "17 × 34.5 mm each",
          ["CR17345", "123", "photo", "camera", "flashlight"],
          { width: 17, gap: 0.4, cells: [2, 2], units: 3 },
        ),
      ],
    },
    {
      id: "coin",
      name: "Coin cells",
      items: [
        onEdge("CR2032", 20, 3.2, coin, { units: 3, depth: 10 }),
        onEdge("CR2025", 20, 2.5, coin, { units: 3, depth: 10 }),
        onEdge("CR2016", 20, 1.6, coin, { units: 3, depth: 10 }),
        onEdge(
          "LR44",
          11.6,
          5.4,
          ["AG13", "A76", "SR44", "357", "button", "watch", "alkaline"],
          { units: 2, depth: 6 },
        ),
      ],
    },
  ],
};
