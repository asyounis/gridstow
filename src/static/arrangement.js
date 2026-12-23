// Placement rules for the drawer view, free of any DOM or rendering.
// Items are stored bottom to top as { part, x, y, turn }. Each one lands on the
// highest thing already beneath it, so layers and heights never go out of sync.
import { lidOf } from "./engine/lid.js";
import { plateLayout } from "./baseplate.js";

const tolerance = 0.1;
const directions = {
  left: [-1, 0],
  right: [1, 0],
  back: [0, -1],
  front: [0, 1],
};

export const plateGrid = ({ design }) => plateLayout(design);
export function boxSpec(design) {
  const { width, depth, bodyMM, stackable } = design;
  const lid = lidOf(design);
  return {
    width,
    depth,
    height: +(bodyMM + (lid?.rise ?? 0)).toFixed(3),
    lip: lid ? lid.type === "stack" : stackable,
    // A flat lid has nothing to hold the feet of a box.
    ...(lid && lid.type !== "stack" ? { covered: true } : {}),
    // An open box holds feet only along its rim. A solid block has a flat top.
    hollow: true,
  };
}
export function cutSpec(design, layout) {
  if (!layout)
    return { width: 1, depth: 1, height: 14, error: "has no objects yet" };
  return {
    width: layout.cols,
    depth: layout.rows,
    height: layout.height,
    lip: design.lip && !design.insert,
    raised: design.labels.some((label) => label.style === "extruded"),
    error: design.insert
      ? "is an insert without feet, so it goes inside a box"
      : layout.error
        ? "has a problem to fix in its design"
        : undefined,
  };
}

const quote = (name) => "“" + name + "”";
const mm = (n) => +n.toFixed(2) + " mm";
export function footprint({ turn }, { width, depth }) {
  return turn % 2 ? [depth, width] : [width, depth];
}
function* cells({ x, y, w, d }) {
  for (let j = y; j < y + d; j++) for (let i = x; i < x + w; i++) yield [i, j];
}
const covers = (p, x, y) =>
  x >= p.x && y >= p.y && x < p.x + p.w && y < p.y + p.d;

// The points where feet rest, as corners of the cell edges that meet a lip.
// If they don't surround the center, the part tips into the opening below.
function balanced({ x, y, w, d }, points) {
  const angles = points
    .map(([a, b]) => Math.atan2(b - y - d / 2, a - x - w / 2))
    .sort((a, b) => a - b);
  return (
    angles.length > 2 &&
    angles.every((angle, i) => {
      const next = angles[i + 1] ?? angles[0] + 2 * Math.PI;
      return next - angle < Math.PI - 1e-6;
    })
  );
}

