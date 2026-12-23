import { test } from "node:test";
import assert from "node:assert/strict";
import refs from "./fixtures/reference.json" with { type: "json" };
import { layout } from "../src/static/engine/layout.js";
import { place } from "../src/static/engine/packing.js";
import { circle, rectangle } from "../src/static/shapes.js";

const item = (points, x = 0, y = 0, overrides = {}) => ({
  points,
  name: "Pocket",
  x,
  y,
  depth: 5,
  gap: 0.5,
  angle: 0,
  finger: "off",
  diameter: 20,
  fingerDepth: 5,
  fx: 0,
  fy: 0,
  ...overrides,
});
const design = (items, cols, rows, overrides = {}) => ({
  ...refs.flushFalse.data.cutout,
  lip: false,
  insert: false,
  labels: [],
  bandMM: 0,
  floor: 2,
  spacing: 2,
  bodyMM: undefined,
  frame: { cols, rows },
  items,
  ...overrides,
});
// Add the last items and check that every earlier one stays exactly in place.
function add(config, keep) {
  const result = layout(config, { keep });
  config.items.slice(0, keep).forEach(({ x, y, angle }, i) => {
    assert.deepEqual(result.positions[i], { x, y, angle });
  });
  // Pinning the returned tray must not move anything either.
  const again = layout({
    ...config,
    frame: { cols: result.cols, rows: result.rows },
    items: config.items.map((o, i) => ({ ...o, ...result.positions[i] })),
  });
  assert.deepEqual(again.positions, result.positions);
  return result;
}

test("a new pocket uses free space in the current tray", () => {
  const kept = [
    item(rectangle(20, 30), 60, 20),
    item(circle(18), 14, 28, { angle: 30 }),
  ];
  const result = add(design([...kept, item(rectangle(15, 15))], 2, 1), 2);
  assert.deepEqual([result.cols, result.rows, result.error], [2, 1, ""]);
});
test("the tray grows by the fewest cells when there is no room", () => {
  const kept = item(rectangle(36, 36), 20.75, 20.75);
  for (const [points, cols, rows] of [
    [rectangle(30, 30), 1, 2],
    [rectangle(30, 70), 1, 3],
    [rectangle(200, 20), 6, 1],
  ]) {
    const result = add(design([kept, item(points)], 1, 1), 1);
    assert.deepEqual(
      [result.cols, result.rows, result.error],
      [cols, rows, ""],
    );
  }
});
test("several photo outlines are placed together without overlaps", () => {
  const kept = item(circle(30), 60, 22);
  const added = [12, 25, 18, 30].map((n) => item(rectangle(n, 2 * n)));
  const result = add(design([kept, ...added], 2, 1), 1);
  assert.equal(result.error, "");
});
test("finger recesses and rotation count towards the space needed", () => {
  const kept = item(rectangle(20, 30), 26, 20, { finger: "auto" });
  const added = item(rectangle(10, 50), 0, 0, { angle: 45, finger: "auto" });
  const result = add(design([kept, added], 1, 1), 1);
  assert.equal(result.error, "");
  assert.equal(result.positions[1].angle, 45);
});
test("new pockets stay clear of labels", () => {
  const labels = [{ text: "BITS", size: 8, angle: 90, x: 20, y: 20 }];
  const kept = item(rectangle(12, 30), 70, 20);
  const config = design([kept, item(rectangle(20, 30))], 2, 1, { labels });
  const result = add(config, 1);
  assert.equal(result.error, "");
  assert.deepEqual([result.labels[0].x, result.labels[0].y], [20, 20]);
});
test("a layout without a pinned tray keeps its centered position", () => {
  const kept = item(rectangle(20, 20), 20.75, 20.75);
  const config = design([kept, item(circle(25))], 1, 1, { frame: undefined });
  assert.equal(add(config, 1).error, "");
});
test("a full tray reports a conflict and leaves the layout alone", () => {
  const kept = item(rectangle(490, 490), 251.75, 251.75);
  const result = add(design([kept, item(rectangle(20, 20))], 12, 12), 1);
  assert.deepEqual(result.bad, [0, 1]);
  assert.match(result.error, /No room/);
  assert.deepEqual([result.unplaced, result.joined], [true, []]);
  assert.equal(
    place([[0, 0, 500, 500]], [[20, 20]], 2, { cols: 12, rows: 12 }, () => [
      0, 0, 500, 500,
    ]),
    undefined,
  );
});
