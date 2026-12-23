// Library parts: 3D printer nozzles, hotends and tools.
import {
  bins as openBins,
  board,
  box,
  frontCutout,
  grid,
  small,
} from "./holders.js";

const diameters = ["0.2", "0.4", "0.6", "0.8"];

const pockets = (labels, name, size) =>
  labels.map((label) => ({ name: `${name} ${label}`, label, ...size }));

// Bambu Lab publishes at most the length of its hotends, so they lie flat in a
// roomy 39 × 81 mm bin, one per diameter, instead of in a fitted pocket.
// us.store.bambulab.com/products/bambu-hotend-x1c and .../bambu-hotend-h2-p2s
// Which printer takes which: makerparts3d.com/blogs/resources/bambu-lab-nozzle-guide
// H3C: west3d.com/products/bambu-high-flow-hotend-for-bambu-h3c-3d-printer
const bins = [
  {
    id: "a1",
    group: "A1 series and A2L",
    short: "A1/A2L",
    keywords: ["A1", "A2L", "A1 mini", "quick swap"],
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
    group: "H2 series, P2S and X2D",
    short: "H2/P2S/X2D",
    label: "H2/P2S",
    length: 49.2,
    keywords: ["H2", "P2S", "X2D", "H2D", "H2D Pro", "H2S", "H2C left"],
  },
  {
    id: "h2c",
    group: "H2C Vortek",
    short: "H2C Vortek",
    label: "Vortek",
    keywords: ["induction", "right"],
  },
  {
    id: "h3",
    group: "H3C and P3C",
    short: "H3C/P3C",
    length: 49.2,
    keywords: ["H3", "H3C", "P3C"],
  },
];
const binGroup = ({ id, group, short, label = short, length, keywords }) => ({
  id,
  name: group,
  items: diameters.map((diameter) => ({
    name: `${short} hotend bin, ${diameter} mm`,
    detail: length ? `Lying flat, ${length} mm long` : "Lying flat, roomy",
    keywords: ["Bambu Lab", "nozzle", ...keywords],
    ...box({
      cells: [1, 2],
      units: 4,
      label: `${label} ${diameter}`,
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
      name: "M6 nozzle tray, upright, one size",
      ...m6,
      ...grid({
        name: "M6 nozzle",
        label: "M6",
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

// The keys and pin that come with X1, P1, A1 and H2 printers. Bambu Lab doesn't
// publish sizes for the rest, so those get bins.
// wiki.bambulab.com/en/x1/manual/acc-in-the-box, .../a1/..., .../h2/...
const bambu = {
  id: "bambu-tools",
  name: "Bambu Lab tools",
  items: [
    {
      name: "Bambu hex key holder",
      detail: "The H1.5 and H2.0 keys",
      keywords: ["Bambu Lab", "Allen", "A1", "P1S", "X1C", "H2D"],
      ...board({
        columns: 1,
        units: 4,
        wall: 6,
        pockets: [1.5, 2].map((size) => ({
          name: `Hex key ${size}`,
          label: size.toFixed(1),
          shape: "hexagon",
          width: size,
        })),
      }),
    },
    ...openBins(
      [
        [
          "Bambu scraper bin",
          "Scraper",
          "Blade and printed grip",
          "plate",
          [
            [2, 4],
            [2, 3],
            [2, 5],
          ],
        ],
        [
          "Bambu unclogging tool bin",
          "Unclog",
          "Pins and needles",
          "cleaning, nozzle, clog",
          [
            [1, 3],
            [1, 2],
          ],
        ],
        [
          "Bambu grease and oil bin",
          "Grease",
          "Lubricants and thermal grease",
          "maintenance, lubricant",
          [
            [1, 3],
            [2, 2],
            [1, 2],
          ],
        ],
        [
          "Bambu spare parts bin",
          "Spares",
          "Cutters, wipers, socks and screws",
          "filament cutter, silicone sock, wiper",
          [
            [2, 2],
            [1, 2],
            [2, 3],
          ],
        ],
        [
          "PTFE tube bin",
          "PTFE",
          "Short tubes and fittings",
          "AMS, coupler, bowden",
          [
            [2, 3],
            [3, 3],
          ],
        ],
      ].map(([name, label, detail, words, ...rest]) => [
        name,
        label,
        detail,
        words + ", Bambu Lab, A1, P1S, X1C, H2D",
        ...rest,
      ]),
    ),
  ],
};
const tools = {
  id: "printing-tools",
  name: "Printing tools",
  items: openBins([
    [
      "Scraper bin",
      "Scrapers",
      "Up to 205 mm in 5 cells",
      "spatula, removal",
      [
        [2, 5],
        [2, 4],
        [2, 6],
      ],
      frontCutout,
    ],
    [
      "Flush cutter bin",
      "Cutters",
      "Up to 160 mm in 4 cells",
      "snips, nippers, side cutters",
      [
        [2, 4],
        [2, 5],
      ],
      frontCutout,
    ],
    [
      "Glue stick bin",
      "Glue",
      "Sticks up to 120 mm",
      "adhesion, PVA, bed",
      [
        [1, 3],
        [2, 3],
      ],
    ],
    [
      "Nozzle brush bin",
      "Brushes",
      "Up to 205 mm in 5 cells",
      "brass, cleaning, wire",
      [
        [1, 5],
        [2, 5],
        [1, 4],
      ],
      frontCutout,
    ],
    [
      "Nozzle needle bin",
      "Needles",
      "Cleaning needles up to 120 mm",
      "clog, unclog, acupuncture",
      [
        [1, 3],
        [1, 2],
      ],
    ],
    [
      "Deburring tool bin",
      "Deburr",
      "Up to 160 mm in 4 cells",
      "blade, edge",
      [
        [1, 4],
        [2, 4],
      ],
      frontCutout,
    ],
    [
      "Desiccant bin",
      "Desiccant",
      "Silica gel bags",
      "dry, silica, moisture",
      [
        [2, 2],
        [2, 3],
        [3, 3],
      ],
    ],
    [
      "Filament clip bin",
      "Clips",
      "Any size",
      "spool",
      small,
      { scoop: [true] },
    ],
    [
      "Filament sample bin",
      "Samples",
      "Swatches up to 80 mm",
      "swatch, color card",
      [
        [2, 1],
        [2, 2],
      ],
      { units: 6 },
    ],
  ]),
};

export default {
  id: "nozzles",
  name: "3D printing",
  groups: [...bins.map(binGroup), standard, bambu, tools],
};