function land(item, specs, grid, surface) {
  const spec = specs.get(item.part);
  const [w, d] = footprint(item, spec);
  const p = {
    item,
    spec,
    x: item.x,
    y: item.y,
    w,
    d,
    layer: 1,
    z: 0,
    below: [],
    held: new Set(),
    slides: [],
  };
  let onPlate = false,
    outside = false;
  const below = new Set(),
    points = [];
  for (const [x, y] of cells(p)) {
    if (x < 0 || y < 0 || x >= grid.width || y >= grid.depth) outside = true;
    const under = surface.get(x + "," + y);
    if (!under) {
      onPlate = true;
      continue;
    }
    below.add(under);
    if (!under.spec.hollow)
      points.push([x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]);
    for (const [name, [dx, dy]] of Object.entries(directions)) {
      if (covers(under, x + dx, y + dy)) continue;
      p.held.add(name);
      const a = x + (dx > 0),
        b = y + (dy > 0);
      points.push([a, b], [a + Math.abs(dy), b + Math.abs(dx)]);
    }
  }
  p.below = [...below];
  if (below.size) {
    p.layer = 1 + Math.max(...p.below.map((b) => b.layer));
    p.z = Math.max(...p.below.map((b) => b.top));
  } else p.held = new Set(Object.keys(directions));
  p.top = p.z + spec.height;
  p.error = problem();
  return p;

  function problem() {
    const name = quote(spec.name);
    if (spec.error) return name + " " + spec.error + ".";
    if (outside) return name + " goes past the edge of the baseplate.";
    if (!below.size) return;
    const bare = p.below.find((b) => !b.spec.lip);
    if (bare)
      return (
        quote(bare.spec.name) +
        (bare.spec.covered
          ? " has a flat lid, so "
          : " has no stacking lip, so ") +
        name +
        " can’t lock onto it."
      );
    const raised = p.below.find((b) => b.spec.raised);
    if (raised)
      return (
        "Extruded labels on " +
        quote(raised.spec.name) +
        " stop anything from sitting flat on it."
      );
    if (onPlate)
      return (
        name +
        " hangs over the side of " +
        quote(p.below[0].spec.name) +
        ". Every cell needs support."
      );
    const low = p.below.reduce((a, b) => (b.top < a.top ? b : a));
    const high = p.below.reduce((a, b) => (b.top > a.top ? b : a));
    if (high.top - low.top > tolerance)
      return (
        quote(low.spec.name) +
        " and " +
        quote(high.spec.name) +
        " end at different heights (" +
        mm(low.top) +
        " and " +
        mm(high.top) +
        ")."
      );
    if (!balanced(p, points))
      return (
        name +
        " would tip into " +
        quote(p.below[0].spec.name) +
        ". It needs the lip on opposite sides."
      );
  }
}

// A lip holds feet only on the sides it touches. Neighbors at the same height
// can close the remaining sides if something holds them in turn.
function lock(placed) {
  const good = placed.filter((p) => !p.error);
  const touching = (a, b, [dx, dy]) => {
    if (a.z >= b.top - tolerance || b.z >= a.top - tolerance) return false;
    if (dx)
      return (
        (dx > 0 ? b.x === a.x + a.w : a.x === b.x + b.w) &&
        a.y < b.y + b.d &&
        b.y < a.y + a.d
      );
    return (
      (dy > 0 ? b.y === a.y + a.d : a.y === b.y + b.d) &&
      a.x < b.x + b.w &&
      b.x < a.x + a.w
    );
  };
  for (const [name, step] of Object.entries(directions)) {
    let changed = true;
    while (changed) {
      changed = false;
      for (const p of good)
        if (
          !p.held.has(name) &&
          good.some((q) => q.held.has(name) && touching(p, q, step))
        ) {
          p.held.add(name);
          changed = true;
        }
    }
  }
  for (const p of good)
    p.slides = Object.keys(directions).filter((name) => !p.held.has(name));
}

function stack(items, specs, grid) {
  const surface = new Map();
  const placed = items.map((item) => {
    const p = land(item, specs, grid, surface);
    for (const [x, y] of cells(p)) surface.set(x + "," + y, p);
    return p;
  });
  return { placed, surface };
}
export function settle(items, specs, grid) {
  const { placed } = stack(items, specs, grid);
  lock(placed);
  return placed;
}

// An item and everything resting on it, in stacking order.
export function carried(placed, item) {
  const group = new Set();
  for (const p of placed)
    if (p.item === item || p.below.some((b) => group.has(b))) group.add(p);
  return [...group];
}
const clamp = (n, size, limit) => Math.max(0, Math.min(limit - size, n));

