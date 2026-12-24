// Pockets that overlap join into one.
import { test } from "node:test";
import assert from "node:assert/strict";
import refs from "./fixtures/reference.json" with { type: "json" };
import { cutPlan, layout } from "../src/static/engine/layout.js";
import { parts } from "../src/static/engine/engine.js";
import { carry, circle, hole, rectangle, size } from "../src/static/shapes.js";

const close = (a, b, e = 0.001) =>
  assert.ok(Math.abs(a - b) <= e, `${a} differs from ${b} by more than ${e}`);
const item = (points, x, y, overrides = {}) => ({
  points,
  name: "Pocket",
  x,
  y,
  depth: 5,
  gap: 0,
  angle: 0,
  finger: "off",
  diameter: 20,
  fingerDepth: 5,
  fx: 0,
  fy: 0,
  ...overrides,
});
const design = (items, overrides = {}) => ({
  ...refs.flushFalse.data.cutout,
  lip: false,
  insert: false,
  labels: [],
  bandMM: 0,
  floor: 2,
  spacing: 2,
  bodyMM: 28,
  frame: { cols: 3, rows: 2 },
  items,
  ...overrides,
});
const ringArea = (points) =>
  points.reduce((sum, [x, y], i) => {
    const [u, v] = points[(i + 1) % points.length];
    return sum + x * v - y * u;
  }, 0) / 2;
// Material left in the printed tray.
function printed(items) {
  const cutout = design(items);
  const [{ spec }] = cutPlan({ ...refs.flushFalse.data, cutout }).pieces;
  let sum = 0;
  for (const { v, f } of parts(spec))
    for (let i = 0; i < f.length; i += 3) {
      const [[a, b, c], [d, e, g], [h, j, k]] = [0, 1, 2].map((n) =>
        v.subarray(3 * f[i + n], 3 * f[i + n] + 3),
      );
      sum += a * (e * k - g * j) - b * (d * k - g * h) + c * (d * j - e * h);
    }
  return sum / 6;
}
// A T of two 10 × 40 bars.
const tee = (options) => [
  item(rectangle(40, 10), 40, 20, options),
  item(rectangle(10, 40), 40, 38, options),
];

