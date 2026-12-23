import {
  defaultBox,
  defaultCutout,
  defaultRiser,
  pocket,
} from "../defaults.js";
import { standard } from "../engine/grid.js";
import { inRows, tiltPlan } from "../engine/tilt.js";
import { hole } from "../shapes.js";

// Builders for library parts. Each returns `{ options, build }`, and
// `build({ pitch })` makes an ordinary design for that grid size, which can be
// edited like one made by hand. All sizes are in millimeters and stay the same
// on every grid. Pocket sizes are the size of the thing itself, before
// clearance. Cell counts are given for the standard grid and adapt to others.
// `options` lists the choices a part comes in: `cells`, `units`,
// `stackable`, `labeled`, `scoop` or `cutouts`.
// Pass any of them to `build` as well. The first one is the usual choice,
// unless `usual` names another.
const parametric = (make, options, usual = {}) => {
  const normal = Object.fromEntries(
    Object.entries(options).map(([id, values]) => [id, usual[id] ?? values[0]]),
  );
  return {
    options: Object.fromEntries(
      Object.entries(options).filter(([, values]) => values.length > 1),
    ),
    build({ pitch = standard, ...picked } = {}) {
      const choice = { ...normal, ...picked };
      const part = make(pitch, choice);
      if (pitch !== standard) part.design.pitch = pitch;
      return { ...part, choice };
    },
  };
};
// Trays are open unless their contents lie below the rim at `stackDepth`.
const lips = (stackDepth) => ({
  stackable: stackDepth ? [false, true] : [false],
});
// Everything with a label also comes without one.
const labeling = (label) => ({ labeled: label ? [true, false] : [false] });
// A stacking lip needs this much material at the edge.
const lipWall = 3.8;
// Enough cells to stay about as large as on the standard grid.
const adapt = (cells, pitch) =>
  Math.min(12, Math.max(1, Math.ceil((cells * standard) / pitch - 0.1)));

// A tray keeps a 2 mm floor above its 4.75 mm feet. The rest is pocket.
const depthFor = (units) => 7 * units - 6.75;
// Outer size of a part this many cells long. Parts are half a millimeter
// smaller than their cells.
const side = (cells, pitch) => pitch * cells - 0.5;
const round = (n) => +n.toFixed(3);
// A cutout tray, with what its library card shows.
const tray = (cols, rows, lip, items, labels = []) => ({
  type: "Cutout",
  stackable: lip,
  cells: [cols, rows],
  // The height that automatic sizing settles on.
  units: Math.max(
    2,
    Math.ceil((Math.max(...items.map((i) => i.depth)) + 6.75) / 7 - 1e-9),
  ),
  design: { ...defaultCutout(), lip, frame: { cols, rows }, items, labels },
});

// The size of an outline along one axis.
const extent = (points, axis) => {
  const values = points.map((p) => p[axis]);
  return Math.max(...values) - Math.min(...values);
};
// A label in front of the pockets, and the depth of tray it takes up.
const labelStrip = (label, size, lip) =>
  label ? size + (lip ? 3.6 : 1.6) + 1.2 : 0;
const labelAt = (text, size, lip, x, height) => ({
  text,
  size,
  angle: 0,
  style: "engraved",
  x: round(x),
  y: round(height - (lip ? 3.6 : 1.6) - size / 2),
});

