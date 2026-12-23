import { box } from "./holders.js";

// Lengths are the common ones out of what is listed at:
// - socket: fasten.it/norms/norm/din_en_iso_4762, and McMaster-Carr for M1.4
// - button: trfastenings.com, "Button Head Hexagon Socket Drive Screw"
// - countersunk: mcmaster.com, "specifications met: ISO 10642" (M2.5 to M5).
//   The M6 and M8 lengths are usual ones that the page did not confirm.
// - hex: Böllhoff data sheet "DIN 933 Stahl 8.8"
// - set screws: fasten.it/norms/norm/din_en_iso_4026
// - cheese head: mcmaster.com, thread sizes M1 and M1.2
// `head` is how far the head reaches past the length, in thread diameters.
// Sizes below `from` are sold but aren't in the standard.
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
// Low enough to reach the bottom past the label shelf.
// Every bin comes in three sizes, except that a 1 × 1 is 39 mm across inside.
const bin = (cells, label, picture, long = 0) =>
  box({
    cells,
    sizes: [...(long > 39 ? [] : [[1, 1]]), [1, 2], [2, 1]],
    units: 4,
    label,
    picture,
    scoop: true,
    stackable: true,
  });
// The usual size gives thick screws more room for a handful.
const cellsFor = (size, overall) =>
  overall > 35 || size * overall > 170 ? [1, 2] : [1, 1];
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
          name: `${label} ${name.toLowerCase()}`,
          detail: `M${size} × ${length} mm${size < from ? "" : ", " + standard}`,
          keywords: [`M${size}`, `${length}mm`, ...keywords],
          ...bin(cellsFor(+size, overall), label, picture, overall),
        };
      }),
    ),
});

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

export default {
  id: "screws",
  name: "Screws and small parts",
  groups: [
    ...screws.map(screwGroup),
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
