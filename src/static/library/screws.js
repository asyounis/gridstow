// Library parts: bins for screws, nuts, washers, standoffs and
// inserts, with a label and picture for every size.
import { INCH, box } from "./holders.js";

// Lengths are the common ones out of what is listed at:
// - socket: fasten.it/norms/norm/din_en_iso_4762, and McMaster-Carr for M1.4
// - button: trfastenings.com, "Button Head Hexagon Socket Drive Screw"
// - countersunk: mcmaster.com, "specifications met: ISO 10642" (M2.5 to M5).
//   The M6 and M8 lengths are usual ones that the page did not confirm.
// - hex: Böllhoff data sheet "DIN 933 Stahl 8.8"
// - set screws: fasten.it/norms/norm/din_en_iso_4026
// - cheese head: mcmaster.com, thread sizes M1 and M1.2
// - Phillips: fasten.it/norms/norm/din_en_iso_7045 and .../din_en_iso_7046
// - metric wood screws: fasten.it/norms/norm/din_7997
// - inch wood screws: boltdepot.com, Phillips flat head, zinc plated, up to 3 in
// `head` is how far the head reaches past the length, in thread diameters.
// Sizes below `from` are sold but aren't in the standard.
const phillips = ["bolt", "cross", "crosshead", "plus", "PH1", "PH2"];
const screws = [
  {
    id: "socket-head",
    name: "Socket head screws",
    picture: "socket",
    standard: "ISO 4762",
    from: 1.6,
    keywords: ["bolt", "cap", "allen", "hex key", "DIN 912"],
    head: 1,
    lengths: {
      1.4: [3, 4, 5, 6],
      1.6: [3, 4, 5, 6, 8, 10],
      2: [4, 5, 6, 8, 10, 12, 16, 20],
      2.5: [5, 6, 8, 10, 12, 16, 20],
      3: [5, 6, 8, 10, 12, 14, 16, 18, 20, 25, 30, 35, 40],
      4: [8, 10, 12, 16, 20, 25, 30, 35, 40],
      5: [10, 12, 16, 20, 25, 30, 35, 40, 50],
      6: [10, 12, 16, 20, 25, 30, 35, 40, 50, 60],
      8: [16, 20, 25, 30, 35, 40, 50, 60],
    },
  },
  {
    id: "button-head",
    name: "Button head screws",
    picture: "button",
    standard: "ISO 7380",
    from: 3,
    keywords: ["bolt", "dome", "allen", "hex key"],
    head: 0.6,
    lengths: {
      2: [4, 6, 8, 10],
      2.5: [5, 6, 8, 10],
      3: [5, 6, 8, 10, 12, 16, 20, 25],
      4: [6, 8, 10, 12, 16, 20, 25, 30],
      5: [8, 10, 12, 16, 20, 25, 30],
      6: [10, 12, 16, 20, 25, 30],
      8: [16, 20, 25, 30],
    },
  },
  {
    id: "countersunk",
    name: "Countersunk screws",
    picture: "countersunk",
    standard: "ISO 10642",
    keywords: ["bolt", "flat head", "allen", "hex key", "DIN 7991"],
    head: 0,
    lengths: {
      2.5: [6, 8],
      3: [6, 8, 10, 12, 16, 20, 25, 30],
      4: [8, 10, 12, 16, 20, 25, 30],
      5: [10, 12, 16, 20, 25, 30],
      6: [12, 16, 20, 25, 30, 40],
      8: [16, 20, 25, 30, 40],
    },
  },
  {
    id: "hex-bolts",
    name: "Hex bolts",
    picture: "hexBolt",
    standard: "ISO 4017",
    keywords: ["screw", "hexagon head", "DIN 933"],
    head: 0.7,
    lengths: {
      4: [10, 12, 16, 20, 25, 30],
      5: [10, 12, 16, 20, 25, 30, 40],
      6: [12, 16, 20, 25, 30, 40, 50],
      8: [16, 20, 25, 30, 40, 50, 60],
    },
  },
  {
    id: "set-screws",
    name: "Set screws",
    picture: "setScrew",
    standard: "ISO 4026",
    keywords: ["grub", "headless", "allen", "hex key", "DIN 913"],
    head: 0,
    lengths: {
      2: [3, 4, 5],
      2.5: [3, 4, 5],
      3: [3, 4, 5, 6, 8, 10],
      4: [4, 5, 6, 8, 10],
      5: [5, 6, 8, 10],
      6: [6, 8, 10, 12],
      8: [8, 10, 12, 16],
    },
  },
  {
    id: "phillips-pan",
    name: "Phillips pan head screws",
    picture: "pan",
    standard: "ISO 7045",
    keywords: [...phillips, "machine screw", "DIN 7985"],
    head: 0.8,
    lengths: {
      2: [3, 4, 5, 6, 8, 10, 12, 16, 20],
      2.5: [3, 4, 5, 6, 8, 10, 12, 16, 20, 25],
      3: [4, 5, 6, 8, 10, 12, 16, 20, 25, 30],
      4: [5, 6, 8, 10, 12, 16, 20, 25, 30, 35, 40],
      5: [6, 8, 10, 12, 16, 20, 25, 30, 35, 40, 45],
      6: [8, 10, 12, 16, 20, 25, 30, 35, 40, 45, 50, 60],
    },
  },
  {
    id: "phillips-flat",
    name: "Phillips flat head screws",
    picture: "countersunkCross",
    standard: "ISO 7046",
    keywords: [...phillips, "machine screw", "countersunk", "DIN 965"],
    head: 0,
    lengths: {
      2: [3, 4, 5, 6, 8, 10, 12, 16, 20],
      2.5: [3, 4, 5, 6, 8, 10, 12, 16, 20, 25],
      3: [4, 5, 6, 8, 10, 12, 16, 20, 25, 30],
      4: [5, 6, 8, 10, 12, 16, 20, 25, 30, 35, 40],
      5: [6, 8, 10, 12, 16, 20, 25, 30, 35],
      6: [8, 10, 12, 16, 20, 25, 30],
    },
  },
  {
    id: "cheese-head",
    name: "Cheese head screws",
    picture: "slotted",
    standard: "slotted",
    keywords: ["bolt", "miniature", "tiny", "machine screw"],
    head: 0.7,
    lengths: {
      1: [2, 3, 4, 5, 6],
      1.2: [2, 3, 4, 5, 6],
    },
  },
];
// Low enough to reach the bottom past the label shelf, with a scooped front.
// The size buttons leave out bins that a screw can't lie flat in: a 1 × 1 is
// 39 mm across inside, and the scoop takes some of the 81 mm in a 1 × 2.
const bin = (cells, label, picture, long = 0) =>
  box({
    cells,
    sizes: [
      [1, 1],
      [1, 2],
      [2, 1],
    ].filter(
      ([width, depth]) => long <= (width > 1 ? 81 : depth > 1 ? 60 : 39),
    ),
    units: 4,
    heights: [3, 4, 6],
    label,
    picture,
    scoop: [true],
  });
