// Suggest a layout for a drawer, free of any DOM or rendering. Parts go side by
// side first. If asked, the ones left over are stacked on parts with a lip.
import { cells, footprint, land, stack } from "./arrangement.js";
import { magnetHole, ledge, plateBase } from "./engine/magnets.js";

export const lipHeight = 3.8;
const maxItems = 500;
// Enough to settle nearly every drawer while the window stays responsive.
const searchLimit = 60000;
const area = ({ width, depth }) => width * depth;
const tall = (spec) => spec.height + (spec.lip ? lipHeight : 0);
const carries = (spec) => spec.lip && !spec.raised;

function better(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

// The room above the baseplate for a drawer of this inside height.
export function headroom(height, { style, magnets }, tabs) {
  return height - plateBase(style, magnetHole(magnets), tabs) - ledge;
}

// Free cells as one bit mask per row, so testing a spot is quick.
function board({ width, depth }) {
  const rows = Array(depth).fill(0);
  const mask = (x, w) => ((1 << w) - 1) << x;
  return {
    rows,
    fits(x, y, w, d) {
      if (x + w > width || y + d > depth) return false;
      const m = mask(x, w);
      for (let j = y; j < y + d; j++) if (rows[j] & m) return false;
      return true;
    },
    toggle(x, y, w, d) {
      const m = mask(x, w);
      for (let j = y; j < y + d; j++) rows[j] ^= m;
    },
  };
}
function largestGap(grid, spots) {
  const { fits, toggle } = board(grid);
  for (const { x, y, w, d } of spots) toggle(x, y, w, d);
  let most = 0;
  for (let y = 0; y < grid.depth; y++)
    for (let x = 0; x < grid.width; x++)
      for (let w = 1; x + w <= grid.width; w++)
        for (let d = 1; fits(x, y, w, d); d++) most = Math.max(most, w * d);
  return most;
}

// Pack rectangles on the plate. `shapes` holds { w, d, count, straight }. Both
// ways of turning a size are counted together, and `straight` copies were
// designed as w × d. Returns spots as { shape, x, y, w, d }.
function pack(shapes, grid) {
  const total = shapes.reduce((n, s) => n + s.w * s.d * s.count, 0);
  const room = grid.width * grid.depth;
  const goal = Math.min(total, room);
  const turns = ({ w, d }) =>
    w === d
      ? [[w, d]]
      : [
          [w, d],
          [d, w],
        ];
  const covered = (spots) => spots.reduce((n, { w, d }) => n + w * d, 0);
  // How many parts can stay the way they were designed.
  const natural = (spots) =>
    shapes.reduce((n, shape) => {
      const own = spots.filter((spot) => spot.shape === shape);
      const straight = own.filter(({ w }) => w === shape.w).length;
      return (
        n +
        Math.min(straight, shape.straight) +
        Math.min(own.length - straight, shape.count - shape.straight)
      );
    }, 0);
  let best = [],
    score = [0, 0, 0, 0];
  function offer(spots) {
    const next = [
      covered(spots),
      spots.length,
      natural(spots),
      largestGap(grid, spots),
    ];
    if (better(next, score)) [best, score] = [spots, next];
  }

  // Several simple passes give tidy results and usually fit everything.
  const orders = [
    (s) => s.w * s.d,
    (s) => Math.max(s.w, s.d),
    (s) => s.d,
    (s) => s.w,
  ];
  const rules = [
    ({ x, y }) => [y, x],
    ({ x, y, d }) => [y + d, x],
    ({ x, y }) => [x, y],
    ({ x, y, w }) => [x + w, y],
  ];
  for (const order of orders)
    for (const rule of rules)
      for (const upright of [true, false]) {
        const { fits, toggle } = board(grid);
        const spots = [];
        const sorted = shapes
          .slice()
          .sort((a, b) => order(b) - order(a) || b.w * b.d - a.w * a.d);
        for (const shape of sorted)
          for (let n = 0; n < shape.count; n++) {
            let choice, key;
            const ways = turns(shape);
            if (n >= shape.straight) ways.reverse();
            for (const [w, d] of ways) {
              if (upright && choice) break;
              for (let y = 0; y < grid.depth; y++)
                for (let x = 0; x < grid.width; x++) {
                  if (!fits(x, y, w, d)) continue;
                  const spot = { shape, x, y, w, d };
                  const k = rule(spot);
                  if (!choice || better(key, k)) [choice, key] = [spot, k];
                }
            }
            if (!choice) break;
            toggle(choice.x, choice.y, choice.w, choice.d);
            spots.push(choice);
          }
        offer(spots);
      }
  if (score[0] === goal) return best;

  // Otherwise search: fill the first free cell with each size in turn, or
  // leave it empty, and give up on branches that can't beat the best so far.
  const { rows, fits, toggle } = board(grid);
  const sizes = shapes
    .map((shape) => ({ shape, left: shape.count }))
    .sort((a, b) => b.shape.w * b.shape.d - a.shape.w * a.shape.d);
  const spots = [];
  let steps = 0;
  function fill(from, used, empty) {
    if (used > score[0]) offer(spots.slice());
    if (score[0] === goal || ++steps > searchLimit) return;
    if (room - empty <= score[0]) return;
    let at = from;
    while (
      at < room &&
      rows[Math.floor(at / grid.width)] & (1 << (at % grid.width))
    )
      at++;
    if (at === room) return;
    const x = at % grid.width,
      y = Math.floor(at / grid.width);
    for (const size of sizes) {
      if (!size.left) continue;
      for (const [w, d] of turns(size.shape)) {
        if (!fits(x, y, w, d)) continue;
        size.left--;
        toggle(x, y, w, d);
        spots.push({ shape: size.shape, x, y, w, d });
        fill(at + w, used + w * d, empty);
        spots.pop();
        toggle(x, y, w, d);
        size.left++;
        if (score[0] === goal || steps > searchLimit) return;
      }
    }
    toggle(x, y, 1, 1);
    fill(at + 1, used, empty + 1);
    toggle(x, y, 1, 1);
  }
  fill(0, 0, 0);
  return best;
}

// Pack copies side by side and give each spot back to a part of that size.
function flat(copies, specs, grid) {
  const shapes = new Map();
  for (const part of copies) {
    const { width, depth } = specs.get(part);
    const key = [width, depth].sort((a, b) => a - b).join();
    if (!shapes.has(key))
      shapes.set(key, {
        w: width,
        d: depth,
        count: 0,
        straight: 0,
        copies: [],
      });
    const shape = shapes.get(key);
    shape.count++;
    if (width === shape.w) shape.straight++;
    shape.copies.push(part);
  }
  const spots = pack([...shapes.values()], grid).sort(
    (a, b) => a.y - b.y || a.x - b.x,
  );
  return spots.map(({ shape, x, y, w, d }) => {
    // Keep parts the way they were designed where possible, so labels face
    // the front. The same size can also be drawn turned.
    const straight = shape.copies.findIndex((id) => {
      const spec = specs.get(id);
      return spec.width === w && spec.depth === d;
    });
    const [part] = shape.copies.splice(Math.max(0, straight), 1);
    return { part, x, y, turn: straight < 0 ? 1 : 0 };
  });
}

// Add copies one by one on the lowest spot that locks them on every side.
function grow(items, queue, specs, grid, limit) {
  items = [...items];
  const { surface } = stack(items, specs, grid);
  let waiting = queue,
    top = 0;
  for (let progress = true; progress && waiting.length;) {
    progress = false;
    const next = [];
    const stuck = new Set();
    for (const part of waiting) {
      if (stuck.has(part) || items.length >= maxItems) {
        next.push(part);
        continue;
      }
      const spec = specs.get(part);
      let choice, key;
      for (const turn of spec.width === spec.depth ? [0] : [0, 1]) {
        const [w, d] = footprint({ turn }, spec);
        for (let y = 0; y + d <= grid.depth; y++)
          for (let x = 0; x + w <= grid.width; x++) {
            const p = land({ part, x, y, turn }, specs, grid, surface);
            if (p.error || p.held.size < 4 || p.z + tall(spec) > limit)
              continue;
            const k = [p.z, turn, y, x];
            if (!choice || better(key, k)) [choice, key] = [p, k];
          }
      }
      if (!choice) {
        stuck.add(part);
        next.push(part);
        continue;
      }
      for (const [x, y] of cells(choice)) surface.set(x + "," + y, choice);
      items.push(choice.item);
      top = Math.max(top, choice.top);
      stuck.clear();
      progress = true;
    }
    waiting = next;
  }
  return { items, top };
}

function without(copies, items) {
  const rest = copies.slice();
  for (const { part } of items) rest.splice(rest.indexOf(part), 1);
  return rest;
}

// `wanted` lists { part, count }. Returns the items of a layout, and what was
// left out with the reason for each part.
export function autofill(
  wanted,
  specs,
  grid,
  { stacking = false, limit = Infinity } = {},
) {
  const reasons = new Map();
  for (const { part } of wanted) {
    const spec = specs.get(part);
    const fits = [0, 1].some((turn) => {
      const [w, d] = footprint({ turn }, spec);
      return w <= grid.width && d <= grid.depth;
    });
    if (spec.error) reasons.set(part, spec.error);
    else if (!fits) reasons.set(part, "is larger than the drawer");
    else if (tall(spec) > limit)
      reasons.set(part, "is too tall for the drawer");
  }
  const copies = wanted.flatMap(({ part, count }) =>
    reasons.has(part) ? [] : Array(count).fill(part),
  );
  let items = flat(copies, specs, grid);
  if (stacking && items.length < copies.length) {
    const size = (part) => area(specs.get(part));
    const big = (a, b) => size(b) - size(a);
    // Anything without a lip is best kept for the top of a stack.
    const bases = copies.filter((part) => carries(specs.get(part)));
    const bearing = (a, b) =>
      carries(specs.get(b)) - carries(specs.get(a)) || big(a, b);
    const starts = [items, flat(bases, specs, grid), []];
    // Fewer stacks leave room on the plate for parts that can't go on top.
    // Take turns between the parts, so every size gets a stack of its own.
    const seen = new Map();
    const turn = new Map(
      bases.map((part, i) => {
        seen.set(part, (seen.get(part) ?? 0) + 1);
        return [i, seen.get(part)];
      }),
    );
    const spread = [...bases.keys()]
      .sort((a, b) => turn.get(a) - turn.get(b) || big(bases[a], bases[b]))
      .map((i) => bases[i]);
    const others = copies.filter((part) => !carries(specs.get(part)));
    const tries = Math.min(5, bases.length - 1);
    for (let i = tries; i > 0; i--) {
      const count = Math.ceil((i * (bases.length - 1)) / tries);
      starts.push(flat([...spread.slice(0, count), ...others], specs, grid));
    }
    let score;
    search: for (const start of starts)
      for (const order of [bearing, big]) {
        const rest = without(copies, start).sort(order);
        const result = grow(start, rest, specs, grid, limit);
        const next = [
          result.items.reduce((n, { part }) => n + size(part), 0),
          result.items.length,
          -result.top,
        ];
        if (!score || better(next, score))
          [items, score] = [result.items, next];
        if (items.length === copies.length) break search;
      }
  }
  const placed = new Map();
  for (const { part } of items) placed.set(part, (placed.get(part) ?? 0) + 1);
  const left = wanted
    .map(({ part, count }) => ({
      part,
      count: count - (placed.get(part) ?? 0),
      full: !reasons.has(part),
      reason: reasons.get(part) ?? "has no room left",
    }))
    .filter(({ count }) => count > 0);
  return { items, left };
}
