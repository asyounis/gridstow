// Library parts: baseplates that fill the drawers of popular furniture.
import { pla } from "../colors.js";
import { cellsIn, fitPlate, standard } from "../engine/grid.js";

// Baseplates for drawers whose inside size the manufacturer or a retailer
// publishes. `inside` is the clear width and depth at the bottom of the drawer
// in millimeters. `rounded` marks sizes given in whole centimeters. GUIDE.md
// links every source, under Drawer baseplates. Leave out drawers without one,
// such as IKEA ALEX and KALLAX, where IKEA doesn't give the inside width.
export const drawers = [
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
    name: "IKEA HELMER 28 × 65 cm drawer",
    group: "ikea",
    inside: [220, 370],
    rounded: true,
    fits: "65 cm tall unit",
  },
  {
    name: "IKEA MALM 80 × 100 cm drawer",
    group: "ikea",
    inside: [720, 430],
    rounded: true,
    fits: "chest of 4 drawers",
  },
  {
    name: "Milwaukee Packout 3-drawer tool box",
    group: "milwaukee",
    inside: [413.9, 317.5],
    fits: "model 48-22-8443",
    // Listed as 16 19/64 × 12 1/2 in.
  },
];

// A plate is this much smaller than the drawer, so that it drops in. A size in
// whole centimeters can be up to 5 mm too large.
const play = ({ rounded }) => (rounded ? 6 : 1);

function plate(drawer, side) {
  const { inside, fits } = drawer;
  return ({ pitch = standard } = {}) => {
    let [width, depth] = inside.map((mm) => mm - play(drawer));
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
    group("maximera", "IKEA MAXIMERA"),
    group("ikea", "Other IKEA"),
    group("milwaukee", "Milwaukee"),
  ],
};