// The usual size gives thick screws more room for a handful.
const cellsFor = (size, overall) =>
  overall > 60
    ? [2, 1]
    : overall > 35 || size * overall > 170
      ? [1, 2]
      : [1, 1];
const lower = (name) => name.replace(/^(?!Phillips)./, (c) => c.toLowerCase());
const screwGroup = ({
  id,
  name,
  picture,
  standard,
  from = 0,
  keywords,
  head,
  lengths,
}) => ({
  id,
  name,
  items: Object.entries(lengths)
    .sort(([a], [b]) => a - b)
    .flatMap(([size, list]) =>
      list.map((length) => {
        const label = `M${size}x${length}`;
        const overall = length + head * size;
        return {
          name: `${label} ${lower(name)}`,
          detail: `M${size} × ${length} mm${size < from ? "" : ", " + standard}`,
          keywords: [`M${size}`, `${length}mm`, ...keywords],
          ...bin(cellsFor(+size, overall), label, picture, overall),
        };
      }),
    ),
});

const woodWords = [...phillips, "chipboard", "pozidriv", "countersunk"];
const metricWood = {
  3: [10, 12, 16, 20, 25, 30, 35, 40],
  3.5: [10, 12, 16, 20, 25, 30, 35, 40, 45],
  4: [12, 16, 20, 25, 30, 35, 40, 45, 50, 60],
  4.5: [16, 20, 25, 30, 35, 40, 45, 50, 60],
  5: [16, 20, 25, 30, 35, 40, 45, 50, 60, 70],
  6: [20, 25, 30, 35, 40, 45, 50, 60, 70],
};
// Lengths in quarter inches. 2.5 is 5/8 in.
const short = [2, 2.5, 3, 4];
const inchWood = {
  4: short,
  6: [...short, 5, 6, 7, 8],
  8: [...short, 5, 6, 7, 8, 10, 12],
  10: [2, 3, 4, 5, 6, 7, 8, 9, 10, 12],
  12: [3, 4, 5, 6, 7, 8, 9, 10, 12],
};
// The body of a numbered screw is 0.060 in plus 0.013 in per number.
const inchBody = (number) => (0.06 + 0.013 * number) * INCH;
const inchLength = (quarters) => {
  const whole = Math.floor(quarters / 4);
  const part = { 0: "", 1: "1/4", 2: "1/2", 2.5: "5/8", 3: "3/4" }[
    quarters % 4
  ];
  return [whole || "", part].filter(Boolean).join("-");
};
const woodScrews = [
  {
    id: "wood-metric",
    name: "Wood screws, metric",
    items: Object.entries(metricWood)
      .sort(([a], [b]) => a - b)
      .flatMap(([size, list]) =>
        list.map((length) => ({
          name: `${size}x${length} wood screws`,
          detail: `${size} × ${length} mm, DIN 7997`,
          keywords: [`${length}mm`, ...woodWords],
          ...bin(
            cellsFor(+size, length),
            `${size}x${length}`,
            "woodScrew",
            length,
          ),
        })),
      ),
  },
  {
    id: "wood-inch",
    name: "Wood screws, inch",
    items: Object.entries(inchWood).flatMap(([number, list]) =>
      list.map((quarters) => {
        const size = `${number}x${inchLength(quarters)}`;
        const length = quarters * 6.35;
        return {
          name: `#${size} in wood screws`,
          detail: `No. ${number} × ${inchLength(quarters)} in`,
          keywords: [`${inchLength(quarters)}`, "US", ...woodWords],
          ...bin(cellsFor(inchBody(number), length), size, "woodScrew", length),
        };
      }),
    ),
  },
];

