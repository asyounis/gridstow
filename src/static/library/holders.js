import { defaultBox, defaultCutout, pocket } from "../defaults.js";
import { hole } from "../shapes.js";

// Builders for library parts. They return ordinary designs, so a part from the
// library can be edited like one made by hand. All sizes are in millimeters.
// Pocket sizes are the size of the thing itself, before clearance.

// A tray keeps a 2 mm floor above its 4.75 mm feet. The rest is pocket.
export const depthFor = (units) => 7 * units - 6.75;
const side = (cells) => 42 * cells - 0.5;
const round = (n) => +n.toFixed(3);
const tray = (cols, rows, items, labels = []) => ({
  ...defaultCutout(),
  frame: { cols, rows },
  items,
  labels,
});

// As many identical holes as fit in the given cells, evenly spread. `wall` is
// the least material between two holes and at the edge.
export function grid({
  name,
  shape,
  width,
  length = width,
  gap = 0.25,
  wall = 2,
  cells: [cols, rows],
  units,
  depth = depthFor(units),
  most = 20,
}) {
  const points = hole(shape, width, length);
  const size = [0, 1].map((axis) => {
    const values = points.map((p) => p[axis]);
    return Math.max(...values) - Math.min(...values) + 2 * gap;
  });
  const space = [side(cols), side(rows)];
  const counts = size.map((n, axis) =>
    Math.min(most, Math.floor((space[axis] - wall) / (n + wall) + 1e-9)),
  );
  if (Math.min(...counts) < 1) throw Error(name + " needs more cells.");
  // One wall serves both directions, so the tighter one decides.
  const even = Math.min(
    ...size.map(
      (n, axis) => (space[axis] - counts[axis] * n) / (counts[axis] + 1),
    ),
  );
  const item = {
    ...pocket(points, name),
    shape,
    gap,
    depth,
    x: space[0] / 2,
    y: space[1] / 2,
    grid: {
      columns: counts[0],
      rows: counts[1],
      wall: Math.floor(even * 100) / 100,
    },
  };
  return {
    type: "Cutout",
    holds: counts[0] * counts[1],
    cells: [cols, rows],
    design: tray(cols, rows, [item]),
  };
}

// Different pockets in reading order, each with an optional label in front of
// it. The tray gets as many rows of cells as it needs. A pocket can have
// `recess: "front"` or `"side"` for a finger hole at that edge. Instead of a
// shape and size it can have `points`, an outline centered on 0, 0.
export function board({
  pockets,
  columns,
  units,
  depth = depthFor(units),
  gap = 0.3,
  wall = 2.5,
  labelSize = 4,
}) {
  const width = side(columns);
  const placed = pockets.map((p) => {
    const points = p.points ?? hole(p.shape, p.width, p.length);
    const clearance = p.gap ?? gap;
    const half = [0, 1].map(
      (axis) => Math.max(...points.map((q) => q[axis])) + clearance,
    );
    const diameter = p.recess ? 18 : 0;
    const item = {
      ...pocket(points, p.name),
      ...(p.shape && { shape: p.shape }),
      gap: clearance,
      depth: p.depth ?? depth,
      ...(p.recess && {
        finger: "manual",
        diameter,
        fingerDepth: p.depth ?? depth,
        fx: p.recess === "side" ? half[0] : 0,
        fy: p.recess === "front" ? half[1] : 0,
      }),
    };
    // A generous estimate of the lettering's width.
    const text = p.label ? p.label.length * labelSize * 0.85 : 0;
    return {
      item,
      label: p.label,
      left: Math.max(half[0], text / 2),
      right: Math.max(
        half[0] + (p.recess === "side" ? diameter / 2 : 0),
        text / 2,
      ),
      top: half[1],
      bottom: half[1] + (p.recess === "front" ? diameter / 2 : 0),
    };
  });
  const lines = [];
  let used = Infinity;
  for (const p of placed) {
    const w = p.left + p.right;
    if (w + 2 * wall > width) throw Error(p.item.name + " needs more columns.");
    if (used + w + wall > width) {
      lines.push([]);
      used = wall;
    }
    lines.at(-1).push(p);
    used += w + wall;
  }
  const tall = lines.map((line) => ({
    top: Math.max(...line.map((p) => p.top)),
    bottom: Math.max(...line.map((p) => p.bottom)),
    text: line.some((p) => p.label) ? labelSize + 1.2 : 0,
  }));
  const content = tall.reduce((n, l) => n + l.top + l.bottom + l.text, 0);
  const rows = Math.ceil((content + (lines.length + 1) * wall + 0.5) / 42);
  const between = (side(rows) - content) / (lines.length + 1);
  const labels = [];
  let y = between;
  lines.forEach((line, i) => {
    const { top, bottom, text } = tall[i];
    const spare =
      (width - line.reduce((n, p) => n + p.left + p.right, 0)) /
      (line.length + 1);
    let x = spare;
    for (const p of line) {
      p.item.x = round(x + p.left);
      p.item.y = round(y + top);
      if (p.label)
        labels.push({
          text: p.label,
          size: labelSize,
          angle: 0,
          style: "engraved",
          x: p.item.x,
          y: round(y + top + bottom + 1.2 + labelSize / 2),
        });
      x += p.left + p.right + spare;
    }
    y += top + bottom + text + between;
  });
  return {
    type: "Cutout",
    holds: pockets.length,
    cells: [columns, rows],
    design: tray(
      columns,
      rows,
      placed.map((p) => p.item),
      labels,
    ),
  };
}

// An open box. `label` goes on a shelf at the back.
export function box({ cells: [width, depth], units, label = null, ...rest }) {
  return {
    type: "Box",
    cells: [width, depth],
    design: {
      ...defaultBox,
      width,
      depth,
      bodyMM: 7 * units,
      label,
      labelMode: label ? "engrave" : "blank",
      ...rest,
    },
  };
}
