import { board, grid } from "./holders.js";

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

const upright = (name, detail, keywords, options) => ({
  name,
  detail,
  keywords,
  ...grid({ name, shape: "circle", units: 4, ...options }),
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
const repeat = (n, pocket) => Array.from({ length: n }, () => ({ ...pocket }));

export default {
  id: "batteries",
  name: "Batteries",
  groups: [
    {
      id: "household",
      name: "Household",
      items: [
        upright("AA battery holder, small", "14.5 × 50.5 mm each", aaWords, {
          ...AA,
          cells: [2, 1],
        }),
        upright("AA battery holder, large", "14.5 × 50.5 mm each", aaWords, {
          ...AA,
          cells: [3, 2],
        }),
        upright("AAA battery holder, small", "10.5 × 44.5 mm each", aaaWords, {
          ...AAA,
          cells: [2, 1],
        }),
        upright("AAA battery holder, large", "10.5 × 44.5 mm each", aaaWords, {
          ...AAA,
          cells: [3, 2],
        }),
        {
          name: "AA and AAA battery holder",
          detail: "21 AA and 18 AAA",
          keywords: ["mixed", "combo", ...aaWords, ...aaaWords],
          ...board({
            columns: 3,
            units: 4,
            gap: 0.25,
            pockets: [
              ...repeat(21, { ...AA, name: "AA" }),
              ...repeat(18, { ...AAA, name: "AAA" }),
            ],
          }),
        },
        upright("C battery holder", "26.2 × 50 mm each", ["LR14", "baby"], {
          width: 26.2,
          cells: [3, 2],
        }),
        upright("D battery holder", "34.2 × 61.5 mm each", ["LR20", "mono"], {
          width: 34.2,
          cells: [3, 2],
          units: 5,
        }),
        upright(
          "9V battery holder",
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
      id: "lithium",
      name: "Lithium cells",
      items: [
        upright("18650 battery holder", "Up to 18.6 × 70 mm each", lithium, {
          width: 18.6,
          gap: 0.4,
          cells: [3, 2],
          units: 5,
        }),
        upright("21700 battery holder", "Up to 21.5 × 76 mm each", lithium, {
          width: 21.5,
          gap: 0.4,
          cells: [3, 2],
          units: 5,
        }),
        upright("14500 battery holder", "Up to 14.5 × 50 mm each", lithium, {
          width: 14.5,
          gap: 0.4,
          cells: [2, 1],
        }),
        upright(
          "CR123A battery holder",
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
