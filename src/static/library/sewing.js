// Library parts: bobbins and sewing supplies.
import { bins, frontCutout, grid, scooped, small } from "./holders.js";

// Diameter and width. L and M: Coats bobbin catalog. Class 15: WAWAK bobbin
// size chart, 13/16 × 7/16 in.
const bobbins = [
  ["Class 15", "15", 20.7, 11.2, ["A style", "15J", "household"]],
  ["L style", "L", 20.95, 9.3, ["embroidery"]],
  ["M style", "M", 25.15, 11.2, ["longarm", "quilting"]],
].flatMap(([name, label, across, thick, keywords]) =>
  [
    ["small", [2, 1]],
    ["large", [3, 2]],
  ].map(([size, cells]) => ({
    name: `${name} bobbin holder, ${size}`,
    detail: `${across} × ${thick} mm each, on edge`,
    keywords: ["sewing machine", "thread", ...keywords],
    ...grid({
      name: "Bobbin",
      label: "Bobbins " + label,
      shape: "rectangle",
      width: thick,
      length: across,
      gap: 0.5,
      wall: 2.5,
      cells,
      units: 3,
      depth: 11,
    }),
  })),
);

export default {
  id: "sewing",
  name: "Sewing",
  groups: [
    { id: "bobbins", name: "Bobbins", items: bobbins },
    {
      id: "notions",
      name: "Sewing supplies",
      items: bins([
        [
          "Thread spool bin",
          "Thread",
          "Spools standing or lying",
          "cotton, polyester",
          [
            [2, 3],
            [2, 2],
            [3, 3],
          ],
          { units: 6 },
        ],
        [
          "Sewing needle bin",
          "Needles",
          "Cards and cases",
          "machine, hand",
          small,
          scooped,
        ],
        [
          "Sewing pin bin",
          "Pins",
          "Straight and safety pins",
          "quilting",
          small,
          scooped,
        ],
        ["Button bin", "Buttons", "Any size", "shirt, coat", small, scooped],
        [
          "Snap and hook bin",
          "Snaps",
          "Snaps, hooks and eyes",
          "fastener",
          small,
          scooped,
        ],
        [
          "Zipper bin",
          "Zippers",
          "Rolled or folded",
          "fastener",
          [
            [2, 3],
            [2, 2],
            [3, 3],
          ],
        ],
        [
          "Sewing scissors bin",
          "Scissors",
          "Up to 245 mm in 6 cells",
          "shears, fabric, snips",
          [
            [2, 6],
            [2, 5],
            [2, 4],
          ],
          frontCutout,
        ],
      ]),
    },
  ],
};
