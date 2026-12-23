import { board, box, grid } from "./holders.js";

const diameters = ["0.2", "0.4", "0.6", "0.8"];

const pockets = (labels, name, size) =>
  labels.map((label) => ({ name: `${name} ${label}`, label, ...size }));

// Bambu Lab publishes at most the length of its hotends, so they lie flat in a
// roomy 39 × 81 mm bin, one per diameter, instead of in a fitted pocket.
// us.store.bambulab.com/products/bambu-hotend-x1c and .../bambu-hotend-h2-p2s
const bins = [
  {
    id: "a1",
    group: "A1 series",
    short: "A1",
    keywords: ["A1 mini", "quick swap"],
  },
  {
    id: "x1",
    group: "X1 and P1 series",
    short: "X1/P1",
    length: 47.3,
    keywords: ["X1C", "X1E", "P1S", "P1P"],
  },
  {
    id: "h2",
    group: "H2 series and P2S",
    short: "H2/P2S",
    length: 49.2,
    keywords: ["H2D", "H2S", "X2D"],
  },
];
const binGroup = ({ id, group, short, length, keywords }) => ({
  id,
  name: group,
  items: diameters.map((diameter) => ({
    name: `${short} hotend bin, ${diameter} mm`,
    detail: length ? `Lying flat, ${length} mm long` : "Lying flat, roomy",
    keywords: ["Bambu Lab", "nozzle", ...keywords],
    ...box({
      cells: [1, 2],
      units: 4,
      label: `${short} ${diameter}`,
    }),
  })),
});

// MK8: M6 thread 5 mm long, 13 mm body, 6 to 8 mm across flats, tip up to
// 3.9 mm. https://mcmaster.com/products/3d-printer-nozzles/trade-name~mk8
// V6: M6 thread; the drawing shows 12.5 and 7 mm.
// https://devel.lulzbot.com/TAZ/research_projects/dolores/Rev3/Prints/V6-NOZZLE-ALL.pdf
const m6 = {
  detail: "M6 thread, up to 8 mm hex",
  keywords: ["V6", "MK8", "E3D", "Ender", "Prusa", "brass", "hotend"],
};
// The thread goes in the hole and the hex rests on top.
const thread = { shape: "circle", width: 6 };
// 8 mm hex is 9.24 mm over its corners. The length allows for the tip being
// outside the 13 mm body, so shorter nozzles have some play.
const flat = { shape: "rectangle", width: 9.3, length: 17 };

const standard = {
  id: "m6",
  name: "Standard M6 nozzles",
  items: [
    {
      name: "M6 nozzle tray, upright, by diameter",
      ...m6,
      ...board({
        pockets: pockets([...diameters, ...diameters], "M6 nozzle", thread),
        columns: 2,
        units: 2,
        wall: 5.5,
      }),
    },
    {
      name: "M6 nozzle tray, upright, no labels",
      ...m6,
      ...grid({
        name: "M6 nozzle",
        ...thread,
        gap: 0.3,
        wall: 5,
        cells: [2, 1],
        units: 2,
      }),
    },
    {
      name: "M6 nozzle tray, lying flat",
      ...m6,
      ...board({
        pockets: pockets([...diameters, "1.0"], "M6 nozzle", flat),
        columns: 2,
        units: 2,
        wall: 5,
        // 9.24 mm over the corners of the hex.
        stackDepth: 10,
      }),
    },
  ],
};

export default {
  id: "nozzles",
  name: "3D printer nozzles",
  groups: [...bins.map(binGroup), standard],
};
