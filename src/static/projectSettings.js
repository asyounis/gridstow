// Settings shared by every part of a project: magnets, height and grid size.
// Parts store the values they end up with, plus whether each value is their own
// or follows the project.
import { cellsIn, fitPlate, lipHeight, standard } from "./engine/grid.js";
import { lowest, pitchOf } from "./engine/plan.js";
import { tiltPlan } from "./engine/tilt.js";

// The tallest part, without its stacking lip.
export const tallest = 168;

// Null means no magnets, and that every part picks its own height.
export const defaults = { magnets: null, height: null, pitch: standard };
// The settings of the open project, for the part editors.
export const current = { ...defaults };

const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
export const differs = (magnets, settings = current) =>
  !equal(magnets ?? null, settings.magnets);

// Parts saved before project settings existed keep what they were given.
export const ownsMagnets = ({ magnets, ownMagnets }) => ownMagnets ?? !!magnets;
const ownsHeight = ({ ownHeight }) => ownHeight ?? true;

// The height a box or riser gets from the project. A riser makes up the
// difference between its bin and the project's height.
export const sharedHeight = (type, { binMM }, height) =>
  height == null
    ? null
    : type === "Riser"
      ? Math.min(tallest, Math.max(lowest, +(height - binMM).toFixed(3)))
      : height;
// The height a tray keeps when it stops being automatic. Deep pockets can ask
// for more than the tallest part, which no save file accepts.
export const keptHeight = (mm) => Math.min(tallest, mm);
// The rim around each socket rises above the bin's feet, like a stacking lip.
export const lifted = ({ bodyMM }) => +(bodyMM + lipHeight).toFixed(3);
const both = (mm) => +mm.toFixed(2) + " mm (" + +(mm / 7).toFixed(2) + " U)";
// Where the bin on a riser ends, and the project's height if it is different.
export function riserNote({ bodyMM, binMM }, height) {
  const top = bodyMM + binMM;
  const note = `A ${both(binMM)} bin on this riser ends level with a ${both(top)} bin.`;
  if (height == null || Math.abs(top - height) < 0.001) return note;
  return `${note} The project height is ${both(height)}.`;
}
const hasOwnHeight = (type) => type === "Box" || type === "Riser";

// Whether a setting applies to a part, and whether the part overrides it.
export function overrides({ type, design }) {
  return {
    magnets: !(type === "Cutout" && design.insert) && ownsMagnets(design),
    height: hasOwnHeight(type)
      ? !design.tilt && ownsHeight(design)
      : type === "Cutout" && !design.insert && design.bodyMM != null,
  };
}

// The size of a baseplate on another grid. A plate counted in cells keeps its
// count. One made for a drawer keeps its size, up to 12 cells.
export function plateSize({ dimensions, custom, ...design }, pitch) {
  const old = pitchOf(design),
    { halfCells } = design;
  return dimensions.map((mm) =>
    custom
      ? fitPlate(mm, pitch)
      : +(cellsIn(mm, old, halfCells) * pitch).toFixed(3),
  );
}
// Move a design to another grid. Boxes and trays keep their number of cells,
// and trays grow when their pockets need more.
function regrid(type, design, pitch) {
  const old = pitchOf(design);
  if (old === pitch) return;
  if (type === "Baseplate" && design.dimensions)
    design.dimensions = plateSize(design, pitch);
  if (type === "Cutout" && design.items?.length) {
    // Pockets are moved when the tray is next opened, so changing the grid
    // back before then restores it exactly.
    design.wasPitch ??= old;
    if (design.wasPitch === pitch) delete design.wasPitch;
  }
  // Sloped holders are as large as their holes need.
  if (design.tilt) {
    const { width, depth, bodyMM } = tiltPlan(design.tilt, pitch);
    Object.assign(design, { width, depth, bodyMM });
  }
  if (pitch === standard) delete design.pitch;
  else design.pitch = pitch;
}

// Return the design with the project's values wherever it follows them. A part
// whose own value matches the project's no longer differs, so it follows again.
export function follow(type, design, settings = current) {
  const next = structuredClone(design);
  regrid(type, next, settings.pitch ?? standard);
  // Their height comes from their holes, so they never take the project's.
  if (next.tilt) next.ownHeight = true;
  if (!ownsMagnets(next)) next.magnets = structuredClone(settings.magnets);
  else if (!differs(next.magnets, settings)) next.ownMagnets = false;
  if (type === "Baseplate") return next;
  const height = sharedHeight(type, next, settings.height);
  const before = [next.bodyMM, next.baseMM];
  if (hasOwnHeight(type)) {
    if (height != null && next.bodyMM === height && !next.tilt)
      next.ownHeight = false;
    if (ownsHeight(next)) delete next.freeMM;
    else if (height != null) {
      // Remember the height to go back to when the project stops setting one.
      next.freeMM ??= next.bodyMM;
      next.bodyMM = height;
    } else {
      next.bodyMM = next.freeMM ?? next.bodyMM;
      delete next.freeMM;
    }
  } else if (!next.insert && height != null && next.bodyMM === height)
    delete next.bodyMM;
  if (type === "Cutout") {
    // Automatic height starts at the project's and grows for deeper pockets.
    if (height == null) delete next.baseMM;
    else next.baseMM = height;
  }
  // The band can't reach below the part.
  if (
    next.bandMM &&
    !next.insert &&
    (next.bodyMM !== before[0] || next.baseMM !== before[1])
  ) {
    const body = next.bodyMM ?? next.baseMM ?? 14;
    const top = body + (next.stackable || next.lip ? lipHeight : 0);
    next.bandMM = Math.min(next.bandMM, +(top - 0.2).toFixed(3));
  }
  return next;
}

// A new part follows the project from the start.
export const fresh = (type, design, settings = current) =>
  follow(
    type,
    {
      ...design,
      ownMagnets: false,
      // A riser from the library keeps the lift in its name.
      ...(hasOwnHeight(type)
        ? { ownHeight: type === "Riser" && !!design.ownHeight }
        : {}),
    },
    settings,
  );

// Apply the settings to every part. `all` names the ones that also replace
// values set on single parts.
export function applySettings(parts, settings, all = {}) {
  return parts.map((part) => {
    const design = structuredClone(part.design);
    const own = overrides(part);
    if (all.magnets && own.magnets) design.ownMagnets = false;
    if (all.height && own.height) {
      if (hasOwnHeight(part.type)) design.ownHeight = false;
      else delete design.bodyMM;
    }
    return { ...part, design: follow(part.type, design, settings) };
  });
}
