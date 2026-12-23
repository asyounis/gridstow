// Suggest a layout for a drawer, free of any DOM or rendering. Parts go side by
// side first. If asked, the ones left over are stacked on parts with a lip.
import { lipHeight, maxItems } from "./engine/grid.js";
import { footprint, half, land, quarters, stack } from "./arrangement.js";
import { magnetHole, ledge, plateBase } from "./engine/magnets.js";

// Enough to settle nearly every drawer while the window stays responsive.
const searchLimit = 60000;
const area = ({ width, depth }) => width * depth;
const tall = (spec) => spec.height + (spec.lip ? lipHeight : 0);
const carries = (spec) => spec.lip && !spec.raised;

// Compare two scores by their first number that differs. Higher wins.
function better(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return false;
}

// The room above the baseplate for a drawer of this inside height.
export function headroom(height, { style, magnets }, tabs) {
  return height - plateBase(style, magnetHole(magnets), tabs) - ledge;
}

// Whole cells are quicker to search. Half-size boxes and half squares on the
// plate need half cells.
function unitFor(parts, specs, { width, depth }) {
  const whole =
    Number.isInteger(width) &&
    Number.isInteger(depth) &&
    parts.every((part) => specs.get(part).foot !== half);
  return whole ? 1 : half;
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
// The largest empty rectangle in cells. Leftover space is more useful in one
// piece. `depths` counts the free cells in a row upward from here.
function largestGap(rows, width) {
  const depths = Array(width).fill(0);
  let most = 0;
  for (const row of rows) {
    for (let x = 0; x < width; x++)
      depths[x] = row & (1 << x) ? 0 : depths[x] + 1;
    for (let x = 0; x < width; x++)
      for (let i = x, d = Infinity; i < width && depths[i]; i++) {
        d = Math.min(d, depths[i]);
        most = Math.max(most, d * (i - x + 1));
      }
  }
  return most;
}
// Sides that end inside a socket with nothing beside them, so the part slides.
function looseSides(rows, { width, depth }, step, spots) {
  const taken = (x, y) =>
    x >= 0 && y >= 0 && x < width && y < depth && !!(rows[y] & (1 << x));
  let loose = 0;
  for (const { x, y, w, d } of spots) {
    for (const [line, beside] of [
      [x, x - 1],
      [x + w, x + w],
    ])
      if (line % step && line !== width)
        loose += !Array.from({ length: d }, (_, i) =>
          taken(beside, y + i),
        ).some(Boolean);
    for (const [line, beside] of [
      [y, y - 1],
      [y + d, y + d],
    ])
      if (line % step && line !== depth)
        loose += !Array.from({ length: w }, (_, i) =>
          taken(x + i, beside),
        ).some(Boolean);
  }
  return loose;
}

// Pack rectangles on the plate. `shapes` holds { w, d, count, straight, step }.
// Both ways of turning a size are counted together, and `straight` copies were
// designed as w × d. All sizes are whole numbers: cells with a `socket` of 1, or
// half cells with a `socket` of 2. A shape can stand on multiples of its `step`.
// Returns spots as { shape, x, y, w, d }.
function pack(shapes, grid, socket) {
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
    score = [0, 0, 0, 0, 0];
  function offer(spots) {
    const { rows, toggle } = board(grid);
    for (const { x, y, w, d } of spots) toggle(x, y, w, d);
    // In order of importance: cells covered, parts placed, no loose sides,
    // parts facing the way they were designed, and the space left in one piece.
    const next = [
      covered(spots),
      spots.length,
      -looseSides(rows, grid, socket, spots),
      natural(spots),
      largestGap(rows, grid.width),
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
  // Which free spot to take: from the back, the shortest reach to the front,
  // from the left, or the shortest reach to the right.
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
              for (let y = 0; y < grid.depth; y += shape.step)
                for (let x = 0; x < grid.width; x += shape.step) {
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
      const { step } = size.shape;
      if (!size.left || x % step || y % step) continue;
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
  const unit = unitFor(copies, specs, grid);
  const shapes = new Map();
  for (const part of copies) {
    const { foot = 1, ...spec } = specs.get(part);
    const [width, depth] = [spec.width / unit, spec.depth / unit];
    const key = [...[width, depth].sort((a, b) => a - b), foot].join();
    if (!shapes.has(key))
      shapes.set(key, {
        w: width,
        d: depth,
        count: 0,
        straight: 0,
        step: foot / unit,
        copies: [],
      });
    const shape = shapes.get(key);
    shape.count++;
    if (width === shape.w) shape.straight++;
    shape.copies.push(part);
  }
  const spots = pack(
    [...shapes.values()],
    { width: grid.width / unit, depth: grid.depth / unit },
    1 / unit,
  ).sort((a, b) => a.y - b.y || a.x - b.x);
  return spots.slice(0, maxItems).map(({ shape, x, y, w, d }) => {
    // Keep parts the way they were designed where possible, so labels face
    // the front. The same size can also be drawn turned.
    const straight = shape.copies.findIndex((id) => {
      const spec = specs.get(id);
      return spec.width === w * unit && spec.depth === d * unit;
    });
    const [part] = shape.copies.splice(Math.max(0, straight), 1);
    return { part, x: x * unit, y: y * unit, turn: straight < 0 ? 1 : 0 };
  });
}

// The height a part would stand at, or -1 where it can't. This rules out most
// spots quickly, and `land` then applies the exact rules to the rest.
function level(surface, columns, x, y, w, d) {
  const first = surface[y * columns + x];
  for (let j = y; j < y + d; j++)
    for (let i = x; i < x + w; i++) {
      const under = surface[j * columns + i];
      if (!under !== !first) return -1;
      if (
        under &&
        (!carries(under.spec) || Math.abs(under.top - first.top) > 1)
      )
        return -1;
    }
  return first?.top ?? 0;
}
// Add copies one by one on the lowest spot that locks them on every side.
// Half-size boxes on the plate can stand loose, like when they go side by side.
function grow(items, queue, specs, grid, limit) {
  items = [...items];
  const { surface, placed } = stack(items, specs, grid);
  const ids = [...items.map((item) => item.part), ...queue];
  const unit = unitFor(ids, specs, grid);
  const columns = grid.width / unit,
    rows = grid.depth / unit;
  const tops = Array(columns * rows);
  function cover(p) {
    for (const [x, y] of quarters(p)) {
      surface.set(x + "," + y, p);
      tops[Math.floor(y / unit) * columns + Math.floor(x / unit)] = p;
    }
  }
  placed.forEach(cover);
  let waiting = queue,
    top = Math.max(0, ...placed.map((p) => p.top));
  // The lowest spot, then the first one from the back left.
  function lowest(part) {
    const spec = specs.get(part);
    let best, z, loose;
    for (const turn of spec.width === spec.depth ? [0] : [0, 1]) {
      const [w, d] = footprint({ turn }, spec);
      for (let y = 0; y + d <= grid.depth; y += unit)
        for (let x = 0; x + w <= grid.width; x += unit) {
          const at = level(
            tops,
            columns,
            x / unit,
            y / unit,
            w / unit,
            d / unit,
          );
          if (at < 0 || at + tall(spec) > limit) continue;
          if (best && (at > z || (at === z && !loose))) continue;
          const p = land({ part, x, y, turn }, specs, grid, surface);
          const slides = 4 - p.held.size;
          if (p.error || (slides && p.z) || p.z + tall(spec) > limit) continue;
          if (best && p.z === z && slides >= loose) continue;
          [best, z, loose] = [p, p.z, slides];
        }
    }
    return best;
  }
  for (let progress = true; progress && waiting.length;) {
    progress = false;
    const next = [];
    const stuck = new Set();
    for (const part of waiting) {
      const choice =
        stuck.has(part) || items.length >= maxItems ? null : lowest(part);
      if (!choice) {
        stuck.add(part);
        next.push(part);
        continue;
      }
      cover(choice);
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
    // Stacking on the fullest plate isn't always best, so also start from only
    // the parts that can carry others, and from an empty plate.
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
  const most = items.length >= maxItems;
  const left = wanted
    .map(({ part, count }) => ({
      part,
      count: count - (placed.get(part) ?? 0),
      full: !most && !reasons.has(part),
      reason:
        reasons.get(part) ??
        (most
          ? `goes over the limit of ${maxItems} parts in one layout`
          : "has no room left"),
    }))
    .filter(({ count }) => count > 0);
  return { items, left };
}
