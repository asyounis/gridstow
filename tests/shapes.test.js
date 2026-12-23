import { test } from "node:test";
import assert from "node:assert/strict";
import refs from "./fixtures/reference.json" with { type: "json" };
import { layout, cutPlan } from "../src/static/engine/layout.js";
import { parts } from "../src/static/engine/engine.js";
import { readProject } from "../src/static/projectFormat.js";
import { circle, rectangle, resize, size } from "../src/static/shapes.js";

const close = (a, b, e = 0.001) =>
  assert.ok(Math.abs(a - b) <= e, `${a} differs from ${b} by more than ${e}`);
const item = (shape, points, overrides = {}) => ({
  shape,
  points,
  name: shape ?? "Traced",
  x: 0,
  y: 0,
  depth: 10,
  gap: 0.5,
  angle: 0,
  finger: "off",
  diameter: 20,
  fingerDepth: 8,
  fx: 0,
  fy: 0,
  ...overrides,
});
const design = (items) => ({
  ...refs.flushFalse.data.cutout,
  lip: false,
  insert: false,
  labels: [],
  bandMM: 0,
  floor: 2,
  spacing: 2,
  frame: null,
  bodyMM: undefined,
  items,
});
// Signed volume of a closed triangle mesh.
function volume({ v, f }) {
  let sum = 0;
  for (let i = 0; i < f.length; i += 3) {
    const [[a, b, c], [d, e, g], [h, j, k]] = [0, 1, 2].map((n) =>
      v.subarray(3 * f[i + n], 3 * f[i + n] + 3),
    );
    sum += a * (e * k - g * j) - b * (d * k - g * h) + c * (d * j - e * h);
  }
  return sum / 6;
}

test("shapes are centered and have the requested size", () => {
  for (const [points, expected] of [
    [rectangle(30, 12), [30, 12]],
    [circle(25), [25, 25]],
  ]) {
    size(points).forEach((n, i) => close(n, expected[i], 1e-9));
    for (const axis of [0, 1])
      close(Math.max(...points.map((p) => p[axis])), expected[axis] / 2, 1e-9);
  }
  for (const p of circle(25)) close(Math.hypot(...p), 12.5, 1e-9);
});
test("rectangle sides resize separately and carry the finger recess", () => {
  const box = item("rectangle", rectangle(20, 40), { fx: 10, fy: -20 });
  resize(box, 50, 40);
  assert.deepEqual(size(box.points), [50, 40]);
  resize(box, 50, 10);
  assert.deepEqual(size(box.points), [50, 10]);
  assert.deepEqual([box.fx, box.fy], [25, -5]);
});
test("circles and traced outlines keep their proportions", () => {
  const round = item("circle", circle(20));
  resize(round, 35, 20);
  size(round.points).forEach((n) => close(n, 35, 1e-9));
  const traced = item(undefined, rectangle(10, 30));
  resize(traced, 20, 30);
  assert.deepEqual(size(traced.points), [20, 60]);
});
test("clearance is added around each shape in the layout", () => {
  const result = layout(
    design([
      item("rectangle", rectangle(30, 12)),
      item("circle", circle(25), { gap: 1 }),
    ]),
    "fixed",
  );
  assert.equal(result.error, "");
  const sizes = result.paths.map(([points]) => size(points));
  [
    [31, 13],
    [27, 27],
  ].forEach((expected, i) =>
    expected.forEach((n, axis) => close(sizes[i][axis], n, 0.02)),
  );
});
test("printed pockets remove the measured shape", () => {
  const area = { rectangle: 30 * 12, circle: Math.PI * 12.5 ** 2 };
  const printed = (shape, points, depth) => {
    const cutout = design([item(shape, points, { gap: 0, depth })]);
    cutout.bodyMM = 28;
    const [{ spec }] = cutPlan({ ...refs.flushFalse.data, cutout }).pieces;
    return parts(spec).reduce((n, mesh) => n + volume(mesh), 0);
  };
  for (const [shape, points] of [
    ["rectangle", rectangle(30, 12)],
    ["circle", circle(25)],
  ])
    close(
      printed(shape, points, 5) - printed(shape, points, 15),
      10 * area[shape],
      0.002 * 10 * area[shape],
    );
});
test("saved projects keep shapes and reject unknown ones", () => {
  const colors = ["#40AF93"];
  const [color] = colors;
  const project = (shape) => ({
    version: 1,
    name: "Tray",
    type: "Cutout",
    unit: "U",
    print: {},
    design: {
      bodyColor: color,
      textColor: color,
      bandColor: color,
      bandMM: 0,
      wall: 1.2,
      floor: 2,
      insert: false,
      lip: false,
      fit: 0.3,
      spacing: 2,
      labels: [],
      items: [item(shape, rectangle(30, 12))],
    },
  });
  const load = (shape) =>
    readProject(JSON.parse(JSON.stringify(project(shape))), colors).design
      .items[0];
  for (const shape of ["rectangle", "circle"])
    assert.equal(load(shape).shape, shape);
  assert(!("shape" in load(undefined)));
  assert.throws(() => load("<svg>"), /Invalid/);
});
