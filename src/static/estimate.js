// Turn a volume of plastic into the filament it takes, for PLA on 1.75 mm
// spools. Slicer settings change the real amount, so every label says "about".
const density = 1.24; // g/cm³
const strand = Math.PI * (1.75 / 2) ** 2; // mm²

export const grams = (mm3) => (mm3 / 1000) * density;
export const meters = (mm3) => mm3 / strand / 1000;

const rounded = (n) => Math.max(1, Math.round(n));
export const weight = (mm3) => "about " + rounded(grams(mm3)) + " g";
export const amount = (mm3) =>
  weight(mm3) + " · " + rounded(meters(mm3)) + " m";

// Add up a layout's print list. `volumes` maps part ids to mm³, or to null for
// a part that can't be generated. A part with no entry is still being measured.
export function layoutTotal(list, volumes) {
  const known = list.map(({ part, count }) => ({
    name: part.name,
    count,
    mm3: volumes.get(part.id),
  }));
  return {
    pending: known.some(({ mm3 }) => mm3 === undefined),
    missing: known.filter(({ mm3 }) => mm3 === null).map(({ name }) => name),
    mm3: known.reduce((sum, { mm3, count }) => sum + (mm3 ?? 0) * count, 0),
  };
}
