import { test } from "node:test";
import assert from "node:assert/strict";
import refs from "./fixtures/reference.json" with { type: "json" };
import { layout, cutPlan } from "../src/static/engine/layout.js";
import { parts } from "../src/static/engine/engine.js";
import { readProject } from "../src/static/projectFormat.js";
import {
  circle,
  hexagon,
  hole,
  rectangle,
  resize,
  size,
  slot,
} from "../src/static/shapes.js";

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
const project = (
  shape,
  pocket = item(shape, rectangle(30, 12)),
  color = "#40AF93",
) => ({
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
    items: [pocket],
  },
});
test("saved projects keep shapes and reject unknown ones", () => {
  const colors = ["#40AF93"];
  const load = (shape) =>
    readProject(JSON.parse(JSON.stringify(project(shape))), colors).design
      .items[0];
  for (const shape of ["rectangle", "circle", "hexagon", "slot"])
    assert.equal(load(shape).shape, shape);
  assert(!("shape" in load(undefined)));
  assert.throws(() => load("<svg>"), /Invalid/);
});
test("hexagons are sized across the flats", () => {
  const points = hexagon(6.35);
  const [flats, corners] = size(points);
  close(flats, 6.35, 1e-9);
  close(corners, (6.35 * 2) / Math.sqrt(3), 1e-9);
  const bit = item("hexagon", points);
  resize(bit, 8, 99);
  close(size(bit.points)[0], 8, 1e-9);
  close(size(bit.points)[1], 16 / Math.sqrt(3), 1e-9);
});
test("slots keep round ends in either direction", () => {
  const area = (points) =>
    Math.abs(
      points.reduce((sum, [x, y], i) => {
        const [u, v] = points[(i + 1) % points.length];
        return sum + x * v - y * u;
      }, 0),
    ) / 2;
  const pen = item("slot", slot(12, 60));
  for (const [w, l] of [
    [12, 60],
    [50, 20],
    [20, 20],
  ]) {
    resize(pen, w, l);
    size(pen.points).forEach((n, i) => close(n, [w, l][i], 1e-9));
    const [short, long] = [Math.min(w, l), Math.max(w, l)];
    const expected = short * (long - short) + (Math.PI * short ** 2) / 4;
    close(area(pen.points), expected, 0.002 * expected);
    assert.equal(layout(design([pen]), "fixed").error, "");
  }
});
const grid = (shape, points, opts, overrides) =>
  item(shape, points, {
    grid: { columns: 5, rows: 3, wall: 2, ...opts },
    ...overrides,
  });
test("a hole grid leaves the chosen wall between finished holes", () => {
  const bits = grid("circle", hole("circle", 10), { wall: 1.5 });
  const { paths, error } = layout(design([bits]), "fixed");
  assert.equal(error, "");
  assert.equal(paths[0].length, 15);
  const [w, h] = size(paths[0].flat());
  close(w, 5 * 11 + 4 * 1.5, 0.05);
  close(h, 3 * 11 + 2 * 1.5, 0.05);
});
test("a hole grid rotates as one and is cut into the print", () => {
  const bits = grid("hexagon", hole("hexagon", 8), {}, { angle: 90, gap: 0 });
  const cutout = design([bits]);
  const { paths, positions } = layout(cutout, "fixed");
  const [w, h] = size(paths[0].flat());
  assert.ok(h > w);
  Object.assign(bits, positions[0]);
  cutout.bodyMM = 28;
  const total = (depth) => {
    bits.depth = depth;
    const [{ spec }] = cutPlan({ ...refs.flushFalse.data, cutout }).pieces;
    return parts(spec).reduce((n, mesh) => n + volume(mesh), 0);
  };
  const removed = 15 * 10 * (Math.sqrt(3) / 2) * 64;
  close(total(5) - total(15), removed, 0.002 * removed);
});
test("new pockets are placed outside a hole grid", () => {
  const bits = grid(
    "circle",
    hole("circle", 10),
    { wall: 20 },
    { x: 80, y: 41 },
  );
  const config = design([bits, item("circle", circle(6))]);
  config.frame = { cols: 4, rows: 2 };
  const { positions, paths, error } = layout(config, { keep: 1 });
  assert.equal(error, "");
  const range = (axis, at) => {
    const values = paths[0].flat().map((p) => p[axis] + at);
    return [Math.min(...values), Math.max(...values)];
  };
  const [left, right] = range(0, positions[0].x),
    [top, bottom] = range(1, positions[0].y);
  const { x, y } = positions[1];
  assert.ok(x < left || x > right || y < top || y > bottom);
});
test("hole grids reject bad counts and thin walls", () => {
  const points = hole("circle", 10);
  for (const opts of [
    { columns: 0 },
    { rows: 21 },
    { columns: 2.5 },
    { wall: 0.1 },
  ])
    assert.throws(() => layout(design([grid("circle", points, opts)])));
  const big = grid("circle", hole("circle", 3), { columns: 20, rows: 20 });
  assert.throws(() => layout(design([big, big, big])), /800/);
});
test("saved projects keep hole grids and reject unsafe ones", () => {
  const load = (opts) => {
    const pocket = grid("slot", hole("slot", 5, 12), opts);
    const saved = JSON.stringify(project("slot", pocket));
    return readProject(JSON.parse(saved), ["#40AF93"]).design.items[0];
  };
  assert.deepEqual(load({}).grid, { columns: 5, rows: 3, wall: 2 });
  assert.equal(load({}).shape, "slot");
  for (const opts of [{ columns: 1000 }, { rows: "3" }, { wall: 0 }])
    assert.throws(() => load(opts), /Invalid/);
});
test("saved projects keep groups and reject bad ones", () => {
  const load = (group) => {
    const pocket = item("circle", circle(10), { group });
    const saved = JSON.stringify(project("circle", pocket));
    return readProject(JSON.parse(saved), ["#40AF93"]).design.items[0];
  };
  assert.equal(load(2).group, 2);
  assert(!("group" in load(undefined)));
  for (const group of [0, 65, 1.5, "1"])
    assert.throws(() => load(group), /Invalid/);
});
