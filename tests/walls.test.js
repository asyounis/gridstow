// Baseplates with walls and handles, for carrying boxes around.
import { test } from "node:test";
import assert from "node:assert/strict";
import init from "manifold-3d";
import { layout, plateLayout, plateModel } from "../src/static/baseplate.js";
import { pla } from "../src/static/colors.js";
import { defaultBox } from "../src/static/defaults.js";
import { parts, run } from "../src/static/engine/engine.js";
import { boxPlan, platePlan } from "../src/static/engine/plan.js";
import {
  fits,
  gripWidth,
  handleRise,
  outerSize,
} from "../src/static/engine/walls.js";
import { modelRequest } from "../src/static/models.js";
import { readProject } from "../src/static/projectFormat.js";
import { newWalls, wallNote } from "../src/static/walls.js";

const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const solid = ({ v, f }) =>
  new Manifold(new Mesh({ numProp: 3, vertProperties: v, triVerts: f }));
const close = (a, b, e = 0.001) =>
  assert.ok(Math.abs(a - b) <= e, `${a} differs from ${b}`);
const walls = { height: 42, thickness: 2.4, handles: "sides" };
const tray = (options = {}, w = 210, h = 168) => ({
  plate: layout(w, h, 1, 1, options.pitch),
  style: "solid",
  magnets: null,
  walls,
  bedX: 256,
  bedY: 256,
  margin: 0,
  rotate: true,
  maxX: 12,
  maxY: 12,
  clearance: 0.2,
  strategy: "balanced",
  tabs: true,
  ...options,
});
const model = (data) => solid(parts(platePlan(data).pieces[0].spec)[0]);

