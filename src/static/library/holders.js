import { pitch as standard } from "../baseplate.js";
import { defaultBox, defaultCutout, pocket } from "../defaults.js";
import { hole } from "../shapes.js";

// Builders for library parts. Each returns `{ build }`, and `build({ pitch })`
// makes an ordinary design for that grid size, which can be edited like one made
// by hand. All sizes are in millimeters and stay the same on every grid. Pocket
// sizes are the size of the thing itself, before clearance. Cell counts are
// given for the standard grid and adapt to others.
// `sizes` lists the cell counts a part comes in, if there is a choice. Pass one of them as `cells` to build that size.
const parametric = (make, sizes) => ({
  ...(sizes && { sizes }),
  build: ({ pitch = standard, cells } = {}) => make(pitch, cells),
});
// Enough cells to stay about as large as on the standard grid.
const adapt = (cells, pitch) =>
  Math.min(12, Math.max(1, Math.ceil((cells * standard) / pitch - 0.1)));

// A tray keeps a 2 mm floor above its 4.75 mm feet. The rest is pocket.
export const depthFor = (units) => 7 * units - 6.75;
const side = (cells, pitch) => pitch * cells - 0.5;
const round = (n) => +n.toFixed(3);
const tray = (cols, rows, items, labels = []) => ({
  type: "Cutout",
  cells: [cols, rows],
  // The height that automatic sizing settles on.
  units: Math.max(
    2,
    Math.ceil((Math.max(...items.map((i) => i.depth)) + 6.75) / 7 - 1e-9),
  ),
  design: { ...defaultCutout(), frame: { cols, rows }, items, labels },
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
  cells,
  units,
  depth = depthFor(units),
  most = 20,
}) {
  return parametric((pitch) => {
    const points = hole(shape, width, length);
    const size = [0, 1].map((axis) => {
      const values = points.map((p) => p[axis]);
      return Math.max(...values) - Math.min(...values) + 2 * gap;
    });
    // Narrow cells may need one more to fit even a single hole.
    const [cols, rows] = cells.map((n, axis) => {
      let count = adapt(n, pitch);
      if (pitch !== standard)
        while (side(count, pitch) < size[axis] + 2 * wall) count++;
      return count;
    });
    const space = [side(cols, pitch), side(rows, pitch)];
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
      holds: counts[0] * counts[1],
      ...tray(cols, rows, [item]),
    };
  });
}

// Different pockets in reading order, each with an optional label in front of
// it. The tray gets as many rows of cells as it needs. A pocket can have
// `recess: "front"` or `"side"` for a finger hole at that edge. Instead of a
// shape and size it can have `points`, an outline centered on 0, 0.
export function board({
  pockets,
  columns: standardColumns,
  units,
  depth = depthFor(units),
  gap = 0.3,
  wall = 2.5,
  labelSize = 4,
}) {
  return parametric((pitch) => {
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
    let columns = adapt(standardColumns, pitch);
    const widest = Math.max(...placed.map((p) => p.left + p.right));
    if (pitch !== standard)
      while (side(columns, pitch) < widest + 2 * wall) columns++;
    const width = side(columns, pitch);
    const lines = [];
    let used = Infinity;
    for (const p of placed) {
      const w = p.left + p.right;
      if (w + 2 * wall > width)
        throw Error(p.item.name + " needs more columns.");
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
    const rows = Math.ceil((content + (lines.length + 1) * wall + 0.5) / pitch);
    const between = (side(rows, pitch) - content) / (lines.length + 1);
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
      holds: pockets.length,
      ...tray(
        columns,
        rows,
        placed.map((p) => p.item),
        labels,
      ),
    };
  });
}

// An open box. `label` goes on a shelf at the back. `cells` is the usual size.
export function box({ cells: usual, sizes, units, label = null, ...rest }) {
  return parametric((pitch, cells = usual) => {
    const [width, depth] = cells.map((n) => adapt(n, pitch));
    return {
      type: "Box",
      cells: [width, depth],
      units,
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
  }, sizes);
}
