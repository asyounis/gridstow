// Library parts: holders and bins for magnets, bearings, O-rings and springs.
import { INCH, bins, grid, scooped, small } from "./holders.js";

const pictured = (picture) => ({ picture, scoop: [true] });

// Number, bore, outside and width: igus.co.uk/ball-bearings/wiki, "Ball bearing
// dimension table".
const bearings = [
  [623, 3, 10, 4],
  [624, 4, 13, 5],
  [625, 5, 16, 5],
  [626, 6, 19, 6],
  [627, 7, 22, 7],
  [604, 4, 12, 4],
  [605, 5, 14, 5],
  [606, 6, 17, 6],
  [607, 7, 19, 6],
  [608, 8, 22, 7],
  [685, 5, 11, 3],
  [686, 6, 13, 5],
  [688, 8, 16, 5],
  [695, 5, 13, 4],
  [696, 6, 15, 5],
  [698, 8, 19, 6],
  [6800, 10, 19, 5],
  [6900, 10, 22, 6],
  [6000, 10, 26, 8],
  [6001, 12, 28, 8],
  [6200, 10, 30, 9],
  [6201, 12, 32, 10],
];
// Number, inside diameter and thickness in inches:
// efunda.com/designstandards/oring/oring_as568.cfm
const oRings = [
  ["006", 0.114, 0.07],
  ["007", 0.145, 0.07],
  ["008", 0.176, 0.07],
  ["009", 0.208, 0.07],
  ["010", 0.239, 0.07],
  ["011", 0.301, 0.07],
  ["012", 0.364, 0.07],
  ["013", 0.426, 0.07],
  ["014", 0.489, 0.07],
  ["016", 0.614, 0.07],
  ["110", 0.362, 0.103],
  ["111", 0.424, 0.103],
  ["112", 0.487, 0.103],
  ["113", 0.549, 0.103],
  ["114", 0.612, 0.103],
];
// Diameter and thickness, which is how disc magnets are sold.
const magnets = [
  [3, 2],
  [4, 2],
  [5, 2],
  [6, 2],
  [6, 3],
  [8, 2],
  [8, 3],
  [10, 2],
  [10, 3],
  [12, 2],
  [12, 3],
  [15, 3],
  [20, 3],
];
const mm = (inches) => +(inches * INCH).toFixed(2);
const magnetWords = ["neodymium", "disc", "disk", "round"];

export default {
  id: "hardware",
  name: "Bearings, magnets and seals",
  groups: [
    {
      id: "magnets",
      name: "Disc magnets",
      items: [
        ...magnets.map(([d, thick]) => {
          const label = `${d}x${thick}`;
          // As many as fill the hole, plus one to pick up.
          const stack = Math.floor(7.25 / thick) + 1;
          return {
            name: `${label} magnet holder`,
            detail: `${d} × ${thick} mm, stacks of ${stack}`,
            keywords: magnetWords,
            ...grid({
              name: label,
              label,
              shape: "circle",
              width: d,
              gap: 0.3,
              // Closer stacks pull each other out.
              wall: 6,
              // The next tray has the other half.
              edge: 3,
              units: 2,
              cells: d < 8 ? [1, 1] : [2, 1],
            }),
          };
        }),
        ...bins(
          magnets.map(([d, thick]) => [
            `${d}x${thick} magnet bin`,
            `${d}x${thick}`,
            `${d} × ${thick} mm discs`,
            magnetWords.join(", "),
            small,
            scooped,
          ]),
        ),
      ],
    },
    {
      id: "bearings",
      name: "Ball bearings",
      items: bins(
        bearings.map(([number, bore, outside, wide]) => [
          `${number} bearings`,
          String(number),
          `${bore} × ${outside} × ${wide} mm`,
          `ball bearing, ${number}ZZ, ${number}-2RS, skate`,
          small,
          pictured("bearing"),
        ]),
      ),
    },
    {
      id: "o-rings",
      name: "O-rings",
      items: bins([
        ...oRings.map(([dash, inside, thick]) => [
          `AS568-${dash} O-rings`,
          `-${dash}`,
          `${mm(inside)} × ${mm(thick)} mm inside × thick`,
          "o ring, seal, gasket, rubber, inch",
          small,
          pictured("oRing"),
        ]),
        ...[1, 1.5, 2, 2.5, 3, 4].map((thick) => [
          `${thick} mm O-rings`,
          `${thick} mm`,
          `Metric, ${thick} mm thick`,
          "o ring, seal, gasket, rubber",
          small,
          pictured("oRing"),
        ]),
      ]),
    },
    {
      id: "springs",
      name: "Springs",
      items: bins([
        ...[3, 4, 5, 6, 8, 10, 12].map((d) => [
          `${d} mm compression springs`,
          `${d} mm`,
          `${d} mm outside diameter`,
          "coil",
          small,
          pictured("spring"),
        ]),
        [
          "Extension springs",
          "Extension",
          "With hooks, any size",
          "tension, coil",
          [
            [1, 2],
            [1, 1],
            [2, 1],
            [2, 2],
          ],
          { scoop: [true] },
        ],
      ]),
    },
  ],
};
