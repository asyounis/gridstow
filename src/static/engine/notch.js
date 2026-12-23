// Works out where finger cutouts go, how large they can be, and when they clash
// with something else on the box.
import { feetHeight, lipHeight } from "./grid.js";
import { compartment, num, pitchOf } from "./plan.js";
import { lidType } from "./lid.js";

// Finger cutouts: rounded notches from the rim down, one per compartment.
// Millimeters.
export const notch = {
  sides: ["front", "back", "left", "right"],
  width: { min: 8, max: 200 },
  depth: { min: 8, max: 160 },
  // Rounds the edge where the notch meets the rim.
  flare: 2,
  // Wall kept on each side, and above the floor so parts don't slide out.
  post: 3,
  sill: 3,
};
// Below its rim, the stacking lip is this thick.
const lipInset = 2.6;

// How far a finger scoop reaches back from the front of each row.
export const scoopRadius = (deep, tall) => Math.min(20, deep / 2, tall);

// Why a cutout can't go on a wall that a label shelf or lid needs. Returns
// nothing if there is no problem.
function conflict(sides, c, lid) {
  const has = (side) => sides.includes(side);
  if (has("back") && c.label != null)
    return "The label shelf needs the back wall. Move the finger cutout to another side or turn the shelf off.";
  if (has("back") && (lid === "hinged" || lid === "latch"))
    return "The hinge needs the back wall. Move the finger cutout to another side or choose another lid.";
  if (has("front") && lid === "latch")
    return "The latch needs the front wall. Move the finger cutout to another side or choose another lid.";
  if ((has("left") || has("right")) && lid === "snap")
    return "A snap-on lid grips the left and right walls. Move the finger cutouts to the front or back or choose another lid.";
}
// Where the notches go and how large they come out, as
// { side, at, width, depth, reach }. `at` runs along the wall from the front
// left corner and `reach` is how far in from the outside to cut.
export function notchesOf(c) {
  const sides = c.notchSides ?? [];
  if (!sides.length) return [];
  if (!sides.every((side) => notch.sides.includes(side)))
    throw Error("Choose the front, back, left or right for finger cutouts.");
  const width = num(c.notchWidth, notch.width.min, notch.width.max),
    depth = num(c.notchDepth, notch.depth.min, notch.depth.max);
  const problem = conflict(sides, c, lidType(c));
  if (problem) throw Error(problem);

  const { wall, floor, stackable } = c,
    pitch = pitchOf(c),
    h = c.depth * pitch - 0.5,
    height = c.bodyMM ?? c.height * 7,
    top = height + (stackable ? lipHeight : 0),
    bottom = feetHeight + floor;
  // Diagonal dividers meet the walls all along, so each wall gets one notch.
  const { columns = 1, rows = 1 } = c.diagonal ? {} : c;
  const [wide, deep] = compartment({ ...c, columns, rows });
  const deepest = Math.min(depth, top - bottom - notch.sill);
  if (deepest < 5 + (stackable ? 2.8 : 0))
    throw Error("This box is too low for finger cutouts.");
  const thick = (stackable ? Math.max(wall, lipInset) : wall) + 0.01;

  return notch.sides
    .filter((side) => sides.includes(side))
    .flatMap((side) => {
      const across = side === "front" || side === "back",
        size = across ? wide : deep;
      // Cut the front through the scoop too, so it leads right up to the notch.
      const reach =
        side === "front" && c.scoop
          ? thick + scoopRadius(deep, height - bottom)
          : thick;
      return Array.from({ length: across ? columns : rows }, (_, i) => {
        const from = wall + i * (size + wall);
        let to = from + size;
        // Stay in front of the label shelf.
        if (!across && c.label != null) to = Math.min(to, h - 15);
        const room = to - from - 2 * (notch.post + notch.flare);
        if (room < notch.width.min)
          throw Error(
            `The compartments are too narrow for finger cutouts on the ${side}. Use fewer dividers, a larger box or another side.`,
          );
        return {
          side,
          at: (from + to) / 2,
          width: Math.min(width, room),
          depth: deepest,
          reach,
        };
      });
    });
}
