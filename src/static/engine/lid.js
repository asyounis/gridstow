// The kinds of lids, and the numbers that box, lid and preview share.
import { num } from "./plan.js";

// Millimeters. The gap is the play between the lid and the box on each side.
export const gaps = { standard: 0.2, min: 0.05, max: 0.6 };
export const lidTypes = {
  flat: "Flat, lifts off",
  stack: "Stackable, another box fits on top",
  snap: "Snap-on",
  hinged: "Hinged",
  latch: "Hinged with a latch",
};
// How far a lid reaches into a box that has no stacking lip.
export const plug = 4;
// The hinge turns on a piece of 1.75 mm filament.
export const hinge = { radius: 2.6, pin: 2.1, lift: 0.3 };
export const latchHeight = 21;

// A box with a lip takes any lid that sits in it. A stackable lid needs that
// lip, and a hinge needs the plain rim. Other choices fall back to flat.
export function lidType({ lid, stackable }) {
  if (!lid) return null;
  if (!Object.hasOwn(lidTypes, lid.type))
    throw Error("Choose a lid from the list.");
  const blocked = stackable ? ["hinged", "latch"] : ["stack"];
  return blocked.includes(lid.type) ? "flat" : lid.type;
}
// Work out the shape. `base` is where the lid's underside sits and `rise` how
// much it adds, both measured from the box height without the lip. Lids with a
// flat top print upside down, so they never need supports.
export function lidOf(box) {
  const type = lidType(box);
  if (!type) return null;
  const gap = num(box.lid.gap, gaps.min, gaps.max);
  const shape = (base, rise, flip = true) => ({
    type,
    gap,
    seated: !!box.stackable,
    base,
    rise,
    flip,
  });
  if (type === "stack") return shape(0, 7, false);
  if (type === "hinged" || type === "latch")
    return shape(0, 2 * hinge.radius + hinge.lift);
  if (box.stackable) return shape(0, type === "snap" ? 7 : 5.2);
  return shape(-plug, 2);
}
// Lids that need something from the box, and not only its outline.
export const changesBox = ({ type, seated }) =>
  type === "hinged" || type === "latch" || (type === "snap" && !seated);
