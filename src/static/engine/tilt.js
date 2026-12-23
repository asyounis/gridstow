// Works out the size of angled holders and where their holes go. The top slopes
// up toward the back. Positions are measured along the slope as if it were
// flat, because solids.js cuts it flat and then turns it.
import { range } from "./plan.js";
import { hole } from "../shapes.js";

// Holders with a sloped top, so labels face you while you stand in front of an
// open drawer. `tilt` is { depth, rows }, and each row, front to back, is a
// list of { shape, width, text }. The size of the box follows from that.
export const tilt = {
  shapes: ["circle", "hexagon"],
  width: { min: 2, max: 60 },
  depth: { min: 5, max: 60 },
  rows: 8,
  holes: 24,
  text: 12,
};
// The holes lean back from vertical by this angle, which prints without
// supports.
const slope = (20 * Math.PI) / 180;
const [cos, sin, tan] = [Math.cos, Math.sin, Math.tan].map((f) => f(slope));
// Millimeters: around each hole, between holes, around the edge, and below the
// deepest one, above the 4.75 mm feet.
const gap = 0.3;
const wall = 2.5;
const edge = 3;
const base = 6.75;
const letters = 4;

const across = (points, axis) =>
  2 * (Math.max(...points.map((p) => p[axis])) + gap);

// Cells and height for a grid size, and where everything goes. `x` runs from
// the left, `v` up the slope from the front edge, and `front` is the height of
// that edge.
export function tiltPlan({ depth, rows }, pitch) {
  // Stack the rows up the slope, each with its labels in front of its holes.
  let v = edge;
  const lines = rows.map((row) => {
    const items = row.map(({ shape, width, text }) => {
      const points = hole(shape, width);
      const size = [across(points, 0), across(points, 1)];
      // A generous estimate of the lettering's width.
      const wide = Math.max(size[0], (text?.length ?? 0) * letters * 0.85);
      return { shape, width, text, size, wide };
    });
    const tall = Math.max(...items.map((i) => i.size[1]));
    const labeled = items.some((i) => i.text);
    const label = v + letters / 2;
    if (labeled) v += letters + 1.4;
    const center = v + tall / 2;
    v += tall + wall;
    return { items, label, center };
  });
  const sum = (row) => row.items.reduce((total, i) => total + i.wide, 0);
  const cells = (mm) => Math.ceil((mm + 0.5) / pitch - 1e-9);
  const width = cells(
    Math.max(
      ...lines.map((r) => sum(r) + (r.items.length - 1) * wall + 2 * edge),
    ),
  );
  // How far back and how low a hole's bottom reaches.
  const bottoms = () =>
    lines.flatMap(({ items, center }) =>
      items.map(({ size }) => [center, size[1] / 2]),
    );
  const back = Math.max(
    v * cos,
    ...bottoms().map(([at, r]) => (at + r) * cos + depth * sin + edge),
  );
  const long = cells(back),
    h = long * pitch - 0.5,
    w = width * pitch - 0.5;
  // Spread the rows over the whole slope.
  const spare = (h - back) / cos / (lines.length + 1);
  lines.forEach((row, i) => {
    row.center += spare * (i + 1);
    row.label += spare * (i + 1);
  });
  // Tall enough to keep a floor below the deepest hole. The slope's front edge
  // is lower than the back by the box's depth × tan(slope).
  const lowest = Math.max(
    base + 1,
    ...bottoms().map(([at, r]) => base + depth * cos - (at - r) * sin),
  );
  const units = Math.max(2, Math.ceil((lowest + h * tan) / 7 - 1e-9));
  return {
    width,
    depth: long,
    bodyMM: 7 * units,
    front: 7 * units - h * tan,
    slope,
    holes: lines.flatMap((row) => {
      const free = (w - 2 * edge - sum(row)) / row.items.length;
      let x = edge;
      return row.items.map(({ shape, width: size, text, wide }) => {
        const at = x + (wide + free) / 2;
        x += wide + free;
        return {
          points: hole(shape, size + 2 * gap),
          x: at,
          v: row.center,
          ...(text ? { text, label: row.label } : {}),
        };
      });
    }),
    letters,
    deep: depth,
  };
}
// Rows as even as possible for a list of holes.
export const inRows = (holes, count) =>
  range(count).map((i) =>
    holes.slice(
      Math.ceil((i * holes.length) / count),
      Math.ceil(((i + 1) * holes.length) / count),
    ),
  );
