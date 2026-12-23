import { test } from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { mergeVertices } from "three/addons/utils/BufferGeometryUtils.js";
import init from "manifold-3d";
import refs from "./fixtures/reference.json" with { type: "json" };
import { tracePart } from "../src/static/engine/part.js";
import { pocketFloor } from "../src/static/engine/relief.js";
import { cutPlan, layout } from "../src/static/engine/layout.js";
import { parts, run } from "../src/static/engine/engine.js";
import { readProject } from "../src/static/projectFormat.js";
import { readStl, extents, layFace, defaultDepth } from "../src/static/stl.js";
import { resize } from "../src/static/shapes.js";

const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const identity = [1, 0, 0, 0, 1, 0, 0, 0, 1];
const close = (a, b, e) =>
  assert.ok(Math.abs(a - b) <= e, `${a} differs from ${b} by more than ${e}`);
const soup = (...geometries) =>
  Float32Array.from(
    geometries.flatMap((g) => [
      ...(g.index ? g.toNonIndexed() : g).attributes.position.array,
    ]),
  );
const trace = (positions, matrix = identity) =>
  tracePart({ positions, matrix });
const base = refs.flushFalse.data.cutout;
const item = (part, overrides = {}) => ({
  ...base.items[0],
  points: part.points,
  relief: part.relief,
  finger: "off",
  x: 0,
  y: 0,
  angle: 0,
  gap: 0.5,
  depth: 10,
  ...overrides,
});
const design = (items) => ({
  ...base,
  frame: undefined,
  lip: false,
  insert: false,
  labels: [],
  bandMM: 0,
  items,
});
const plan = (cutout) =>
  cutPlan({ ...refs.flushFalse.data, cutout }).pieces[0].spec;
const solid = ({ v, f }) =>
  new Manifold(new Mesh({ numProp: 3, vertProperties: v, triVerts: f }));
// Highest material directly below (x, y) in the finished tray.
function surface({ v, f }, x, y) {
  let top = -Infinity;
  for (let i = 0; i < f.length; i += 3) {
    const [a, b, c] = [0, 1, 2].map((k) => {
      const n = 3 * f[i + k];
      return [v[n], v[n + 1], v[n + 2]];
    });
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-9) continue;
    const s = ((x - a[0]) * (c[1] - a[1]) - (y - a[1]) * (c[0] - a[0])) / area,
      t = ((b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0])) / area;
    if (s >= 0 && t >= 0 && s + t <= 1)
      top = Math.max(top, a[2] + s * (b[2] - a[2]) + t * (c[2] - a[2]));
  }
  return top;
}
// Lower a part into its pocket and measure how much of it hits the tray.
function overlap(body, bottom, positions, place) {
  const p = positions.slice();
  let low = Infinity;
  for (let i = 2; i < p.length; i += 3) low = Math.min(low, p[i]);
  const source = new T.BufferGeometry();
  source.setAttribute("position", new T.BufferAttribute(p, 3));
  const { attributes, index } = mergeVertices(source, 1e-3);
  const part = solid({
    v: attributes.position.array,
    f: Uint32Array.from(index.array),
  })
    .rotate([0, 0, -(place.angle ?? 0)])
    .translate([place.x, place.y, bottom - low]);
  assert.equal(part.status(), "NoError");
  return solid(body).intersect(part).volume();
}

test("a sphere gets a round pocket floor at the chosen depth", () => {
  const part = trace(soup(new T.SphereGeometry(15, 48, 32)));
  close(part.size[2], 30, 0.01);
  const spec = plan(design([item(part, { depth: 12 })]));
  const [body] = parts(spec);
  assert.equal(solid(body).status(), "NoError");
  const x = spec.w / 2,
    y = spec.h / 2;
  close(surface(body, x, y), spec.height - 12, 0.1);
  for (const r of [5, 9]) {
    const expected = spec.height - 12 + 15 - Math.sqrt(225 - r * r);
    for (const [dx, dy] of [
      [r, 0],
      [-r, 0],
      [0, r],
      [0, -r],
    ]) {
      const z = surface(body, x + dx, y + dy);
      assert.ok(z <= expected + 0.05, `${z} blocks the part at ${expected}`);
      assert.ok(z > expected - 1.2, `${z} is too deep for ${expected}`);
    }
  }
});

