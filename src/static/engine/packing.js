// Fits rectangles into a tray, for Auto arrange and for new objects. Both
// functions keep a list of the free rectangles that are left. Every rectangle
// placed splits them.
import { standard } from "./grid.js";
import { compare } from "./plan.js";

// The box around some points, as [left, top, right, bottom].
export function bounds(points) {
  let a = Infinity,
    b = Infinity,
    c = -Infinity,
    d = -Infinity;
  for (const [x, y] of points) {
    a = Math.min(a, x);
    b = Math.min(b, y);
    c = Math.max(c, x);
    d = Math.max(d, y);
  }
  return [a, b, c, d];
}
export function rotate(points, angle) {
  const t = (angle * Math.PI) / 180,
    c = Math.cos(t),
    s = Math.sin(t);
  return points.map(([x, y]) => [x * c - y * s, x * s + y * c]);
}
export const translate = (points, x, y) =>
  points.map(([u, v]) => [x + u, y + v]);

// Split intersecting free rectangles and discard rectangles wholly contained
// in another. Free space may overlap, occupied regions never do.
function remaining(free, x, y, X, Y) {
  const pieces = [];
  for (const [a, b, c, d] of free) {
    if (a >= X || b >= Y || c <= x || d <= y) {
      pieces.push([a, b, c, d]);
      continue;
    }
    if (a < x) pieces.push([a, b, x, d]);
    if (b < y) pieces.push([a, b, c, y]);
    if (c > X) pieces.push([X, b, c, d]);
    if (d > Y) pieces.push([a, Y, c, d]);
  }
  const unique = [...new Map(pieces.map((r) => [r.join(), r])).values()];
  return unique.filter(
    (r) =>
      !unique.some(
        (s) =>
          r !== s &&
          r[0] >= s[0] &&
          r[1] >= s[1] &&
          r[2] <= s[2] &&
          r[3] <= s[3],
      ),
  );
}
// Arrange all shapes from scratch in as few cells as possible. There is no
// quick way to find the best answer, so try every tray width, two orders
// (longest first and largest first), and objects as they are or straightened.
// In each, put every object as far back, then as far left, as it goes. The
// smallest and squarest tray wins, with the least turning.
//
// The free space is `gap` larger than the tray, because every object also takes
// up a gap on its right and front.
export function arrange(shapes, gap, edge, align, pitch = standard) {
  let best;
  for (const straighten of align ? [false, true] : [false]) {
    const sizes = shapes.map((parts, i) => {
      const points = parts.flatMap((p) => p.points);
      const angle = straighten ? align(points) : 0;
      const [a, b, c, d] = bounds(rotate(points, angle));
      return { w: c - a, h: d - b, i, angle };
    });
    for (const key of [(s) => Math.max(s.w, s.h), (s) => s.w * s.h]) {
      const ordered = sizes.slice().sort((a, b) => key(b) - key(a));
      columns: for (let cols = 1; cols <= 12; cols++) {
        let free = [
          [0, 0, pitch * cols - 2 * edge + gap, 12 * pitch - 2 * edge + gap],
        ];
        const placed = [];
        for (const { w, h, i, angle } of ordered) {
          const variants = [[w, h, angle]];
          if (align) variants.push([h, w, angle + 90]);
          let choice;
          for (const [x, y, r, b] of free)
            for (const [u, v, t] of variants) {
              if (x + u > r - gap + 1e-7 || y + v > b - gap + 1e-7) continue;
              const opt = [y + v, x, t, u, v];
              if (!choice || compare(opt, choice) < 0) choice = opt;
            }
          if (!choice) continue columns;
          const [bottom, x, t, u, v] = choice,
            y = bottom - v;
          placed[i] = { x, y, t, bottom };
          free = remaining(free, x, y, x + u + gap, bottom + gap);
        }
        const rows = Math.ceil(
          (Math.max(...placed.map((p) => p.bottom)) + 2 * edge - 1e-7) / pitch,
        );
        const score = [
          cols * rows,
          Math.max(cols, rows),
          placed.reduce((n, p) => n + Math.abs(p.t), 0),
        ];
        if (!best || compare(score, best.score) < 0) best = { score, placed };
      }
    }
  }
  if (!best)
    throw Error(
      "Objects exceed the 12 × 12 grid. Remove an object or reduce spacing.",
    );
  return best.placed;
}
// Find room for new boxes without moving the obstacles. The tray keeps its size
// if they fit and otherwise grows by the fewest cells, right and down only.
export function place(obstacles, sizes, gap, tray, area) {
  const grown = [];
  for (let cols = tray.cols; cols <= 12; cols++)
    for (let rows = tray.rows; rows <= 12; rows++)
      grown.push([cols * rows, Math.max(cols, rows), cols, rows]);
  const order = sizes
    .map(([w, h], i) => ({ w, h, i }))
    .sort((a, b) => b.w * b.h - a.w * a.h);
  search: for (const [, , cols, rows] of grown.sort(compare)) {
    const [a, b, c, d] = area(cols, rows);
    let free = [[a, b, c + gap, d + gap]];
    const block = ([x, y, X, Y]) =>
      (free = remaining(free, x, y, X + gap, Y + gap));
    obstacles.forEach(block);
    const positions = [];
    for (const { w, h, i } of order) {
      const [spot] = free
        .filter(
          ([x, y, X, Y]) => x + w + gap <= X + 1e-7 && y + h + gap <= Y + 1e-7,
        )
        .sort((p, q) => compare([p[1], p[0]], [q[1], q[0]]));
      if (!spot) continue search;
      const [x, y] = spot;
      positions[i] = [x, y];
      block([x, y, x + w, y + h]);
    }
    return { cols, rows, positions };
  }
}
