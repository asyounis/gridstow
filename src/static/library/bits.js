import { bins, board, grid, sloped } from "./holders.js";

const INCH = 25.4;
const inches = (fraction) => {
  const [top, bottom = 1] = fraction.split("/").map(Number);
  return (top / bottom) * INCH;
};

// Hex bits: ISO 1173 1/4" drive is 6.35 mm across flats. The 4 mm drive is
// 28 mm long: wihatools.com, System 4 MicroBits.
const bits = [
  ["1/4 inch bit holder, small", 6.35, 25, [1, 1], 3, '1/4"'],
  ["1/4 inch bit holder, large", 6.35, 25, [3, 2], 3, '1/4" bits'],
  ["Long 1/4 inch bit holder", 6.35, 50, [2, 1], 5, '1/4" bits'],
  ["Precision bit holder", 4, 28, [2, 1], 3, "4 mm bits"],
].map(([name, width, long, cells, units, label]) => ({
  name,
  detail: `${width} mm hex, ${long} mm long`,
  keywords: [
    "screwdriver",
    "driver",
    "Phillips",
    "Torx",
    "hex",
    "insert",
  ].concat(width === 4 ? ["micro", "electronics", "4mm"] : ["impact", "PH2"]),
  ...grid({ name, label, shape: "hexagon", width, wall: 2.5, cells, units }),
}));

const range = (from, to, step) =>
  Array.from({ length: (to - from) / step + 1 }, (_, i) => from + i * step);
const lowest = (n, d) => (n % 2 ? `${n}/${d}` : lowest(n / 2, d / 2));
const metricDrill = (d) => [String(d), d];
const inchDrill = (d) => (n) => {
  const label = lowest(n, d);
  return [label, inches(label)];
};
// Flutes are only 9 to 14 diameters long (Wikipedia, Drill bit sizes), so thin
// drills are short and get shallower holes.
const drills = [
  [
    "Drill bit holder, 1–10 mm",
    "1 to 10 mm by 0.5",
    range(1, 10, 0.5).map(metricDrill),
    3,
    5,
  ],
  [
    "Drill bit holder, 1–6 mm",
    "1 to 6 mm by 0.5",
    range(1, 6, 0.5).map(metricDrill),
    2,
    4,
  ],
  [
    "Inch drill bit holder, 1/16–1/2",
    "1/16 to 1/2 inch by 1/32",
    range(2, 16, 1).map(inchDrill(32)),
    3,
    5,
  ],
  [
    "Inch drill bit holder, 1/16–1/2 by 64ths",
    "1/16 to 1/2 inch by 1/64",
    range(4, 32, 1).map(inchDrill(64)),
    4,
    5,
  ],
].map(([name, detail, sizes, columns, units]) => ({
  name,
  detail,
  keywords: ["twist drill", "HSS", "jobber", "index"],
  ...board({
    columns,
    units,
    pockets: sizes.map(([label, d]) => ({
      name: `Drill ${label}`,
      label,
      shape: "circle",
      // The app needs an outline of at least 1 mm².
      width: Math.max(d, 1.2),
      depth: Math.min(7 * units - 6.75, 10 + 4 * d),
    })),
  }),
}));

// ISO 2725-1:2017 tables 1 to 3, the larger of the maximum outside diameters at
// the two ends, so a socket fits either way up. [largest size, diameter]
const drives = {
  "1/4": {
    units: 3,
    limits: [
      [8, 12.5],
      [9, 13.5],
      [10, 14.7],
      [11, 16],
      [12, 17.2],
      [13, 18.5],
      [14, 19.7],
    ],
    metric: [4, 4.5, 5, 5.5, ...range(6, 14, 1)],
    inch: [
      "5/32",
      "3/16",
      "7/32",
      "1/4",
      "9/32",
      "5/16",
      "11/32",
      "3/8",
      "7/16",
      "1/2",
    ],
    columns: 3,
  },
  "3/8": {
    units: 4,
    limits: [
      [13, 20],
      [17, 24],
      [18, 24.7],
      [19, 26],
      [20, 27.8],
    ],
    metric: range(8, 19, 1),
    inch: ["1/4", "5/16", "3/8", "7/16", "1/2", "9/16", "5/8", "11/16", "3/4"],
    columns: 4,
  },
  "1/2": {
    units: 4,
    limits: [
      [15, 24],
      [18, 25.5],
      [19, 26.7],
      [20, 28],
      [21, 29.2],
      [22, 30.5],
      [24, 33],
    ],
    metric: [...range(10, 19, 1), 21, 22, 24],
    inch: [
      "3/8",
      "7/16",
      "1/2",
      "9/16",
      "5/8",
      "11/16",
      "3/4",
      "13/16",
      "7/8",
      "15/16",
    ],
    columns: 4,
  },
};
// ISO 2725-2:2015, impact sockets. The 1/2 inch table isn't public, so those get
// bins.
const impactDrives = {
  "1/4": {
    units: 3,
    limits: [
      [4, 7.8],
      [5, 9.1],
      [5.5, 9.7],
      [6, 10.3],
      [7, 11.6],
      [8, 12.8],
      [9, 14.1],
      [10, 15.3],
      [11, 16.6],
      [12, 17.8],
      [13, 19.1],
      [14, 20.4],
    ],
    metric: [4, 5, 5.5, ...range(6, 14, 1)],
    inch: [
      "3/16",
      "7/32",
      "1/4",
      "9/32",
      "5/16",
      "11/32",
      "3/8",
      "7/16",
      "1/2",
    ],
    columns: 3,
  },
  "3/8": {
    units: 4,
    limits: [
      [12, 20],
      [19, 28],
      [24, 34],
    ],
    metric: range(7, 19, 1),
    inch: ["5/16", "3/8", "7/16", "1/2", "9/16", "5/8", "11/16", "3/4"],
    columns: 4,
  },
};
// The standard has no inch sizes. They use the next metric size up.
const outside = (limits, size) => limits.find(([most]) => size <= most)[1];
const sockets = (system, title, unit, toSize, from = drives) =>
  Object.entries(from).map(([drive, { units, limits, columns, ...sets }]) => {
    const sizes = sets[system];
    return {
      name: `${title} socket holder, ${drive} inch drive`,
      detail: `${sizes[0]} to ${sizes.at(-1)} ${unit}`,
      keywords: ["ratchet", "wrench", "nut", system === "inch" ? "SAE" : "mm"],
      ...board({
        columns,
        units,
        wall: 2.2,
        pockets: sizes.map((size) => ({
          name: `Socket ${size} ${unit}`,
          label: String(size),
          shape: "circle",
          width: outside(limits, toSize(size)),
        })),
      }),
    };
  });