test("a stepped, rotated part drops into its pocket without touching", () => {
  // An L-shaped part with a raised arm, so a mirrored contour would collide.
  const solids = [
    new T.BoxGeometry(40, 12, 16).translate(0, 0, 8),
    new T.BoxGeometry(10, 20, 8).translate(-15, 16, 12),
    new T.CylinderGeometry(3, 3, 6).rotateX(Math.PI / 2).translate(12, 0, -3),
  ];
  const part = trace(soup(...solids));
  for (const angle of [0, 35, 200]) {
    const config = design([item(part, { angle, depth: 14 })]);
    const spec = plan(config),
      [body] = parts(spec),
      [position] = layout(config).positions;
    const place = { x: position.x, y: spec.h - position.y, angle };
    for (const geometry of solids) {
      // tracePart centers the outline, so center the test body the same way.
      const piece = soup(geometry.clone().translate(0, -10, 0));
      geometry.computeBoundingBox();
      const bottom = spec.height - 14 + geometry.boundingBox.min.z + 6;
      close(overlap(body, bottom, piece, place), 0, 0.01);
      // Sinking it any further must collide, so the floor follows the part.
      assert.ok(overlap(body, bottom - 1, piece, place) > 1);
    }
    // The raised arm keeps material below it instead of one flat depth.
    const flat = parts(
      plan(design([item(part, { angle, depth: 14, relief: undefined })])),
    )[0];
    assert.ok(solid(body).volume() > solid(flat).volume() + 2000);
  }
});

test("clearance never raises the floor above the part", () => {
  const { relief } = trace(
    soup(
      new T.BoxGeometry(30, 30, 10).translate(0, 0, 10),
      new T.BoxGeometry(10, 10, 10),
    ),
  );
  for (const gap of [0, 0.3, 1, 4]) {
    const { floor, cols, rows, cell, x, y } = pocketFloor(relief, gap);
    let raised = 0;
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++) {
        const z = floor[j * cols + i];
        const outside = Math.hypot(
          Math.max(0, Math.abs(x + i * cell) - 5),
          Math.max(0, Math.abs(y + j * cell) - 5),
        );
        if (outside <= gap) close(z, 0, 0.01);
        if (outside > gap + 2 * cell + 1 && outside < 9) raised += z > 9.9;
      }
    assert.ok(raised > 0);
  }
});

test("through-holes and narrow recesses don't leave thin posts", () => {
  const ring = new T.ExtrudeGeometry(
    (() => {
      const shape = new T.Shape().absarc(0, 0, 15, 0, 2 * Math.PI);
      shape.holes.push(new T.Path().absarc(0, 0, 6, 0, 2 * Math.PI));
      return shape;
    })(),
    { depth: 10, bevelEnabled: false },
  );
  const part = trace(soup(ring));
  const { floor } = pocketFloor(part.relief, 0.5);
  assert.ok(Math.max(...floor) < 0.01);
  // Outer edge only, about 15 mm from the center throughout.
  for (const [x, y] of part.points) close(Math.hypot(x, y), 15, 0.3);
});

test("separate pieces share one outline", () => {
  const { points } = trace(
    soup(
      new T.BoxGeometry(10, 10, 5).translate(-12, 0, 0),
      new T.BoxGeometry(10, 10, 5).translate(12, 0, 0),
    ),
  );
  const xs = points.map((p) => p[0]);
  close(Math.max(...xs), 17, 0.1);
  close(Math.min(...xs), -17, 0.1);
});

test("orientation and units change the traced part", () => {
  const box = soup(new T.BoxGeometry(1, 2, 3));
  const m = new T.Matrix3().setFromMatrix4(
    new T.Matrix4()
      .makeRotationX(Math.PI / 2)
      .scale(new T.Vector3(25.4, 25.4, 25.4)),
  );
  trace(box, m.elements).size.forEach((v, i) =>
    close(v, [25.4, 76.2, 50.8][i], 0.001),
  );
});

test("unusable parts explain what to check", () => {
  assert.throws(() => trace(new Float32Array()), /no usable shape/);
  assert.throws(() => trace(new Float32Array(9).fill(NaN)), /invalid points/);
  assert.throws(
    () => trace(soup(new T.BoxGeometry(900, 10, 10))),
    /file units/,
  );
  assert.throws(
    () => trace(soup(new T.BoxGeometry(0.1, 0.1, 0.1))),
    /file units/,
  );
});

test("resizing scales the contour with the outline", () => {
  const object = item(trace(soup(new T.SphereGeometry(10, 32, 24))));
  const before = structuredClone(object.relief);
  const shared = object.relief;
  const xs = () => object.points.map((p) => p[0]);
  const width = Math.max(...xs()) - Math.min(...xs());
  resize(object, 2 * width);
  close(object.relief.cell, 2 * before.cell, 1e-9);
  close(object.relief.height, 2 * before.height, 1e-9);
  // Duplicates share the map until one of them is resized.
  assert.deepEqual(shared, before);
  close(Math.max(...xs()), 20, 0.1);
});

