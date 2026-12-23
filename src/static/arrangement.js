// Placement rules for the drawer view, free of any DOM or rendering.
// Items are stored bottom to top as { part, x, y, turn }. Each one lands on the
// highest thing already beneath it, so layers and heights never go out of sync.
import { lidOf } from "./engine/lid.js";
import { notch, notchesOf } from "./engine/notch.js";
import { pitchOf } from "./engine/plan.js";
import { plateLayout } from "./baseplate.js";

const tolerance = 0.1;
const directions = {
  left: [-1, 0],
  right: [1, 0],
  back: [0, -1],
  front: [0, 1],
};

export const plateGrid = ({ design }) => ({
  ...plateLayout(design),
  magnets: !!design.magnets,
});
// Gaps that finger cutouts leave in the stacking lip, as [from, to] in cells.
// Each wall runs clockwise seen from above, so turning a box only moves them.
const clockwise = ["back", "right", "front", "left"];
function lipGaps(box) {
  let notches;
  try {
    notches = notchesOf(box);
  } catch {
    // The editor shows the problem.
    return {};
  }
  const cell = pitchOf(box),
    gaps = {};
  for (const { side, at, width } of notches) {
    const middle = {
      back: at,
      right: box.depth * cell - 0.5 - at,
      front: box.width * cell - 0.5 - at,
      left: at,
    }[side];
    const half = width / 2 + notch.flare;
    (gaps[side] ??= []).push(
      [middle - half, middle + half].map((mm) => (mm + 0.25) / cell),
    );
  }
  return gaps;
}
// The gap in the lip of a placed part at a point on one of its sides, if any.
function lipGap(p, side, x, y) {
  const along = {
    back: x - p.x,
    right: y - p.y,
    front: p.x + p.w - x,
    left: p.y + p.d - y,
  }[side];
  const own = clockwise[(clockwise.indexOf(side) - p.item.turn + 4) % 4];
  return p.spec.gaps?.[own]?.find(([a, b]) => along > a && along < b);
}
// What the rules need to know about a part, as a spec: size in cells, height in
// millimeters, whether it has a lip, and which kind of feet it stands on.
export function boxSpec(box) {
  const { width, depth, bodyMM, stackable, halfCells, magnets } = box;
  const lid = lidOf(box);
  return {
    width,
    depth,
    height: +(bodyMM + (lid?.rise ?? 0)).toFixed(3),
    lip: lid ? lid.type === "stack" : stackable,
    // A flat lid has nothing to hold the feet of a box.
    // Nothing stands on a sloped top either.
    ...((lid && lid.type !== "stack") || box.tilt ? { covered: true } : {}),
    ...(stackable && !lid && box.notchSides?.length
      ? { gaps: lipGaps(box) }
      : {}),
    foot: halfCells ? 0.5 : 1,
    magnets: !!magnets,
    // An open box holds feet only along its rim. A solid block has a flat top.
    hollow: true,
  };
}
// A riser has a socket on every cell, like a baseplate.
export function riserSpec({ width, depth, bodyMM, magnets }) {
  return {
    width,
    depth,
    height: bodyMM,
    lip: true,
    grid: true,
    magnets: !!magnets,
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
// Parts are compared in quarters of a cell, the size of the smallest foot.
export const half = 0.5;
// Sockets have walls along the grid lines, and at the end of a half cell.
const isWall = (n, end) => Number.isInteger(n) || n === end;
// Every half-cell square a part covers. Half a cell is the smallest step, so
// these are the units for finding what lies underneath.
export function* quarters({ x, y, w, d }) {
  for (let j = y; j < y + d; j += half)
    for (let i = x; i < x + w; i += half) yield [i, j];
}
// How far apart the places worth trying are. Only half-size feet, or parts
// that rest on them, can stand between grid lines.
export function stride(items, part, specs) {
  const fine = (id) => specs.get(id)?.foot === half;
  return fine(part) || items.some((item) => fine(item.part)) ? half : 1;
}
// The back left corner of a part, where its magnet pattern starts, once turned.
function anchored({ item, x, y, w, d }, from) {
  const right = item.turn === 1 || item.turn === 2,
    front = item.turn === 2 || item.turn === 3;
  return (
    Number.isInteger((right ? x + w : x) - from.x) &&
    Number.isInteger((front ? y + d : y) - from.y)
  );
}
// Where one side of a quarter lies, across or along the grid.
const edge = (x, y, dx, dy) => (dx ? x + (dx > 0) * half : y + (dy > 0) * half);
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

// Set one item down on what is already there. `surface` maps each half-cell
// square to the topmost part on it. Returns the item with its height, its
// layer, what it stands on, which of its sides are held in place, and an error
// if it can't stand there.
export function land(item, specs, grid, surface) {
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
  // What each whole foot stands in. A foot can't straddle a wall or a lip.
  const seats = new Map();
  const below = new Set(),
    points = [];
  const socket = (n, from = 0) => from + Math.floor(n - from);
  // Feet with one magnet each only line up with the sockets' in some spots.
  const magnetsOff = (from) =>
    !!spec.magnets && spec.foot === half && !anchored(p, from);
  for (const [x, y] of quarters(p)) {
    if (x < 0 || y < 0 || x >= grid.width || y >= grid.depth) outside = true;
    const under = surface.get(x + "," + y);
    if (spec.foot !== half) {
      const foot = Math.floor(x - p.x) + "," + Math.floor(y - p.y);
      const seat =
        under && !under.spec.grid
          ? under
          : socket(x, under?.x) + "," + socket(y, under?.y);
      if (!seats.has(foot)) seats.set(foot, seat);
      else if (seats.get(foot) !== seat) p.misfit = true;
    }
    if (!under) {
      onPlate = true;
      for (const [name, [dx, dy]] of Object.entries(directions))
        if (isWall(edge(x, y, dx, dy), dx ? grid.width : grid.depth))
          p.held.add(name);
      continue;
    }
    below.add(under);
    if (!under.spec.hollow)
      points.push([x, y], [x + half, y], [x, y + half], [x + half, y + half]);
    for (const [name, [dx, dy]] of Object.entries(directions)) {
      if (under.spec.grid) {
        // The same walls, measured from the riser's own corner.
        if (isWall(edge(x - under.x, y - under.y, dx, dy))) p.held.add(name);
        continue;
      }
      if (covers(under, x + dx * half, y + dy * half)) continue;
      const a = x + (dx > 0) * half,
        b = y + (dy > 0) * half;
      const ends = [
        [a, b],
        [a + Math.abs(dy) * half, b + Math.abs(dx) * half],
      ];
      // A finger cutout leaves nothing to rest on or lean against.
      const [first, last] = ends.map((end) => lipGap(under, name, ...end));
      if (!first || first !== last) p.held.add(name);
      points.push(...ends.filter((_, i) => ![first, last][i]));
    }
  }
  p.below = [...below];
  if (below.size) {
    p.layer = 1 + Math.max(...p.below.map((b) => b.layer));
    p.z = Math.max(...p.below.map((b) => b.top));
  }
  p.top = p.z + spec.height;
  p.error = problem();
  return p;

  // The first reason why the item can't stand here, as a sentence for the user.
  function problem() {
    const name = quote(spec.name);
    const advice = spec.hollow ? " Turn on Half-cell sizes for it." : "";
    if (spec.error) return name + " " + spec.error + ".";
    if (outside) return name + " goes past the edge of the baseplate.";
    if (!below.size) {
      if (p.misfit)
        return (
          name + " has whole feet, so it can’t sit between grid lines." + advice
        );
      p.magnetsOff = !!grid.magnets && magnetsOff({ x: 0, y: 0 });
      return;
    }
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
    if (p.misfit)
      return (
        name +
        " has whole feet, and one would straddle the edge of a part below." +
        advice
      );
    if (!balanced(p, points))
      return (
        name +
        " would tip into " +
        quote(p.below[0].spec.name) +
        ". It needs the lip on opposite sides."
      );
    p.magnetsOff = p.below.some(
      (b) => b.spec.grid && b.spec.magnets && magnetsOff(b),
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

// Land all items from the bottom up.
export function stack(items, specs, grid) {
  const surface = new Map();
  const placed = items.map((item) => {
    const p = land(item, specs, grid, surface);
    for (const [x, y] of quarters(p)) surface.set(x + "," + y, p);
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
// Whole feet can't use a half cell at the edge, unless they already stand on
// something between grid lines.
function clamp(n, size, limit, { foot }) {
  if (foot !== half && Number.isInteger(n)) limit = Math.floor(limit);
  return Math.max(0, Math.min(limit - size, n));
}

// Lift a stack and set it down elsewhere. The caller checks the result, since
// an invalid spot is still worth previewing. moved[0] is the item itself.
export function moveTo(items, item, x, y, specs, grid) {
  const group = carried(settle(items, specs, grid), item);
  const [base] = group;
  const dx = clamp(x, base.w, grid.width, base.spec) - base.x,
    dy = clamp(y, base.d, grid.depth, base.spec) - base.y;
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
    reason,
    misfit;
  const unit = stride(items, item.part, specs);
  for (let n = unit; ; n += unit) {
    const move = moveTo(
      items,
      item,
      item.x + n * dx,
      item.y + n * dy,
      specs,
      grid,
    );
    const [{ x, y }] = move.moved;
    // Stop once the edge keeps the stack from getting any further.
    if ((x - last.x) * dx + (y - last.y) * dy <= 0)
      return { reason: reason ?? misfit };
    last = { x, y };
    const bad = settle(move.items, specs, grid).find(
      (p) => p.error && move.moved.includes(p.item),
    );
    if (!bad) return { move };
    if (bad.misfit) misfit ??= bad.error;
    else reason ??= bad.error;
  }
}
// Turn a stack clockwise as seen from above.
export function rotate(items, item, specs, grid) {
  const group = carried(settle(items, specs, grid), item);
  const [base] = group;
  const x = clamp(base.x, base.d, grid.width, base.spec),
    y = clamp(base.y, base.w, grid.depth, base.spec);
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
  const unit = stride(items, part, specs);
  let loose, reason;
  for (const t of [turn, (turn + 1) % 4])
    for (let y = 0; y < grid.depth; y += unit)
      for (let x = 0; x < grid.width; x += unit) {
        const item = { part, x, y, turn: t };
        const p = land(item, specs, grid, surface);
        if (p.layer !== layer) continue;
        if (p.error) {
          if (!p.misfit && x + p.w <= grid.width && y + p.d <= grid.depth)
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