// Thread and width across the flats, from the Nut_Hex_M and Nut-HexNy-M pages
// at westfieldfasteners.co.uk and mcmaster.com for M1.2 and lock nuts.
const nuts = [
  [1, 2.5],
  [1.2, 3],
  [1.4, 3],
  [1.6, 3.2],
  [2, 4],
  [2.5, 5],
  [3, 5.5],
  [4, 7],
  [5, 8],
  [6, 10],
  [8, 13],
];
// Thread, hole and outside, from westfieldfasteners.co.uk, Washer-ISO7089-M.
const washers = [
  [1.6, 1.7, 4],
  [2, 2.2, 5],
  [2.5, 2.7, 6],
  [3, 3.2, 7],
  [4, 4.3, 9],
  [5, 5.3, 10],
  [6, 6.4, 12],
  [8, 8.4, 16],
];
// Thread and length of the CNC Kitchen range, from 3djake.com.
const inserts = [
  [1.6, 2.5],
  [2, 3],
  [2.5, 4],
  [3, 3],
  [3, 5.7],
  [4, 4],
  [4, 8.1],
  [5, 5.8],
  [5, 9.5],
  [6, 12.7],
  [8, 12.7],
];

// Hex standoffs. The length is that of the body, as they are sold, and a stud
// adds to it. Common lengths out of what is listed at:
// - openelab.io, "Hex Brass Standoff Spacer Set": M2.5 and M3
// - ebay.de/itm/385191691825 and ebay.com/itm/156287097031: M2 to M6, studs
const standoffs = {
  2: { stud: 3, lengths: [3, 5, 8, 10, 12, 15, 18, 20, 25] },
  2.5: { stud: 6, lengths: [5, 6, 8, 10, 12, 15, 18, 20, 25, 30] },
  3: { stud: 6, lengths: [5, 6, 8, 10, 12, 15, 18, 20, 25, 30, 40] },
  4: { stud: 6, lengths: [5, 10, 15, 20, 25, 30, 40, 50, 60] },
  5: { stud: 7, lengths: [10, 15, 20, 25, 30, 35, 40, 50, 60] },
  6: { stud: 8, lengths: [10, 15, 20, 25, 30, 35, 40, 50, 60] },
};
const standoffSizes = Object.entries(standoffs).sort(([a], [b]) => a - b);
const standoffWords = ["spacer", "pillar", "hex", "PCB", "post", "brass"];
const standoffGroup = (id, name, picture, hasStud, words) => ({
  id,
  name,
  items: standoffSizes.flatMap(([size, { stud, lengths }]) =>
    lengths.map((length) => {
      const label = `M${size}x${length}` + (hasStud ? `+${stud}` : "");
      const overall = length + (hasStud ? stud : 0);
      return {
        name: `${label} standoffs`,
        detail:
          `M${size} × ${length} mm` +
          (hasStud ? `, ${stud} mm stud` : ", hole at both ends"),
        keywords: [`M${size}`, `M${size}x${length}`, `${length}mm`].concat(
          standoffWords,
          words,
        ),
        // The body is about twice as wide as its thread.
        ...bin(cellsFor(1.5 * size, overall), label, picture, overall),
      };
    }),
  ),
});