test("projects keep the contour and reject damaged ones", () => {
  const part = trace(soup(new T.SphereGeometry(10, 32, 24)));
  const { bodyColor, textColor, bandColor } = base;
  const project = (relief) => ({
    version: 1,
    name: "Ball",
    type: "Cutout",
    unit: "U",
    print: {},
    design: {
      ...design([item(part, { name: "Ball", fx: 0, fy: 0, relief })]),
      bodyColor,
      textColor,
      bandColor,
    },
  });
  const read = (relief) =>
    readProject(JSON.parse(JSON.stringify(project(relief))), [
      bodyColor,
      textColor,
      bandColor,
    ]).design.items[0].relief;
  assert.deepEqual(read(part.relief), part.relief);
  assert.equal(read(undefined), undefined);
  for (const damage of [
    { data: part.relief.data.slice(4) },
    { data: "<" + part.relief.data.slice(1) },
    { cols: 1e6 },
    { cell: 0 },
    { height: null },
  ])
    assert.throws(() => read({ ...part.relief, ...damage }), /Invalid/);
});

test("fit sheets and exports accept contoured pockets", async () => {
  const cutout = design([
    item(trace(soup(new T.SphereGeometry(10, 32, 24))), { finger: "auto" }),
  ]);
  const data = { ...refs.flushFalse.data, cutout };
  const sheet = cutPlan({ ...data, fitSheetMM: 0.4 }).pieces[0].spec;
  const [body] = parts(sheet);
  assert.equal(surface(body, sheet.w / 2, sheet.h / 2), -Infinity);
  assert.ok((await run("download", { ...data, format: "3mf" })).length > 1000);
});

test("STL files are read, and other files are refused", () => {
  const triangle = [0, 0, 0, 10, 0, 0, 0, 10, 0];
  const binary = new DataView(new ArrayBuffer(134));
  binary.setUint32(80, 1, true);
  triangle.forEach((v, i) => binary.setFloat32(96 + 4 * i, v, true));
  assert.deepEqual([...readStl(binary.buffer)], triangle);
  const ascii =
    "solid t\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 0\nendloop\nendfacet\nendsolid t\n";
  const encode = (text) => new TextEncoder().encode(text).buffer;
  assert.deepEqual([...readStl(encode(ascii))], triangle);
  for (const bytes of [
    new ArrayBuffer(0),
    encode("not a model"),
    encode("x".repeat(500)),
    binary.buffer.slice(0, 100),
  ])
    assert.throws(() => readStl(bytes), /Choose an STL file/);
  binary.setFloat32(96, NaN, true);
  assert.throws(() => readStl(binary.buffer), /invalid points/);
});

test("laying a face down turns it to the pocket floor", () => {
  const box = soup(new T.BoxGeometry(10, 20, 30));
  const turned = new T.Quaternion().setFromEuler(new T.Euler(0.4, 1.1, -0.7));
  for (const [normal, height] of [
    [[1, 0, 0], 10],
    [[0, -1, 0], 20],
    [[0, 0, 1], 30],
  ]) {
    const n = new T.Vector3(...normal),
      q = layFace(turned, n);
    close(n.clone().applyQuaternion(q).z, -1, 1e-6);
    const [lo, hi] = extents(box, q)[2];
    close(hi - lo, height, 1e-4);
  }
  assert.equal(defaultDepth(18), 9);
  assert.equal(defaultDepth(0.1), 0.2);
  assert.equal(defaultDepth(450), 160);
});

test("a file with impossibly fine detail is refused at once", () => {
  const data = Buffer.from(new Uint8Array(8)).toString("base64");
  const relief = { cols: 2, rows: 2, cell: 0.001, x: 0, y: 0, height: 5, data };
  assert.throws(() => pocketFloor(relief, 10), /too detailed/);
  // The post filter alone can be the slow part, even without clearance.
  const wide = { ...relief, cols: 400, rows: 500 };
  assert.throws(() => pocketFloor(wide, 0), /too detailed/);
});
test("an object resized far from its real size can still be opened", () => {
  const part = trace(soup(new T.BoxGeometry(1.2, 1.2, 40).translate(0, 0, 20)));
  const traced = item(part, { name: "Pin", fx: 0, fy: 0 });
  resize(traced, 500, 500);
  assert.ok(traced.relief.cell > 100 && traced.relief.height > 10000);
  const project = {
    version: 1,
    name: "Tray",
    type: "Cutout",
    unit: "mm",
    print: {},
    design: { ...base, labels: [], items: [traced] },
  };
  const colors = [base.bodyColor, base.textColor, base.bandColor];
  const { items } = readProject(project, colors).design;
  assert.equal(items[0].relief.cell, traced.relief.cell);
});
