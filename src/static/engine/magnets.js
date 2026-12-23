// Magnet sizes and the holes they need, shared by every kind of part.
import { standard as standardPitch } from "./grid.js";
import { num } from "./plan.js";

// Millimeters. The Gridfinity magnet is 6 × 2 mm. Its usual hole is 0.5 mm
// wider and 0.4 mm deeper, with four holes per cell on a 26 mm square.
export const sizes = {
  "6x2": { diameter: 6, thickness: 2 },
  "6x3": { diameter: 6, thickness: 3 },
  "5x2": { diameter: 5, thickness: 2 },
};
export const standard = "6x2";
const clearance = { side: 0.5, extra: 0.4 };
// Holes stay 8 mm from the edge of the cell on every grid size.
export const holeOffset = (pitch = standardPitch) => pitch / 2 - 8;
// Wider holes would break through the side of a foot.
export const widest = 8.5;
export const limits = {
  diameter: [2, 8],
  thickness: [1, 4],
  side: [0, 1],
  extra: [0, 0.75],
};

// The four numbers behind a saved choice, whether it is a preset or custom.
export function measures(magnets) {
  const { size } = magnets;
  if (size === "other")
    return Object.fromEntries(
      Object.entries(limits).map(([key, range]) => [
        key,
        num(magnets[key], ...range),
      ]),
    );
  if (!Object.hasOwn(sizes, size)) throw Error("Choose a magnet size.");
  return { ...sizes[size], ...clearance };
}
// The hole for a saved choice, or null for no magnets.
export function magnetHole(magnets) {
  if (!magnets) return null;
  const { diameter, thickness, side, extra } = measures(magnets);
  const hole = {
    diameter: +(diameter + side).toFixed(3),
    depth: +(thickness + extra).toFixed(3),
  };
  if (hole.diameter > widest)
    throw Error(
      `Magnet holes can be up to ${widest} mm wide. Use a smaller magnet or less clearance.`,
    );
  return hole;
}

// Bins rest on the ledge this far above the plate's base. Magnets sit in it.
export const ledge = 0.35;
export const cover = 0.8;
// Thickness below the socket profile. Magnets need room and a closed bottom.
export function plateBase(style, hole, tabs = false) {
  return Math.max(
    tabs ? 3 : style === "solid" ? 1.65 : 0,
    hole ? +(hole.depth + cover - ledge).toFixed(3) : 0,
  );
}
// A half cell has holes only along its grid lines. They must stay in the foot.
export const fitsHalf = ({ diameter }, pitch) => diameter <= pitch - 23.4;
// Hole centers along one side of a cell, from the line where the cell starts.
export const holesAlong = (size, pitch) =>
  [8, pitch - 8].filter((n) => n < size);
// The two arms of the opening in a frame, as [start, end] ranges across and
// along a cell. An arm that is too thin to print is left out.
export function openingArms(hole, width, depth, pitch) {
  const inner = arm(hole, pitch);
  const [across, along] = [width, depth].map((size) => ({
    full: [5, size - 5],
    arm: [pitch / 2 - inner, Math.min(size - 5, pitch / 2 + inner)],
  }));
  return [
    [across.full, along.arm],
    [across.arm, along.full],
  ].filter((range) => range.every(([a, b]) => b - a >= 1));
}
// Half the width of the arms of an open frame's cross-shaped opening. The
// corners left between the arms hold the magnets.
export const arm = (hole, pitch) => holeOffset(pitch) - hole.diameter / 2 - 1.2;