test("overlapping shapes join into one outline", () => {
  const result = layout(design([...tee(), item(circle(10), 90, 40)]));
  assert.equal(result.error, "");
  assert.deepEqual(result.bad, []);
  const [{ items, paths }, ...others] = result.joined;
  assert.equal(others.length, 0);
  assert.deepEqual(items, [0, 1]);
  assert.equal(paths.length, 1);
  // The bars share a 10 × 7 mm patch.
  close(Math.abs(ringArea(paths[0])), 2 * 400 - 70);
  close(Math.min(...paths[0].map(([x]) => x)), 20);
});
test("a joined pocket is cut once, and each shape keeps its depth", () => {
  const one = printed(tee()),
    deep = printed(tee({ depth: 15 }));
  close(one - deep, 730 * 10, 1);
  const [bar, stem] = tee();
  const stepped = printed([bar, { ...stem, depth: 15 }]);
  close(one - stepped, 400 * 10, 1);
});
test("shapes around a gap leave the middle standing", () => {
  const bars = [
    item(rectangle(40, 6), 40, 20),
    item(rectangle(40, 6), 40, 54),
    item(rectangle(6, 40), 23, 37),
    item(rectangle(6, 40), 57, 37),
  ];
  const { joined, error } = layout(design(bars));
  assert.equal(error, "");
  assert.deepEqual(joined[0].items, [0, 1, 2, 3]);
  assert.equal(joined[0].paths.length, 2);
});
test("only the pocket that is too close to a joined one is a conflict", () => {
  // The stem and the circle are close, but only the bar joins the stem.
  const near = item(circle(10), 51, 45);
  const result = layout(design([...tee(), near]));
  assert.match(result.error, /too close/);
  assert.deepEqual(result.bad, [1, 2]);
  // Shapes in one pocket may be close, once a third one joins them.
  const bridge = item(rectangle(20, 5), 48, 55);
  const { bad, joined } = layout(design([...tee(), near, bridge]));
  assert.deepEqual(bad, [1, 2]);
  near.y = 50;
  assert.equal(layout(design([...tee(), near, bridge])).error, "");
  assert.equal(joined.length, 1);
});
test("shapes that only touch do not join", () => {
  const sides = [
    item(rectangle(20, 20), 30, 40),
    item(rectangle(20, 20), 50, 40),
  ];
  const result = layout(design(sides));
  assert.deepEqual([result.bad, result.joined], [[0, 1], []]);
  sides[1].x -= 0.5;
  assert.equal(layout(design(sides)).error, "");
});
test("finger recesses and hole grids can join too", () => {
  const grid = item(hole("circle", 8), 60, 40, {
    grid: { columns: 3, rows: 2, wall: 2 },
  });
  const tray = item(rectangle(60, 12), 60, 40);
  const { joined, error } = layout(design([grid, tray]));
  assert.equal(error, "");
  assert.deepEqual(joined[0].items, [0, 1]);
  const gripped = item(rectangle(10, 30), 40, 40, { finger: "auto" });
  const beside = item(rectangle(8, 8), 54, 40);
  assert.equal(layout(design([gripped, beside])).joined.length, 1);
});
test("auto arrange moves and turns a joined pocket as one", () => {
  const config = design(
    [
      item(rectangle(100, 10), 80, 60, { angle: 30 }),
      item(circle(20), 80, 60),
      item(circle(20), 20, 20),
      // Added a moment ago, so it has no place yet.
      item(circle(20), 80, 60),
    ],
    { frame: { cols: 5, rows: 4 } },
  );
  const { joined, positions, error, cols, rows } = layout(config, {
    joined: 3,
  });
  assert.equal(error, "");
  assert.deepEqual(
    joined.map(({ items }) => items),
    [[0, 1]],
  );
  assert.ok(cols * rows < 9);
  const [bar, middle] = positions;
  close(Math.hypot(bar.x - middle.x, bar.y - middle.y), 0, 1e-6);
  // Turning keeps the shapes in line with each other.
  close((middle.angle - bar.angle + 720) % 360, 330, 1e-6);
  const apart = layout(config, true);
  assert.deepEqual(apart.joined, []);
});
test("shapes that move together keep their arrangement", () => {
  const from = { x: 10, y: 10, angle: 0 },
    other = { x: 20, y: 10, angle: 350 };
  assert.deepEqual(carry(from, { ...from, x: 13, y: 8 }, other), {
    x: 23,
    y: 8,
    angle: 350,
  });
  const turned = carry(from, { ...from, angle: 90 }, other);
  close(turned.x, 10);
  close(turned.y, 20);
  close(turned.angle, 80);
  // The joined outline has the same size afterwards.
  const [bar, stem] = tee();
  const to = { x: 60, y: 40, angle: 90 };
  const after = layout(
    design([
      { ...bar, ...to },
      { ...stem, ...carry(bar, to, stem) },
    ]),
  );
  const before = layout(design([bar, stem]));
  const [w, h] = size(before.joined[0].paths[0]);
  const [u, v] = size(after.joined[0].paths[0]);
  close(u, h);
  close(v, w);
});
test("auto arrange keeps a group together, even without overlap", () => {
  const items = [
    item(circle(20), 20, 30, { group: 1 }),
    item(circle(60), 90, 60),
    item(rectangle(10, 20), 60, 40, { group: 1, angle: 20 }),
  ];
  const { positions, error } = layout(design(items), { joined: 3 });
  assert.equal(error, "");
  const turn = positions[0].angle;
  const expected = carry(items[0], { ...positions[0], angle: turn }, items[2]);
  for (const key of ["x", "y", "angle"])
    close(positions[2][key], expected[key], 1e-6);
});
test("copies that stay together find room as one", () => {
  const kept = tee();
  const config = design([...kept, ...tee(), item(circle(8), 0, 0)]);
  const { positions, joined, error } = layout(config, {
    keep: 2,
    sets: [[2, 3]],
  });
  assert.equal(error, "");
  kept.forEach(({ x, y }, i) =>
    assert.deepEqual([positions[i].x, positions[i].y], [x, y]),
  );
  assert.deepEqual(
    joined.map(({ items }) => items),
    [
      [0, 1],
      [2, 3],
    ],
  );
  close(positions[3].x - positions[2].x, 0, 1e-9);
  close(positions[3].y - positions[2].y, 18, 1e-9);
  // They also stay together when everything is arranged before they have room.
  const all = layout(config, { joined: 2, sets: [[2, 3]] });
  assert.equal(all.error, "");
  assert.equal(all.joined.length, 2);
});
