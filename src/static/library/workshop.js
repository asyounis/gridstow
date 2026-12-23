import { bins, board, box, frontCutout, grid, small } from "./holders.js";

const INCH = 25.4;
const inches = (fraction) => {
  const [top, bottom = 1] = fraction.split("/").map(Number);
  return (top / bottom) * INCH;
};

// A hex key is as wide across the flats as its size says.
const hexKeys = [
  [
    "Metric hex key holder",
    "1.5 to 10 mm",
    ["1.5", "2", "2.5", "3", "4", "5", "6", "8", "10"].map((n) => [n, +n]),
  ],
  [
    "Inch hex key holder",
    "1/16 to 3/8 inch",
    ["1/16", "5/64", "3/32", "1/8", "5/32", "3/16", "1/4", "5/16", "3/8"].map(
      (n) => [n, inches(n)],
    ),
  ],
].map(([name, detail, sizes]) => ({
  name,
  detail,
  keywords: ["Allen", "Inbus", "L key", "wrench", "upright"],
  ...board({
    columns: 3,
    units: 5,
    // Room for the short arms, which point to the back.
    wall: 6,
    pockets: sizes.map(([label, width]) => ({
      name: `Hex key ${label}`,
      label,
      shape: "hexagon",
      width,
    })),
  }),
}));

// Straight shanks are as thick as their size says. The walls leave room for
// heads wider than the shank.
const shanks = [
  [
    "Rotary bit holder, 1/8 inch",
    '1/8"',
    3.175,
    8,
    3,
    "Dremel, burr, engraving, end mill, 3.175",
  ],
  [
    "Rotary bit holder, 3/32 inch",
    '3/32"',
    2.38,
    8,
    3,
    "Dremel, burr, dental, 2.35",
  ],
  [
    "Router bit holder, 1/4 inch",
    '1/4"',
    6.35,
    16,
    4,
    "router, end mill, cutter",
  ],
  ["Router bit holder, 1/2 inch", '1/2"', 12.7, 22, 5, "router, cutter"],
  ["Router bit holder, 8 mm", "8 mm", 8, 16, 4, "router, cutter"],
  ["End mill holder, 6 mm", "6 mm", 6, 6, 4, "CNC, cutter, router"],
].flatMap(([name, label, width, wall, units, words]) =>
  [
    ["small", [2, 1]],
    ["large", [3, 2]],
  ].map(([size, cells]) => ({
    name: `${name}, ${size}`,
    detail: `${width} mm shank`,
    keywords: ["shank", "collet", ...words.split(", ")],
    ...grid({
      name: label,
      label,
      shape: "circle",
      width,
      wall,
      // The next tray has the other half.
      edge: Math.max(2, wall / 2),
      cells,
      units,
    }),
  })),
);
// Largest diameter and length: littlemachineshop.com, "ER Collet Dimensions"
const collets = [
  ["ER11", 11.5, 18, 3, [2, 1]],
  ["ER16", 17, 27.5, 4, [2, 1]],
  ["ER20", 21, 31.5, 4, [2, 2]],
  ["ER25", 26, 34, 4, [3, 2]],
  ["ER32", 33, 40, 5, [3, 2]],
  ["ER40", 41, 46, 5, [3, 3]],
].map(([name, width, long, units, cells]) => ({
  name: name + " collet holder",
  detail: `${width} mm wide, ${long} mm long`,
  keywords: ["CNC", "mill", "spindle", "router", "chuck"],
  ...grid({
    name,
    label: name,
    shape: "circle",
    width,
    gap: 0.4,
    wall: 2.5,
    cells,
    units,
  }),
}));
// Shanks wider than the usual 1/4 inch bits.
const hexShanks = [
  ["5/16 inch hex bit holder", '5/16"', 7.94, "8 mm, impact, insert"],
  ["3/8 inch hex shank holder", '3/8"', 9.53, "drill, hole saw, step drill"],
  [
    "7/16 inch hex shank holder",
    '7/16"',
    11.11,
    "impact wrench, auger, quick change",
  ],
].map(([name, label, width, words]) => ({
  name,
  detail: `${width} mm across the flats`,
  keywords: words.split(", "),
  ...grid({
    name: label,
    label,
    shape: "hexagon",
    width,
    wall: 5,
    cells: [2, 1],
    units: 4,
  }),
}));