test("a tray is one solid of the size the plan promises", () => {
  for (const style of ["solid", "lightweight"])
    for (const magnets of [null, { size: "6x2" }])
      for (const thickness of [1.6, 5])
        for (const handles of [null, "sides", "ends"]) {
          const data = tray(
            { style, magnets, walls: { height: 42, thickness, handles } },
            100,
            130,
          );
          const plan = platePlan(data);
          const body = model(data);
          assert.equal(body.status(), "NoError");
          assert.equal(body.decompose().length, 1);
          const { min, max } = body.boundingBox();
          min.forEach((n) => close(n, 0));
          close(max[0], plan.widthMM);
          close(max[1], plan.depthMM);
          assert.deepEqual(plan.pieces[0].size, [plan.widthMM, plan.depthMM]);
        }
});
test("walls are level with a box of the same height and let it lift out", () => {
  for (const pitch of [30, 42, 60]) {
    const data = tray(
      { pitch, bedX: 2000, bedY: 2000, walls: { ...walls, handles: null } },
      3 * pitch,
      3 * pitch,
    );
    const body = model(data);
    const [across] = platePlan(data).pieces[0].size;
    const margin = (across - 3 * pitch) / 2;
    const box = { ...defaultBox, pitch, width: 3, depth: 3, bodyMM: 42 };
    const bin = solid(
      parts(boxPlan({ ...data, type: "box", box }).pieces[0].spec, true)[0],
    );
    const seat = 1.65 + 0.35;
    close(body.boundingBox().max[2], seat + 42);
    // Lifted straight up, and pushed half a millimeter sideways once it is
    // clear of the sockets.
    for (const [side, up] of [
      [0, 0],
      [0, 3],
      [0.9, 5],
      [-0.9, 20],
    ]) {
      const placed = bin.translate([
        margin + 0.25 + side,
        margin + 0.25,
        seat + up + 0.0001,
      ]);
      close(body.intersect(placed).volume(), 0, 0.01);
    }
  }
});
test("handles leave room for a hand above the walls", () => {
  const body = model(tray());
  const top = 1.65 + 0.35 + 42;
  close(body.boundingBox().max[2], top + handleRise);
  const [, depth] = outerSize(210, 168, walls);
  // A hand 70 mm wide and 14 mm thick passes through both handles.
  const hand = Manifold.cube([400, 70, 14]).translate([
    -50,
    depth / 2 - 35,
    top + 0.01,
  ]);
  close(body.intersect(hand).volume(), 0);
  // The bar above the opening is there on both sides.
  const bar = Manifold.cube([400, 40, 4]).translate([
    -50,
    depth / 2 - 20,
    top + 32,
  ]);
  close(body.intersect(bar).volume() / 160, 12, 0.1);
});
test("handles turn with the chosen sides", () => {
  assert.deepEqual(outerSize(210, 168, walls), [223.5, 174.3]);
  assert.deepEqual(
    outerSize(210, 168, { ...walls, handles: "ends" }),
    [216.3, 181.5],
  );
  assert.deepEqual(outerSize(210, 168, null), [210, 168]);
});
test("short sides have no room for a handle", () => {
  assert.equal(gripWidth(42), 0);
  assert.equal(gripWidth(84), 56);
  assert.equal(gripWidth(400), 80);
  assert.equal(fits("sides", 210, 42), false);
  assert.equal(fits("ends", 210, 42), true);
  assert.equal(fits(null, 42, 42), true);
  assert.throws(() => platePlan(tray({}, 210, 42)), /too short for a handle/);
  // The preview still draws the walls.
  const geo = plateModel(layout(210, 42, 1, 1), { style: "solid", walls });
  geo.computeBoundingBox();
  close(geo.boundingBox.max.y, 42.35);
});
test("a tray never splits into pieces", () => {
  assert.throws(
    () => platePlan(tray({ maxX: 2 }, 336, 168)),
    /prints in one piece, and this one is 349.5 × 174.3 mm/,
  );
  // Piece limits left over from an ordinary plate don't matter.
  assert.equal(platePlan(tray({ maxX: 2, maxY: 1 })).pieces.length, 1);
  // It can still turn to fit the bed.
  const turned = platePlan(tray({ bedX: 180, bedY: 256 }));
  assert.equal(turned.rotated, true);
  assert.deepEqual(turned.pieces[0].size, [174.3, 223.5]);
});
test("a tray can end in half squares", () => {
  const data = tray();
  data.plate = plateLayout({
    dimensions: [4.5 * 42, 3.5 * 42],
    custom: false,
    halfCells: true,
    alignX: 1,
    alignY: 1,
  });
  assert.equal(data.plate.width, 4.5);
  const plan = platePlan(data);
  const body = model(data);
  assert.equal(body.decompose().length, 1);
  assert.deepEqual([plan.widthMM, plan.depthMM], outerSize(189, 147, walls));
  close(body.boundingBox().max[0], plan.widthMM);
});
test("unsafe and unknown walls are refused", () => {
  assert.throws(
    () => platePlan(tray({ style: "ultralight" })),
    /too thin to carry/,
  );
  for (const bad of [
    { height: 13 },
    { height: 169 },
    { thickness: 1 },
    { thickness: NaN },
    { handles: "top" },
  ])
    assert.throws(() => platePlan(tray({ walls: { ...walls, ...bad } })));
});
test("the preview matches the printed tray", () => {
  for (const magnets of [null, { size: "6x2" }])
    for (const handles of [null, "sides", "ends"]) {
      const design = {
        style: "lightweight",
        magnets,
        walls: { ...walls, handles },
      };
      const data = tray(design, 100, 130);
      const geo = plateModel(data.plate, design);
      geo.computeBoundingBox();
      const { min, max } = geo.boundingBox;
      const box = model(data).boundingBox();
      close(max.x - min.x, box.max[0]);
      close(max.z - min.z, box.max[1]);
      close(max.y - min.y, box.max[2]);
      close(max.x + min.x, 0);
      close(max.z + min.z, 0);
    }
});
test("plates without walls keep their spec", () => {
  const { spec } = platePlan(tray({ walls: null })).pieces[0];
  assert.equal("walls" in spec, false);
});
test("trays download and count toward the filament", async () => {
  const data = tray();
  const stl = await run("download", { ...data, format: "stl" });
  assert.ok(stl.length > 1000);
  const [plain] = await run("estimate", { ...data, walls: null });
  const [walled] = await run("estimate", data);
  assert.ok(walled > plain * 1.5);
});

const colors = Object.values(pla);
const project = (design) => ({
  version: 1,
  type: "Baseplate",
  name: "Tray",
  unit: "mm",
  print: {},
  design: {
    dimensions: [210, 168],
    custom: false,
    alignX: 1,
    alignY: 1,
    style: "solid",
    color: colors[0],
    ...design,
  },
});
test("walls survive saving, and older files have none", () => {
  const read = (design) => readProject(project(design), colors);
  assert.deepEqual(read({ walls }).design.walls, walls);
  assert.equal(read({ walls: null }).design.walls, null);
  assert.equal("walls" in read({}).design, false);
  assert.deepEqual(modelRequest(read({ walls })).walls, walls);
  for (const bad of [
    { ...walls, height: 500 },
    { ...walls, thickness: "2" },
    { ...walls, handles: "<b>" },
    7,
  ])
    assert.throws(() => read({ walls: bad }));
});
test("a new tray gets handles where a hand fits", () => {
  assert.equal(newWalls(210, 168).handles, "sides");
  assert.equal(newWalls(168, 210).handles, "ends");
  assert.equal(newWalls(210, 42).handles, "ends");
  assert.equal(newWalls(42, 42).handles, null);
});
test("the note explains size and strength", () => {
  const note = (design) =>
    wallNote({ walls, style: "solid", ...design }, 210, 168);
  assert.match(note(), /level with a box 42 mm high \(6 U\)/);
  assert.match(note(), /6\.75 mm on the left and right and 3\.15 mm/);
  assert.doesNotMatch(note(), /bends/);
  assert.match(note({ style: "lightweight" }), /bends under load/);
});