// One box for the usual lengths of a size, each with its own label.
const mixes = {
  2: [6, 8, 10, 12],
  2.5: [6, 8, 10, 12],
  3: [8, 12, 16, 20],
  4: [10, 12, 16, 20],
  5: [10, 16, 20, 25],
  6: [12, 16, 20, 30],
};
const divided = (name, size, list, picture, keywords) => ({
  name,
  detail: list.join(", ") + " mm",
  keywords: ["mixed", "assorted", "divided", "sorting", ...keywords],
  ...box({
    cells: [4, 1],
    sizes: [
      [4, 1],
      [2, 1],
      [4, 2],
    ],
    units: 4,
    heights: [3, 4, 6],
    label: list.map((n) => `M${size}x${n}`).join("|"),
    picture,
    scoop: [true],
    compartments: { "4,1": [4, 1], "2,1": [4, 1], "4,2": [4, 1] },
  }),
});
const mixed = ["socket-head", "button-head", "phillips-pan"].flatMap((id) => {
  const { name, picture, lengths, keywords } = screws.find((s) => s.id === id);
  return Object.entries(mixes)
    .filter(([size, list]) => list.every((n) => lengths[size]?.includes(n)))
    .sort(([a], [b]) => a - b)
    .map(([size, list]) =>
      divided(
        `M${size} ${lower(name)}, ${list.length} lengths`,
        size,
        list,
        picture,
        keywords,
      ),
    );
});

const standoffMixes = {
  2: [5, 8, 10, 15],
  2.5: [6, 10, 15, 20],
  3: [6, 10, 15, 20],
};
const mixedStandoffs = standoffSizes.map(([size]) => {
  const list = standoffMixes[size] ?? [10, 15, 20, 25];
  return divided(
    `M${size} standoffs, 4 lengths`,
    size,
    list,
    "standoff",
    standoffWords,
  );
});

export default {
  id: "screws",
  name: "Screws and small parts",
  groups: [
    ...screws.map(screwGroup),
    ...woodScrews,
    {
      id: "mixed",
      name: "Mixed lengths",
      items: [...mixed, ...mixedStandoffs],
    },
    {
      id: "nuts",
      name: "Nuts",
      items: [
        ...nuts.map(([size, flats]) => ({
          name: `M${size} hex nuts`,
          detail: `${flats} mm across flats${size < 1.6 ? "" : ", ISO 4032"}`,
          keywords: ["hexagon", "DIN 934"],
          ...bin([1, 1], `M${size}`, "nut"),
        })),
        ...nuts
          .filter(([size]) => size >= 3)
          .map(([size, flats]) => ({
            name: `M${size} lock nuts`,
            detail: `${flats} mm across flats, DIN 985`,
            keywords: ["locknut", "nyloc", "nylon", "hexagon"],
            ...bin([1, 1], `M${size}`, "lockNut"),
          })),
      ],
    },
    {
      id: "washers",
      name: "Washers",
      items: washers.map(([size, hole, outside]) => ({
        name: `M${size} washers`,
        detail: `${hole} mm hole, ${outside} mm outside, ISO 7089`,
        keywords: ["flat", "plain", "DIN 125"],
        ...bin([1, 1], `M${size}`, "washer"),
      })),
    },
    standoffGroup(
      "standoffs",
      "Standoffs, female to female",
      "standoff",
      false,
      ["F-F", "female-female", "internal"],
    ),
    standoffGroup(
      "standoffs-stud",
      "Standoffs, male to female",
      "standoffStud",
      true,
      ["M-F", "male-female", "stud", "external"],
    ),
    {
      id: "heat-set-inserts",
      name: "Heat-set inserts",
      items: inserts.map(([size, length]) => ({
        name: `M${size}x${length} heat-set inserts`,
        detail: `M${size} × ${length} mm`,
        keywords: [`M${size}`, "threaded", "brass", "melt-in", "CNC Kitchen"],
        ...bin([1, 1], `M${size}x${length}`, "insert"),
      })),
    },
  ],
};
