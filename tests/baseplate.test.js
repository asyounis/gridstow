import { test } from "node:test";
import assert from "node:assert/strict";
import { layout, baseplate } from "../src/static/baseplate.js";

test("exact sizes leave no padding", () => {
  assert.deepEqual(layout(210, 168, 1, 1), {
    pitch: 42,
    widthMM: 210,
    depthMM: 168,
    width: 5,
    depth: 4,
    left: 0,
    right: 0,
    back: 0,
    front: 0,
  });
});
test("alignment decides which side gets the leftover space", () => {
  for (const [align, start, end] of [
    [0, 0, 10],
    [1, 5, 5],
    [2, 10, 0],
  ]) {
    const x = layout(220, 42, align, 1);
    assert.deepEqual([x.width, x.left, x.right], [5, start, end]);
    const y = layout(42, 220, 1, align);
    assert.deepEqual([y.depth, y.back, y.front], [5, start, end]);
  }
});
test("cells and padding always add up to the requested size", () => {
  for (let mm = 42; mm <= 504; mm += 0.7)
    for (const align of [0, 1, 2]) {
      const { width, left, right } = layout(mm, 42, align, 1);
      assert.ok(left >= 0 && right >= 0 && left + right < 42.001);
      assert.ok(Math.abs(width * 42 + left + right - mm) < 0.001);
    }
});
test("preview is centered and fills the requested footprint", () => {
  for (const [style, height, floor] of [
    ["solid", 5, -1.65],
    ["lightweight", 5, 0],
    ["ultralight", 2.2, 0],
  ]) {
    const geo = baseplate(layout(100, 130, 0, 2), style);
    geo.computeBoundingBox();
    const { min, max } = geo.boundingBox;
    [
      [min.x, -50],
      [max.x, 50],
      [min.z, -65],
      [max.z, 65],
      [min.y, floor],
      [max.y, height],
    ].forEach(([a, b]) => assert.ok(Math.abs(a - b) < 0.001, `${a} != ${b}`));
  }
});