// As many identical holes as fit in the given cells, evenly spread. `wall` is
// the least material between two holes, and at the rim unless `edge` is given. `most` limits the holes
// per row and column. `label` goes in front of the holes. For a mixed tray,
// pass `sections` with their own name, shape, size, label and `share` of the
// width, which add up to 1.
export function grid({ cells, stackDepth, sections, ...rest }) {
  return parametric(
    (pitch, { stackable, labeled }) => {
      const parts = (sections ?? [{}]).map((section) => {
        const all = { ...rest, ...section };
        const {
          shape,
          width,
          length = width,
          gap = 0.25,
          wall = 2,
          edge = wall,
          units,
          depth = depthFor(units),
          most = [20, 20],
          share = 1,
          labelSize = 4,
          name,
        } = all;
        const label = labeled && all.label;
        const points = hole(shape, width, length);
        return {
          ...{ name, shape, gap, most, share, label, labelSize, points },
          depth: stackable ? stackDepth : depth,
          wall: stackable ? Math.max(wall, lipWall) : wall,
          edge: stackable ? Math.max(edge, lipWall) : edge,
          size: [0, 1].map((axis) => extent(points, axis) + 2 * gap),
          strip: labelStrip(label, labelSize, stackable),
        };
      });
      const room = (p, axis, count) =>
        axis ? side(count, pitch) - p.strip : side(count, pitch) * p.share;
      // Narrow cells may need one more to fit even a single hole. The label takes
      // the place of the wall in front.
      const need = (p, axis) =>
        p.size[axis] + (axis && p.strip ? 1 : 2) * p.edge;
      const [cols, rows] = cells.map((n, axis) => {
        let count = adapt(n, pitch);
        if (pitch !== standard)
          while (parts.some((p) => room(p, axis, count) < need(p, axis)))
            count++;
        return count;
      });
      const height = side(rows, pitch);
      let left = 0,
        holds = 0;
      const items = [],
        labels = [];
      for (const p of parts) {
        const space = [room(p, 0, cols), room(p, 1, rows)];
        // How many walls there are besides the ones between holes.
        const extra = [1, p.strip ? 0 : 1];
        const counts = p.size.map((n, axis) =>
          Math.min(
            p.most[axis],
            Math.floor(
              (space[axis] - (1 + extra[axis]) * p.edge + p.wall) /
                (n + p.wall) +
                1e-9,
            ),
          ),
        );
        if (Math.min(...counts) < 1) throw Error(p.name + " needs more cells.");
        // One wall serves both directions, so the tighter one decides.
        const even =
          Math.floor(
            Math.min(
              ...p.size.map(
                (n, axis) =>
                  (space[axis] - counts[axis] * n) /
                  (counts[axis] - 1 + ((1 + extra[axis]) * p.edge) / p.wall),
              ),
            ) * 100,
          ) / 100;
        const block = counts[1] * p.size[1] + (counts[1] - 1) * even;
        const free = space[1] - block;
        const x = left + space[0] / 2;
        items.push({
          ...pocket(p.points, p.name),
          shape: p.shape,
          gap: p.gap,
          depth: p.depth,
          x: round(x),
          y: round((p.strip ? (free + p.edge) / 2 : free / 2) + block / 2),
          grid: { columns: counts[0], rows: counts[1], wall: even },
        });
        if (p.label)
          labels.push(labelAt(p.label, p.labelSize, stackable, x, height));
        holds += counts[0] * counts[1];
        left += space[0];
      }
      return { holds, ...tray(cols, rows, stackable, items, labels) };
    },
    {
      ...lips(stackDepth),
      ...labeling((sections ?? [rest]).some((s) => s.label)),
    },
  );
}

