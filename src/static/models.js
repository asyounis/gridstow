// Turns saved parts into print jobs and names their files, free of any DOM.
import { plateLayout } from "./baseplate.js";

// Turn saved printer fields into the numbers the generator expects.
export function printSettings(print) {
  const settings = Object.fromEntries(
    ["bedX", "bedY", "margin", "maxX", "maxY"].map((id) => [id, +print[id]]),
  );
  return {
    ...settings,
    clearance: print.tabs ? +print.clearance : 0.2,
    strategy: print.strategy,
    tabs: print.tabs,
    rotate: print.rotate,
  };
}

// Build a saved part's export request without opening it in the editor.
export function modelRequest({ type, design, print }) {
  const settings = printSettings(print);
  if (type === "Box") return { type: "box", box: design, ...settings };
  if (type === "Riser") return { type: "riser", riser: design, ...settings };
  if (type === "Cutout") return { type: "cutout", cutout: design, ...settings };
  const { style, magnets, walls } = design;
  return { plate: plateLayout(design), style, magnets, walls, ...settings };
}

// Two cells of an open baseplate that join with a dovetail, for testing the fit.
// The plate brings the project's grid size along.
export const sampleRequest = ({ plate, style, magnets }, clearance) => ({
  clearance,
  style,
  magnets,
  plate,
});

export const isEmpty = ({ type, design }) =>
  type === "Cutout" && !design.items.length;

export function fileName(name) {
  return (
    name.replace(/[<>:"/\\|?*\p{C}]/gu, "-").replace(/^[\s.]+|[\s.]+$/g, "") ||
    "Untitled"
  );
}

// Name every piece after its part. Compare without case because Windows and
// macOS would otherwise overwrite one file with another when unzipping.
export function nameFiles(models, format) {
  const used = new Set();
  return models.flatMap(({ name, pieces, lid }) => {
    const names = (base) =>
      pieces.map(
        (_, i) =>
          base +
          (lid
            ? ["", " - lid"][i]
            : pieces.length > 1
              ? " - plate " + String(i + 1).padStart(2, "0")
              : "") +
          "." +
          format,
      );
    const base = fileName(name);
    let result = names(base);
    for (let n = 2; result.some((x) => used.has(x.toLowerCase())); n++)
      result = names(base + " (" + n + ")");
    result.forEach((x) => used.add(x.toLowerCase()));
    return pieces.map((bytes, i) => [result[i], bytes]);
  });
}

// Generate one part at a time. A part that fails is reported and skipped so
// the others still download. Returns null when stopped.
export async function buildModels(parts, format, run, progress, stopped) {
  const models = [],
    errors = new Map();
  for (const [index, part] of parts.entries()) {
    progress(index);
    try {
      const pieces = await run("pieces", { ...modelRequest(part), format });
      models.push({
        name: part.name,
        pieces,
        lid: part.type === "Box" && !!part.design.lid,
      });
    } catch (error) {
      errors.set(part, error.message);
    }
    if (stopped()) return null;
  }
  const files = nameFiles(models, format);
  if (files.length < 2) return { files, errors };
  const zip = await run("bundle", { files, format });
  return stopped() ? null : { files, errors, zip };
}
