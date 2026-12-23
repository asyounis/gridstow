import { board, box, grid } from "./holders.js";

// Bambu Lab hotends whose three sizes are published. To add a family, add a row.
// Bambu Lab publishes only the length of the others, see `bins`.
const hotends = [
  {
    id: "a1",
    group: "A1 series",
    name: "A1 hotend",
    // Not from Bambu Lab: 49.5 × 20.6 × 17.3 mm is in the manual of a
    // third-party A1, A1 mini and A2L hotend. Needs a fit check.
    // https://ae-pic-a1.aliexpress-media.com/kf/S9b54f9d7938147cf96012df8d3a60b4bY.pdf
    width: 20.6,
    depth: 17.3,
    length: 49.5,
    gap: 0.5,
    keywords: ["Bambu Lab", "A1 mini", "A2L", "quick swap", "0.2", "0.4"],
    // HS is hardened steel, the others are stainless.
    // https://makerparts3d.com/blogs/resources/bambu-lab-nozzle-guide
    versions: ["0.2", "0.4", "0.4 HS", "0.6 HS", "0.8 HS"],
  },
];
const diameters = ["0.2", "0.4", "0.6", "0.8"];

const pockets = (labels, name, size) =>
  labels.map((label) => ({ name: `${name} ${label}`, label, ...size }));

const hotendGroup = ({ id, group, name, width, depth, length, ...h }) => {
  const { gap, keywords, versions } = h;
  const common = {
    detail: `${width} × ${depth} × ${length} mm each`,
    keywords: [...keywords, "nozzle"],
  };
  const standing = { shape: "rectangle", width, length: depth };
  const lying = { shape: "rectangle", width, length, recess: "side" };
  return {
    id,
    name: group,
    items: [
      {
        name: `${name} tray, upright, by diameter`,
        ...common,
        ...board({
          pockets: pockets(diameters, name, standing),
          columns: 3,
          units: 5,
          gap,
        }),
      },
      {
        name: `${name} tray, upright, by diameter and steel`,
        ...common,
        keywords: [...common.keywords, "hardened", "stainless", "HS"],
        ...board({
          pockets: pockets(versions, name, standing),
          columns: 3,
          units: 5,
          gap,
        }),
      },
      {
        name: `${name} tray, upright, no labels`,
        ...common,
        ...grid({
          name,
          ...standing,
          gap,
          wall: 3,
          cells: [2, 2],
          units: 5,
        }),
      },
      {
        name: `${name} tray, lying flat`,
        ...common,
        ...board({
          pockets: pockets(diameters, name, lying),
          columns: 4,
          units: 3,
          gap,
        }),
      },
    ],
  };
};

// Only the length of these hotends is published, so they lie flat in a roomy
// 39 × 81 mm bin, one per diameter, instead of in a fitted pocket.
// us.store.bambulab.com/products/bambu-hotend-x1c and .../bambu-hotend-h2-p2s
const bins = [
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
    detail: `Lying flat, ${length} mm long`,
    keywords: ["Bambu Lab", "nozzle", ...keywords],
    ...box({
      cells: [1, 2],
      units: 4,
      label: `${short} ${diameter}`,
      stackable: true,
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
      }),
    },
  ],
};

export default {
  id: "nozzles",
  name: "3D printer nozzles",
  groups: [...hotends.map(hotendGroup), ...bins.map(binGroup), standard],
};
