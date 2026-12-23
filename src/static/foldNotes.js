// The short text beside the title of a closed section, so that settings which
// are on can be seen without opening it.
import { pla } from "./colors.js";
import { measures } from "./engine/magnets.js";
import { lidType, lidTypes } from "./engine/lid.js";
import { standard } from "./engine/grid.js";
import { defaultBox, defaultCutout } from "./defaults.js";

const names = new Map(Object.entries(pla).map(([name, hex]) => [hex, name]));
// Each color once, by name.
const colors = (...list) =>
  [...new Set(list.filter(Boolean).map((hex) => names.get(hex)))].join(", ");
const mm = (n) => +n.toFixed(2) + " mm";
const magnetSize = (magnets) => {
  if (!magnets) return "Off";
  const { diameter, thickness } = measures(magnets);
  return `${diameter} × ${mm(thickness)}`;
};
const list = (...items) => {
  const text = items.filter(Boolean).join(", ");
  return text.charAt(0).toUpperCase() + text.slice(1);
};

function boxNotes(box) {
  const { wall, floor } = box;
  const lettering = box.tilt
    ? box.tilt.rows.flat().some((hole) => hole.text)
    : box.label != null && box.labelMode !== "blank";
  return {
    boxFingers: list(box.scoop && "scoop", ...box.notchSides) || "Off",
    // Only the name of the type, without the rest of its description.
    boxLid: box.lid ? lidTypes[lidType(box)].split(",")[0] : "Off",
    boxWalls:
      list(
        wall !== defaultBox.wall && mm(wall) + " walls",
        floor !== defaultBox.floor && mm(floor) + " floor",
        box.halfCells && "half cells",
      ) || "Standard",
    boxMagnets: magnetSize(box.magnets),
    boxColors: colors(
      box.bodyColor,
      lettering && box.textColor,
      box.bandMM && box.bandColor,
    ),
  };
}
function cutNotes(cutout) {
  const { floor, spacing } = defaultCutout();
  return {
    cutSpace:
      list(
        cutout.floor !== floor && mm(cutout.floor) + " floor",
        cutout.spacing !== spacing && mm(cutout.spacing) + " apart",
      ) || "Standard",
    cutMagnets: magnetSize(cutout.magnets),
    cutColors: colors(
      cutout.bodyColor,
      cutout.labels.length && cutout.textColor,
      cutout.bandMM && cutout.bandColor,
    ),
  };
}

// Notes for the closed sections of a part's editor, by the section's id.
export function foldNotes(type, design) {
  if (type === "Box") return boxNotes(design);
  if (type === "Cutout") return cutNotes(design);
  if (type === "Riser")
    return {
      riserWalls: mm(design.wall),
      riserMagnets: magnetSize(design.magnets),
      riserColors: colors(design.bodyColor),
    };
  return {
    plateWalls: design.walls ? mm(design.walls.height) + " high" : "Off",
    plateMagnets: magnetSize(design.magnets),
    plateColors: colors(design.color),
  };
}
export function showNotes(type, design) {
  for (const [id, note] of Object.entries(foldNotes(type, design)))
    document.querySelector(`#${id} > summary small`).textContent = note;
}

// What the project settings change, or nothing if they are all as they start.
export const settingsNote = ({ magnets, height, pitch }) =>
  list(
    magnets && magnetSize(magnets) + " magnets",
    height != null && mm(height) + " high",
    pitch !== standard && mm(pitch) + " grid",
  );
