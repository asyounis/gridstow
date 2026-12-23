// The choices of the Fit test window, free of any DOM.
import { measures, sizes, standard } from "./engine/magnets.js";
import { pitchOf } from "./engine/plan.js";

// Things most people have around, and custom sizes.
export const objects = {
  bit: { name: "¼″ screwdriver bit", shape: "hexagon", size: 6.35 },
  aa: { name: "AA battery", shape: "circle", size: 14.5 },
  aaa: { name: "AAA battery", shape: "circle", size: 10.5 },
  circle: { name: "Something round", shape: "circle" },
  hexagon: { name: "Something hexagonal", shape: "hexagon" },
};
// The magnet sizes to offer, with the project's own size if it isn't usual.
export function magnetChoices(magnets) {
  const list = Object.entries(sizes).map(([size, { diameter, thickness }]) => ({
    name: `${diameter} × ${thickness} mm`,
    magnets: { size },
  }));
  if (magnets?.size === "other") {
    const { diameter, thickness } = measures(magnets);
    list.push({
      name: `${diameter} × ${thickness} mm (project)`,
      magnets: structuredClone(magnets),
    });
  }
  const size = magnets?.size ?? standard;
  return { list, chosen: list.findIndex((c) => c.magnets.size === size) };
}
export function fitTestRequest({ pitch, magnets, object, size, label }) {
  const known = object && objects[object];
  return {
    pitch: pitch ?? pitchOf({}),
    magnets: magnets ?? null,
    pocket: known ? { shape: known.shape, size: known.size ?? size } : null,
    label: label ?? null,
  };
}
