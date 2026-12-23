// Library parts: baseplates that fill the drawers of popular furniture.
import { pla } from "../colors.js";
import { cellsIn, fitPlate, standard } from "../engine/grid.js";

// Baseplates for drawers whose inside size is published. `inside` is the clear
// width and depth at the bottom of the drawer in millimeters, using the
// smallest figure where sources differ. GUIDE.md links every source, under
// Drawer baseplates. Leave out drawers without one.
export const drawers = [
  {
    name: "IKEA ALEX 36 × 70 cm drawer",
    group: "alex",
    inside: [295, 522],
    fits: "5-drawer unit, 58 cm deep",
    // IKEA lists 52 cm of depth. Makers measured 295 × 522 to 297 × 525.
  },
  {
    name: "IKEA ALEX 36 × 116 cm drawer",
    group: "alex",
    inside: [295, 422],
    fits: "9-drawer unit, 48 cm deep",
    // IKEA lists 42 cm of depth.
  },
  {
    name: "IKEA ALEX 67 × 66 cm drawer",
    group: "alex",
    inside: [600, 422],
    fits: "wide unit on castors, 48 cm deep",
    // IKEA lists 42 cm of depth. Some of these drawers are 605 mm wide.
  },
  ...[
    ["40 × 60", 280, 504],
    ["60 × 60", 480, 504],
    ["80 × 60", 680, 504],
    ["60 × 37", 480, 309],
    ["80 × 37", 680, 309],
  ].map(([size, ...inside]) => ({
    name: `IKEA MAXIMERA ${size} cm drawer`,
    group: "maximera",
    inside,
    fits: "kitchen drawer",
  })),
  {
    name: "IKEA HELMER 28 × 69 cm drawer",
    group: "ikea",
    inside: [231, 388],
    fits: "69 cm tall unit",
    // IKEA lists 39 cm of depth.
  },
  {
    name: "IKEA HELMER 28 × 65 cm drawer",
    group: "ikea",
    inside: [220, 370],
    fits: "65 cm tall unit",
  },
  {
    name: "IKEA KALLAX insert drawer",
    group: "ikea",
    inside: [273, 304],
    fits: "33 × 33 cm insert with 2 drawers",
  },
  {
    name: "IKEA MALM 80 × 100 cm drawer",
    group: "ikea",
    inside: [718, 428],
    fits: "chest of 4 drawers",
    // IKEA rounds this to 72 × 43 cm.
  },
  {
    name: "Milwaukee Packout 3-drawer tool box",
    group: "milwaukee",
    inside: [413.9, 317.5],
    fits: "model 48-22-8443",
    // Listed as 16 19/64 × 12 1/2 in.
  },
];

// A plate is this much smaller than the drawer, so that it drops in.
const play = 1;

function plate({ inside, fits }, side) {
  return ({ pitch = standard } = {}) => {
    let [width, depth] = inside.map((mm) => mm - play);
    let alignX = 1;
    if (side) {
      // Split between two cells, so that the grid runs on across the seam.
      // The leftover space goes to the outer edges.
      const cells = cellsIn(width, pitch);
      const left = Math.ceil(cells / 2);
      const edge = (width - cells * pitch) / 2;
      width = (side === "left" ? left : cells - left) * pitch + edge;
      alignX = side === "left" ? 2 : 0;
    }
    const dimensions = [width, depth].map(
      (mm) => +fitPlate(mm, pitch).toFixed(3),
    );
    // Fill leftover space with half cells. They sit on the right, so the two
    // plates of a wide drawer keep whole cells where they meet.
    const count = (half) => dimensions.map((mm) => cellsIn(mm, pitch, half));
    const halfCells = !side && String(count(true)) !== String(count(false));
    return {
      type: "Baseplate",
      cells: count(halfCells),
      detail: `For ${inside.join(" × ")} mm inside, ${fits}. Measure yours first`,
      choice: {},
      design: {
        dimensions,
        custom: true,
        ...(halfCells ? { halfCells } : {}),
        alignX,
        alignY: 1,
        style: "lightweight",
        color: pla["Cobalt Blue"],
        magnets: null,
        ...(pitch === standard ? {} : { pitch }),
      },
    };
  };
}

// A baseplate holds 12 cells per side. Wider drawers take two plates.
const items = (drawer) => {
  const wide = cellsIn(drawer.inside[0], standard) > 12;
  return (wide ? ["left", "right"] : [""]).map((side) => ({
    name: drawer.name + (side && `, ${side} half`),
    keywords: ["furniture", "grid", "plate", "cabinet", "tool chest"],
    options: {},
    build: plate(drawer, side),
  }));
};
const group = (id, name) => ({
  id,
  name,
  items: drawers.filter((drawer) => drawer.group === id).flatMap(items),
});

export default {
  id: "furniture",
  name: "Drawer baseplates",
  groups: [
    group("alex", "IKEA ALEX"),
    group("maximera", "IKEA MAXIMERA"),
    group("ikea", "Other IKEA"),
    group("milwaukee", "Milwaukee"),
  ],
};