// Long round things lying on their sides, next to each other. Short ribs from
// both ends keep them apart, and the gap between the ribs leaves room for
// fingers. Open racks hold them by the lower half. Stackable ones are deep
// enough to keep them below the rim.
const comb = (length, width, count, step, fingers) => {
  const half = Array.from({ length: count }, (_, i) => {
    const top = i * step - ((count - 1) * step + width) / 2;
    return [
      ...(i ? [[fingers / 2, top]] : []),
      [length / 2, top],
      [length / 2, top + width],
      ...(i < count - 1 ? [[fingers / 2, top + width]] : []),
    ];
  }).flat();
  return [...half, ...half.map(([x, y]) => [-x, y]).reverse()];
};
export function rack({
  name,
  label: text,
  width,
  length,
  gap = 0.4,
  rib = 2,
  fingers = Math.min(24, length * 0.45),
  labelSize = 4,
  cells: usual,
  sizes = [usual],
}) {
  return parametric(
    (pitch, { cells, stackable, labeled }) => {
      const label = labeled && text;
      const edge = stackable ? lipWall : 2;
      // What the pockets leave free in front.
      const strip = labelStrip(label, labelSize, stackable) || edge;
      const size = [length + 2 * gap, width + 2 * gap];
      const need = [size[0] + 2 * edge, size[1] + edge + strip];
      const [cols, rows] = cells.map((n, axis) => {
        let count = adapt(n, pitch);
        while (side(count, pitch) < need[axis]) count++;
        return count;
      });
      const across = side(cols, pitch),
        along = side(rows, pitch);
      const columns = Math.floor((across - edge) / (size[0] + edge) + 1e-9);
      const count = Math.floor(
        (along - strip - edge + rib) / (size[1] + rib) + 1e-9,
      );
      const points = comb(
        length,
        width,
        count,
        size[1] + rib,
        fingers + 2 * gap,
      );
      const free = along - strip - count * (size[1] + rib) + rib;
      const between = (across - columns * size[0]) / (columns + 1);
      // Automatic height depends on the depth, so use all of what it gives.
      const units = Math.ceil((width / 2 + 6.75) / 7);
      const depth = stackable
        ? width + 0.5
        : Math.min(depthFor(units), 0.65 * width);
      const items = Array.from({ length: columns }, (_, i) => ({
        ...pocket(points, name),
        gap,
        depth: round(depth),
        x: round(between + size[0] / 2 + i * (size[0] + between)),
        y: round((free + edge) / 2 + (along - strip - free) / 2),
      }));
      return {
        holds: columns * count,
        ...tray(
          cols,
          rows,
          stackable,
          items,
          label
            ? [labelAt(label, labelSize, stackable, across / 2, along)]
            : [],
        ),
      };
    },
    { cells: sizes, stackable: [false, true], ...labeling(text) },
    { cells: usual },
  );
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
  wall: usualWall = 2.5,
  labelSize = 4,
  stackDepth,
}) {
  return parametric(
    (pitch, { stackable, labeled }) => {
      const wall = stackable ? Math.max(usualWall, lipWall) : usualWall;
      const placed = pockets.map((p) => {
        const points = p.points ?? hole(p.shape, p.width, p.length);
        const clearance = p.gap ?? gap;
        const deep = stackable ? stackDepth : (p.depth ?? depth);
        const half = [0, 1].map(
          (axis) => Math.max(...points.map((q) => q[axis])) + clearance,
        );
        const diameter = p.recess ? 18 : 0;
        const item = {
          ...pocket(points, p.name),
          ...(p.shape && { shape: p.shape }),
          gap: clearance,
          depth: deep,
          ...(p.recess && {
            finger: "manual",
            diameter,
            fingerDepth: deep,
            fx: p.recess === "side" ? half[0] : 0,
            fy: p.recess === "front" ? half[1] : 0,
          }),
        };
        // A generous estimate of the lettering's width.
        const label = labeled ? p.label : null;
        const text = label ? label.length * labelSize * 0.85 : 0;
        return {
          item,
          label,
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
      const rows = Math.ceil(
        (content + (lines.length + 1) * wall + 0.5) / pitch,
      );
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
          stackable,
          placed.map((p) => p.item),
          labels,
        ),
      };
    },
    { ...lips(stackDepth), ...labeling(pockets.some((p) => p.label)) },
  );
}

// An open box. `cells` is the usual size out of `sizes`. `label` goes on a shelf
// at the back, and "" leaves the shelf blank. `heights` lists other choices of
// `units`. `cutouts` has the design fields for finger cutouts in the walls.
// `compartments` maps a size such as
// "2,1" to its columns and rows.
export function box({
  cells: usual,
  sizes = [usual],
  units: usualUnits,
  heights = [usualUnits],
  label: text = null,
  picture = null,
  stackable = [true, false],
  scoop = [false],
  cutouts,
  compartments = {},
  ...rest
}) {
  return parametric(
    (pitch, choice) => {
      const [width, depth] = choice.cells.map((n) => adapt(n, pitch));
      const [columns, rows] = compartments[choice.cells] ?? [1, 1];
      const { units } = choice;
      // An empty label stays, as a blank shelf.
      const label = text && !choice.labeled ? null : text;
      return {
        type: "Box",
        cells: [width, depth],
        units,
        stackable: choice.stackable,
        design: {
          ...defaultBox,
          width,
          depth,
          columns,
          rows,
          stackable: choice.stackable,
          scoop: choice.scoop,
          ...(choice.cutouts && cutouts),
          bodyMM: 7 * units,
          label,
          picture: label ? picture : null,
          labelMode: label ? "engrave" : "blank",
          ...rest,
        },
      };
    },
    {
      cells: sizes,
      units: heights,
      stackable,
      ...labeling(text),
      scoop,
      cutouts: cutouts ? [true, false] : [false],
    },
    { cells: usual, units: usualUnits },
  );
}

// Lifts the bin on top by `units`.
export function riser({ sizes, usual = sizes[0], units }) {
  return parametric(
    (pitch, choice) => {
      const cells = choice.cells.map((n) => adapt(n, pitch));
      const [width, depth] = cells;
      return {
        type: "Riser",
        cells,
        units,
        stackable: true,
        design: {
          ...defaultRiser,
          width,
          depth,
          bodyMM: 7 * units,
          ownHeight: true,
        },
      };
    },
    { cells: sizes },
    { cells: usual },
  );
}

// Holes on a sloped top with a label in front of each. This is a special box,
// so its size can't be edited afterwards. `holes` is in reading order, from the
// back left.
export function sloped({ holes, rows, depth }) {
  return parametric(
    (pitch, { labeled }) => {
      const list = labeled ? holes : holes.map(({ text, ...rest }) => rest);
      const tilt = { depth, rows: inRows(list, rows).reverse() };
      const { width, depth: long, bodyMM } = tiltPlan(tilt, pitch);
      return {
        type: "Box",
        holds: holes.length,
        cells: [width, long],
        units: bodyMM / 7,
        stackable: false,
        design: { ...defaultBox, width, depth: long, bodyMM, tilt },
      };
    },
    { ...labeling(true) },
  );
}

// Open boxes for things that vary by brand. Each row is a name, a label, what
// it is for, search words, sizes in cells with the usual one first, and
// anything else for `box`.
export const bins = (rows, common = {}) =>
  rows.map(([name, label, detail, words, sizes, extra]) => ({
    name,
    detail,
    keywords: ["bin", ...words.split(", ")],
    ...box({
      cells: sizes[0],
      sizes: [...sizes].sort(
        (a, b) => a[0] * a[1] - b[0] * b[1] || a[0] - b[0],
      ),
      units: 4,
      heights: [3, 4, 6],
      label,
      ...common,
      ...extra,
    }),
  }));
// Finger cutouts in the front wall, for long things. The label is at the back.
export const frontCutout = {
  cutouts: { notchSides: ["front"], notchWidth: 25, notchDepth: 16 },
};
// Bins to pick small things out of.
// A front that slopes up, to slide small parts out.
export const scooped = { scoop: [true] };
export const small = [
  [1, 1],
  [1, 2],
  [2, 1],
];

export const INCH = 25.4;
// Millimeters in a size like "3/8" or "1".
export const inches = (fraction) => {
  const [top, bottom = 1] = fraction.split("/").map(Number);
  return (top / bottom) * INCH;
};
