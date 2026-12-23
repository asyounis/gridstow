// Library parts: pens, markers, notes and office supplies.
import { bins, frontCutout, grid, scooped, small } from "./holders.js";

// Pilot G2: 11 mm, unsharpen.com/pen/pilot-g2-gel. Sharpie Fine Point: 13.1 mm,
// stationerytimes.com/guides/sharpie-fine-point
const upright = [
  ["Pen holder", "Pens", 11, "Pilot G2, ballpoint, gel, pencil"],
  ["Marker holder", "Markers", 13.1, "Sharpie, felt tip, permanent"],
].flatMap(([name, label, width, words]) =>
  [
    ["small", [1, 1]],
    ["medium", [2, 1]],
    ["large", [2, 2]],
  ].map(([size, cells]) => ({
    name: `${name}, ${size}`,
    detail: `Up to ${width} mm thick`,
    keywords: ["upright", "cup", ...words.split(", ")],
    ...grid({
      name: label,
      label,
      shape: "circle",
      width,
      gap: 0.5,
      wall: 2.2,
      cells,
      units: 7,
    }),
  })),
);
const pens = [
  [1, 4],
  [2, 4],
  [1, 5],
];

export default {
  id: "desk",
  name: "Desk",
  groups: [
    {
      id: "pens",
      name: "Pens and markers",
      items: [
        ...upright,
        ...bins(
          [
            [
              "Pen tray",
              "Pens",
              "Up to 160 mm in 4 cells",
              "ballpoint, gel, lying",
              pens,
            ],
            [
              "Pencil tray",
              "Pencils",
              "Up to 205 mm in 5 cells",
              "colored, crayon, lying",
              [
                [1, 5],
                [2, 5],
              ],
            ],
            [
              "Marker tray",
              "Markers",
              "Up to 160 mm in 4 cells",
              "Sharpie, whiteboard, dry erase, Expo, lying",
              pens,
            ],
            [
              "Highlighter tray",
              "Highlighters",
              "Up to 160 mm in 4 cells",
              "text marker, lying",
              pens,
            ],
            [
              "Ruler tray",
              "Rulers",
              "Up to 205 mm in 5 cells",
              "scale, straightedge",
              [
                [1, 5],
                [2, 5],
                [1, 6],
              ],
            ],
          ],
          frontCutout,
        ),
      ],
    },
    {
      id: "paper",
      name: "Notes and cards",
      items: [
        ...bins(
          [
            // Post-it sizes: 3m.com
            [
              "Sticky note box, 76 × 76",
              "Notes",
              "76 × 76 mm (3 × 3 in) pads",
              "post-it, memo",
              [[2, 2]],
            ],
            [
              "Sticky note box, 38 × 51",
              "Notes",
              "38 × 51 mm (1.5 × 2 in) pads",
              "post-it, memo, small",
              [
                [1, 2],
                [2, 2],
              ],
            ],
            [
              "Sticky note box, 76 × 127",
              "Notes",
              "76 × 127 mm (3 × 5 in) pads",
              "post-it, memo, index cards",
              [[2, 4]],
            ],
          ],
          { units: 3, heights: [3, 4], ...frontCutout },
        ),
        {
          // ISO 7810 ID-1 is 85.6 × 54 mm, US cards are 3.5 × 2 in.
          name: "Business card holder",
          detail: "Up to 88.9 mm wide, standing",
          keywords: ["name card", "visiting card", "credit card", "ID"],
          ...grid({
            name: "Cards",
            label: "Cards",
            shape: "rectangle",
            width: 88.9,
            length: 28,
            gap: 0.6,
            cells: [3, 1],
            units: 5,
          }),
        },
      ],
    },
    {
      id: "supplies",
      name: "Supplies",
      items: bins(
        [
          ["Paper clip bin", "Paper clips", "Any size", "office", small],
          [
            "Binder clip bin",
            "Binder clips",
            "Any size",
            "bulldog, foldback, office",
            small,
          ],
          [
            "Staple bin",
            "Staples",
            "Strips and boxes",
            "stapler, office",
            [
              [2, 1],
              [1, 1],
              [1, 2],
            ],
          ],
          [
            "Push pin bin",
            "Push pins",
            "Pins and thumbtacks",
            "tacks, drawing",
            small,
          ],
          ["Rubber band bin", "Bands", "Any size", "elastic, office", small],
          [
            "Eraser bin",
            "Erasers",
            "Erasers and sharpeners",
            "rubber, school",
            small,
          ],
          [
            "Correction tape bin",
            "Tape",
            "Correction and glue tape",
            "tipp-ex, wite-out",
            [
              [2, 1],
              [1, 2],
              [2, 2],
            ],
          ],
        ],
        scooped,
      ),
    },
  ],
};