// Sizes face the front, for tall drawers and shelves.
const common = {
  "Angled bit holder, common types": [
    ["PH1", "PH2", "PH3", "PZ1", "PZ2"],
    ["T10", "T15", "T20", "T25", "T30"],
    ["H3", "H4", "H5", "H6", "SL5"],
  ],
  "Angled Torx bit holder": [
    ["T6", "T7", "T8", "T9", "T10"],
    ["T15", "T20", "T25", "T27", "T30"],
  ],
  "Angled hex bit holder": [
    ["H1.5", "H2", "H2.5", "H3"],
    ["H4", "H5", "H6", "H8"],
  ],
};
const angledBits = Object.entries(common).map(([name, rows]) => ({
  name,
  detail: "6.35 mm hex, 25 mm long",
  keywords: ["screwdriver", "driver", "insert", "tilted", "sloped", '1/4"'],
  ...sloped({
    rows: rows.length,
    depth: 14,
    holes: rows.flat().map((text) => ({ text, shape: "hexagon", width: 6.35 })),
  }),
}));
const angledSockets = [
  ["metric", "Metric", "mm", Number],
  ["inch", "Inch", "inch", inches],
].flatMap(([system, title, unit, toSize]) =>
  Object.entries(drives).map(([drive, { limits, ...sets }]) => {
    const sizes = sets[system];
    return {
      name: `Angled ${title.toLowerCase()} socket holder, ${drive} inch drive`,
      detail: `${sizes[0]} to ${sizes.at(-1)} ${unit}`,
      keywords: [
        "ratchet",
        "tilted",
        "sloped",
        system === "inch" ? "SAE" : "mm",
      ],
      ...sloped({
        rows: 2,
        depth: drive === "1/4" ? 13 : 16,
        holes: sizes.map((size) => ({
          text: String(size),
          shape: "circle",
          width: outside(limits, toSize(size)),
        })),
      }),
    };
  }),
);
const impactBins = [
  ["1/2 inch impact socket bin", '1/2"'],
  ["3/4 inch impact socket bin", '3/4"'],
];

export default {
  id: "bits",
  name: "Bits and sockets",
  groups: [
    { id: "screwdriver-bits", name: "Screwdriver bits", items: bits },
    {
      id: "angled",
      name: "Angled holders",
      items: [...angledBits, ...angledSockets],
    },
    { id: "drill-bits", name: "Drill bits", items: drills },
    {
      id: "metric-sockets",
      name: "Metric sockets",
      items: sockets("metric", "Metric", "mm", Number),
    },
    {
      id: "inch-sockets",
      name: "Inch sockets",
      items: sockets("inch", "Inch", "inch", inches),
    },
    {
      id: "impact-sockets",
      name: "Impact sockets",
      items: [
        ...sockets("metric", "Metric impact", "mm", Number, impactDrives),
        ...sockets("inch", "Inch impact", "inch", inches, impactDrives),
        ...bins(
          impactBins.map(([name, label]) => [
            name,
            "Impact " + label,
            "Any size, standing or lying",
            "ratchet, wrench, nut",
            [
              [2, 4],
              [2, 3],
              [3, 4],
            ],
            { units: 6 },
          ]),
        ),
      ],
    },
  ],
};