// Lift a stack and set it down elsewhere. The caller checks the result, since
// an invalid spot is still worth previewing. moved[0] is the item itself.
export function moveTo(items, item, x, y, specs, grid) {
  const group = carried(settle(items, specs, grid), item);
  const [base] = group;
  const dx = clamp(x, base.w, grid.width) - base.x,
    dy = clamp(y, base.d, grid.depth) - base.y;
  const lifted = new Set(group.map((p) => p.item));
  const moved = group.map(({ item }) => ({
    ...item,
    x: item.x + dx,
    y: item.y + dy,
  }));
  return { items: [...items.filter((i) => !lifted.has(i)), ...moved], moved };
}
// Step a stack in one direction, skipping spots where it would not seat, so
// the arrow keys can also carry it onto a bin or past one.
export function step(items, item, dx, dy, specs, grid) {
  let last = item,
    reason;
  for (let n = 1; ; n++) {
    const move = moveTo(
      items,
      item,
      item.x + n * dx,
      item.y + n * dy,
      specs,
      grid,
    );
    const [{ x, y }] = move.moved;
    if (x === last.x && y === last.y) return { reason };
    last = { x, y };
    const bad = settle(move.items, specs, grid).find(
      (p) => p.error && move.moved.includes(p.item),
    );
    if (!bad) return { move };
    reason ??= bad.error;
  }
}
// Turn a stack clockwise as seen from above.
export function rotate(items, item, specs, grid) {
  const group = carried(settle(items, specs, grid), item);
  const [base] = group;
  const x = clamp(base.x, base.d, grid.width),
    y = clamp(base.y, base.w, grid.depth);
  const lifted = new Set(group.map((p) => p.item));
  const moved = group.map((p) => ({
    ...p.item,
    x: x + base.d - (p.y - base.y) - p.d,
    y: y + p.x - base.x,
    turn: (p.item.turn + 1) % 4,
  }));
  return { items: [...items.filter((i) => !lifted.has(i)), ...moved], moved };
}

// Turn a stack some quarter turns, then set it down at a new spot.
export function turnTo(items, item, turns, x, y, specs, grid) {
  for (let n = 0; n < turns; n++) {
    const turned = rotate(items, item, specs, grid);
    items = turned.items;
    [item] = turned.moved;
  }
  return moveTo(items, item, x, y, specs, grid);
}

// How many copies of each part to print, in the project's order.
export function printList({ plate, items }, parts) {
  const counts = new Map(plate ? [[plate, 1]] : []);
  for (const { part } of items) counts.set(part, (counts.get(part) ?? 0) + 1);
  return parts
    .filter((part) => counts.has(part.id))
    .map((part) => ({ part, count: counts.get(part.id) }));
}

// Find room from one layer up, ending on top of the highest stack.
export function findRoom(items, part, layer, specs, grid, turn) {
  const top = Math.max(0, ...settle(items, specs, grid).map((p) => p.layer));
  let reason;
  for (let n = layer; n <= Math.max(layer, top + 1); n++) {
    const found = findSpot(items, part, n, specs, grid, turn);
    if (found.item) return found;
    reason = found.reason ?? reason;
  }
  return { reason };
}
// Find room on one layer. Prefer a spot that locks on every side.
export function findSpot(items, part, layer, specs, grid, turn = 0) {
  const { surface } = stack(items, specs, grid);
  let loose, reason;
  for (const t of [turn, (turn + 1) % 4])
    for (let y = 0; y < grid.depth; y++)
      for (let x = 0; x < grid.width; x++) {
        const item = { part, x, y, turn: t };
        const p = land(item, specs, grid, surface);
        if (p.layer !== layer) continue;
        if (p.error) {
          if (x + p.w <= grid.width && y + p.d <= grid.depth)
            reason ??= p.error;
          continue;
        }
        if (!settle([...items, item], specs, grid).at(-1).slides.length)
          return { item };
        loose ??= item;
      }
  return loose ? { item: loose } : { reason };
}

// A stable object per state of a layout, so its picture is drawn only once.
// Edits replace the item list and the parts instead of changing them.
const subjects = new WeakMap();
export function layoutSubject(layout, parts) {
  const { plate, items } = layout;
  const ids = new Set([plate, ...items.map((item) => item.part)]);
  const used = parts.filter((part) => ids.has(part.id));
  const last = subjects.get(layout);
  if (
    last?.items === items &&
    last.plate === plate &&
    last.parts.length === used.length &&
    last.parts.every((part, i) => part === used[i])
  )
    return last;
  const subject = { type: "Layout", design: {}, plate, items, parts: used };
  subjects.set(layout, subject);
  return subject;
}