// Combination wrenches stand on edge, one per compartment, so the exact shape
// of the heads doesn't matter. A 19 mm one is 230 mm long and its ring is 14 mm
// thick: Hoffmann, DIN 3113 A.
const wrenches = [
  [
    "Metric wrench organizer, 8–19 mm",
    [8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
    [6, 6],
  ],
  ["Metric wrench organizer, 6–13 mm", [6, 7, 8, 9, 10, 11, 12, 13], [4, 5]],
  [
    "Inch wrench organizer, 1/4–3/4",
    ["1/4", "5/16", "3/8", "7/16", "1/2", "9/16", "5/8", "11/16", "3/4"],
    [6, 6],
  ],
  [
    "Inch wrench organizer, 1/4–1/2",
    ["1/4", "5/16", "3/8", "7/16", "1/2"],
    [3, 5],
  ],
].map(([name, sizes, cells]) => ({
  name,
  detail: `Up to ${cells[1] === 6 ? 245 : 205} mm long, on edge`,
  keywords: ["spanner", "combination", "open end", "ring", "holder", "rack"],
  ...box({
    cells,
    units: 6,
    heights: [4, 6],
    label: sizes.join("|"),
    compartments: { [cells.join()]: [sizes.length, 1] },
    ...frontCutout,
  }),
}));

const long = [
  [2, 5],
  [1, 5],
  [2, 6],
];

export default {
  id: "workshop",
  name: "Workshop",
  groups: [
    { id: "hex-keys", name: "Hex keys", items: hexKeys },
    { id: "wrenches", name: "Wrenches", items: wrenches },
    { id: "shanks", name: "Rotary and router bits", items: shanks },
    { id: "hex-shanks", name: "Hex shanks", items: hexShanks },
    { id: "collets", name: "ER collets", items: collets },
    {
      id: "blades",
      name: "Knives and blades",
      items: [
        {
          // Stanley 1992B: 62 × 19 × 0.65 mm
          name: "Utility blade tray",
          detail: "62 × 19 mm blades, lying flat",
          keywords: ["Stanley", "trapezoid", "knife", "razor", "box cutter"],
          ...board({
            columns: 2,
            units: 2,
            stackDepth: 7.25,
            pockets: [
              {
                name: "Utility blades",
                label: "Blades",
                shape: "rectangle",
                width: 62,
                length: 19,
                gap: 0.6,
                recess: "front",
              },
            ],
          }),
        },
        ...bins([
          [
            "Snap-off blade bin",
            "Blades",
            "9, 18 and 25 mm, up to 120 mm long",
            "Olfa, cutter, knife",
            [
              [1, 3],
              [2, 3],
            ],
          ],
          [
            "Utility knife bin",
            "Knives",
            "Up to 205 mm in 5 cells",
            "box cutter, Stanley, Olfa",
            long,
            frontCutout,
          ],
          [
            "Hobby knife bin",
            "Knives",
            "Up to 160 mm in 4 cells",
            "X-Acto, scalpel, craft",
            [
              [1, 4],
              [2, 4],
            ],
            frontCutout,
          ],
        ]),
      ],
    },
    {
      id: "hand-tools",
      name: "Measuring and hand tools",
      items: bins([
        // Mitutoyo 500-196-30: 233 mm overall.
        [
          "Caliper bin",
          "Calipers",
          "150 mm (6 in) calipers",
          "vernier, digital, Mitutoyo, measuring",
          [[2, 6]],
          frontCutout,
        ],
        [
          "Tape measure bin",
          "Tape measure",
          "Up to 80 mm across",
          "ruler, measuring",
          [
            [2, 2],
            [2, 3],
            [3, 3],
          ],
          { units: 6 },
        ],
        [
          "Screwdriver tray",
          "Screwdrivers",
          "Up to 245 mm in 6 cells",
          "Phillips, slotted, Torx, precision",
          long,
          frontCutout,
        ],
        [
          "Pliers bin",
          "Pliers",
          "Up to 205 mm in 5 cells",
          "cutters, needle nose, strippers",
          [
            [2, 5],
            [3, 5],
            [2, 6],
          ],
          { units: 6, ...frontCutout },
        ],
        [
          "File bin",
          "Files",
          "Up to 245 mm in 6 cells",
          "needle files, rasp",
          long,
          frontCutout,
        ],
        [
          "Carpenter pencil bin",
          "Pencils",
          "Up to 205 mm in 5 cells",
          "marking, scribe",
          [
            [1, 5],
            [2, 5],
          ],
          frontCutout,
        ],
      ]),
    },
    {
      id: "supplies",
      name: "Fixings and supplies",
      items: bins([
        [
          "Zip tie bin",
          "Zip ties",
          "Up to 205 mm in 5 cells",
          "cable tie",
          [
            [1, 5],
            [2, 5],
            [1, 3],
          ],
        ],
        [
          "Nail bin",
          "Nails",
          "Any size",
          "brad, pin",
          small,
          { scoop: [true] },
        ],
        [
          "Wall plug bin",
          "Plugs",
          "Any size",
          "anchor, dowel, drywall, Fischer",
          small,
          { scoop: [true] },
        ],
        [
          "Hook bin",
          "Hooks",
          "Any size",
          "screw hook, eye bolt",
          small,
          { scoop: [true] },
        ],
        [
          "Wood dowel bin",
          "Dowels",
          "Up to 80 mm in 2 cells",
          "pin, joint",
          small,
          { scoop: [true] },
        ],
        [
          "Sandpaper disc bin",
          "Sandpaper",
          "Discs up to 125 mm",
          "abrasive, sanding",
          [[4, 4]],
          { units: 6 },
        ],
      ]),
    },
  ],
};
