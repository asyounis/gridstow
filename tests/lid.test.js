import { test } from "node:test";
import assert from "node:assert/strict";
import { unzipSync } from "fflate";
import init from "manifold-3d";
import refs from "./fixtures/reference.json" with { type: "json" };
import { boxPlan } from "../src/static/engine/plan.js";
import { parts, run } from "../src/static/engine/engine.js";
import { boxSpec, settle } from "../src/static/arrangement.js";
import { buildModels } from "../src/static/models.js";
import { readProject } from "../src/static/projectFormat.js";
import { hinge } from "../src/static/engine/lid.js";
import { defaultBox } from "../src/static/defaults.js";

const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const { box: _, ...bed } = refs.raisedTrue.data;
const flat = { type: "flat", gap: 0.2 };
const stack = { type: "stack", gap: 0.2 };
const typed = (type) => ({ type, gap: 0.2 });
const request = (design) => ({
  ...bed,
  bedX: 300,
  bedY: 300,
  box: { ...defaultBox, width: 2, depth: 2, lid: flat, ...design },
});
const solid = ({ v, f }) =>
  new Manifold(new Mesh({ numProp: 3, vertProperties: v, triVerts: f }));

// Build the box and its lid, with the lid turned over and set in place.
function assemble(design, use) {
  const data = request(design);
  const { pieces, lid } = boxPlan(data);
  const box = solid(parts(pieces[0].spec, true)[0]);
  const printed = solid(parts(pieces[1].spec, true)[0]);
  const height = lid.rise - lid.base;
  const upright = lid.flip
    ? printed.rotate([180, 0, 0]).translate([0, pieces[1].spec.h, height])
    : printed.translate([0, 0, 0]);
  const cover = upright.translate([0, 0, data.box.bodyMM + lid.base]);
  try {
    return use({ box, printed, cover, lid, data });
  } finally {
    [box, printed, upright, cover].forEach((s) => s.delete());
  }
}
const overlap = (a, b, by = [0, 0, 0]) => {
  const moved = b.translate(by),
    shared = a.intersect(moved);
  try {
    return shared.volume();
  } finally {
    [moved, shared].forEach((s) => s.delete());
  }
};
const area = (body, z) => {
  const slice = body.slice(z);
  try {
    return slice.area();
  } finally {
    slice.delete();
  }
};

const boxes = {
  plain: {},
  lipped: { stackable: true },
  "lipped with a stackable lid": { stackable: true, lid: stack },
  "thin walls": { wall: 0.8 },
  "thick walls": { wall: 3 },
  dividers: { columns: 3, rows: 2 },
  "divided, scooped and lipped": { columns: 2, scoop: true, stackable: true },
  "shallow scoops": { rows: 4, scoop: true },
  "a raised label": { label: "BOLTS", labelMode: "raised" },
  "an engraved label": { label: "BOLTS", labelMode: "engrave", columns: 2 },
  "one low cell": { width: 1, depth: 1, bodyMM: 14, floor: 3 },
  "a 50 mm grid": { pitch: 50 },
  "a snap-on lid": { lid: typed("snap") },
  "a snap-on lid in the lip": { lid: typed("snap"), stackable: true },
  "a snap-on lid, rows and a shelf": {
    lid: typed("snap"),
    rows: 2,
    columns: 3,
    scoop: true,
    label: "",
  },
  "a snap-on lid in a small lip": {
    lid: typed("snap"),
    stackable: true,
    width: 1,
    depth: 1,
    bodyMM: 14,
    wall: 2,
  },
  "a hinged lid": { lid: typed("hinged") },
  "a hinged lid over dividers": {
    lid: typed("hinged"),
    width: 1,
    depth: 1,
    bodyMM: 14,
    columns: 2,
    label: "M3",
    labelMode: "raised",
  },
  "a wide hinged lid": { lid: typed("hinged"), width: 6, bodyMM: 21 },
  "finger cutouts all round": {
    notchSides: ["front", "back", "left", "right"],
    columns: 2,
    scoop: true,
  },
  "finger cutouts and a stackable lid": {
    notchSides: ["front", "back", "left", "right"],
    stackable: true,
    lid: stack,
  },
  "finger cutouts and a snap-on lid": {
    notchSides: ["front", "back"],
    notchWidth: 60,
    lid: typed("snap"),
  },
  "finger cutouts and a snap-on lid in the lip": {
    notchSides: ["front", "back"],
    stackable: true,
    lid: typed("snap"),
  },
  "finger cutouts and a hinged lid": {
    notchSides: ["front", "left", "right"],
    notchWidth: 60,
    lid: typed("hinged"),
  },
  "finger cutouts and a latch": {
    notchSides: ["left", "right"],
    lid: typed("latch"),
  },
  "diagonal dividers": { diagonal: true, slots: 4, angle: 30 },
  "a snap-on lid over diagonal dividers": {
    diagonal: true,
    lid: typed("snap"),
  },
  "a snap-on lid in the lip over diagonal dividers": {
    diagonal: true,
    lean: "left",
    slots: 5,
    stackable: true,
    lid: typed("snap"),
  },
  "a latch over diagonal dividers": { diagonal: true, lid: typed("latch") },
  "half cells": { halfCells: true, width: 1.5, depth: 0.5 },
  "half cells and a stackable lid": {
    halfCells: true,
    width: 0.5,
    depth: 0.5,
    pitch: 30,
    stackable: true,
    lid: stack,
  },
  "half cells and a snap-on lid": {
    halfCells: true,
    width: 0.5,
    depth: 0.5,
    lid: typed("snap"),
  },
  "half cells and a snap-on lid in the lip": {
    halfCells: true,
    width: 0.5,
    depth: 0.5,
    stackable: true,
    lid: typed("snap"),
  },
  "half cells and a latch": {
    halfCells: true,
    width: 0.5,
    depth: 0.5,
    pitch: 30,
    lid: typed("latch"),
  },
  "a latch": { lid: typed("latch"), columns: 2, scoop: true },
  "a small latch": { lid: typed("latch"), width: 1, depth: 1, bodyMM: 21 },
};
for (const [name, design] of Object.entries(boxes))
  for (const gap of [0.05, 0.2, 0.6])
    test(`a lid closes a box with ${name} at a ${gap} mm gap`, () =>
      assemble(
        { ...design, lid: { ...(design.lid ?? flat), gap } },
        ({ box, printed, cover, lid }) => {
          assert.equal(printed.status(), "NoError");
          const pieces = printed.decompose();
          assert.equal(pieces.length, 1);
          pieces.forEach((s) => s.delete());
          assert.ok(overlap(box, cover) < 0.05);
          // It rests on the box, so pushing it down makes them collide.
          assert.ok(overlap(box, cover, [0, 0, -0.1]) > 0.5);
          const both = box.decompose();
          assert.equal(both.length, 1);
          both.forEach((s) => s.delete());
          // It never reaches past the box.
          const a = box.boundingBox(),
            b = cover.boundingBox();
          for (const k of [0, 1]) {
            assert.ok(b.min[k] >= a.min[k] - 1e-4);
            assert.ok(b.max[k] <= a.max[k] + 1e-4);
          }
          // A flat top or a flat foot goes on the print bed.
          assert.ok(Math.abs(printed.boundingBox().min[2]) < 1e-4);
          const [w, h] = b.max;
          // Only the hinge along the back or the slope of a foot is missing.
          const flatPart = lid.flip ? w * (h - 5.5) : (w - 6.6) * (h - 6.6);
          assert.ok(area(printed, 0.01) > flatPart * 0.9);
        },
      ));

test("the gap is the play before a lid touches the box", () => {
  for (const gap of [0.1, 0.4])
    assemble({ lid: { ...flat, gap } }, ({ box, cover }) => {
      const lifted = (dx) => overlap(box, cover, [dx, 0, 0.01]);
      assert.ok(lifted(gap - 0.02) < 0.05);
      assert.ok(lifted(gap + 0.05) > 0.5);
    });
  // In a lip the slope centers the lid, so lift it just clear of the slope.
  for (const gap of [0.1, 0.4])
    assemble({ stackable: true, lid: { ...flat, gap } }, ({ box, cover }) => {
      const lifted = (dx) => overlap(box, cover, [dx, 0, 0.5]);
      assert.ok(lifted(gap - 0.02) < 0.05);
      assert.ok(lifted(gap + 0.05) > 0.05);
    });
});
test("snaps and latches hold the lid, other lids lift off", () => {
  for (const stackable of [false, true])
    for (const type of ["flat", "snap"])
      assemble({ stackable, lid: typed(type) }, ({ box, cover }) => {
        const caught = overlap(box, cover, [0, 0, 0.6]);
        assert.ok(type === "snap" ? caught > 0.3 : caught < 0.05);
      });
  assemble({ lid: typed("latch") }, ({ box, cover }) =>
    assert.ok(overlap(box, cover, [0, 0, 0.8]) > 0.3),
  );
});
test("a hinged lid opens without touching the box or leaving its cells", () => {
  for (const design of [{}, { width: 1, depth: 1, bodyMM: 14 }, { wall: 3 }])
    assemble({ ...design, lid: typed("hinged") }, ({ box, cover, data }) => {
      const y = cover.boundingBox().max[1] - hinge.radius,
        z = data.box.bodyMM + hinge.radius + hinge.lift;
      const centered = cover.translate([0, -y, -z]);
      for (const angle of [5, 20, 45, 70, 90, 110, 150]) {
        const turned = centered.rotate([-angle, 0, 0]);
        assert.ok(overlap(box, turned, [0, y, z]) < 0.05, `at ${angle}°`);
        if (angle === 90)
          assert.ok(turned.boundingBox().max[1] <= hinge.radius + 0.01);
        turned.delete();
      }
      // A straight 1.75 mm pin runs through both parts.
      const rod = Manifold.cylinder(600, 0.875, 0.875, 32, true),
        lying = rod.rotate([0, 90, 0]),
        pin = lying.translate([0, y, z]);
      assert.ok(overlap(box, pin) < 1e-6 && overlap(cover, pin) < 1e-6);
      [centered, rod, lying, pin].forEach((s) => s.delete());
    });
});
test("a latch swings clear of the box once it lets go", () => {
  for (const design of [
    {},
    { width: 0.5, depth: 0.5, halfCells: true },
    { depth: 5 },
  ])
    assemble({ ...design, lid: typed("latch") }, ({ box, cover, data }) => {
      const y = cover.boundingBox().max[1] - hinge.radius,
        z = data.box.bodyMM + hinge.radius + hinge.lift;
      const centered = cover.translate([0, -y, -z]);
      for (const mm of [10, 20, 40]) {
        const angle = (Math.atan(mm / y) * 180) / Math.PI;
        const turned = centered.rotate([-angle, 0, 0]);
        assert.ok(overlap(box, turned, [0, y, z]) < 0.05, `${mm} mm up`);
        turned.delete();
      }
      centered.delete();
    });
});
test("lids that cannot work say why", () => {
  const refuses = (design, reason) =>
    assert.throws(() => assemble(design, () => {}), reason);
  refuses({ lid: typed("latch"), bodyMM: 14 }, /at least 21 mm/);
  refuses({ lid: typed("snap"), stackable: true, wall: 3 }, /up to 2 mm/);
  // A hinge needs the plain rim, so a box with a lip gets a flat lid.
  const { lid } = boxPlan(request({ lid: typed("hinged"), stackable: true }));
  assert.equal(lid.type, "flat");
});
test("another box seats on a stackable lid as it does on a box", () => {
  const spec = (design) => boxPlan(request(design)).pieces[0].spec;
  const top = solid(parts(spec({ lid: null }), true)[0]);
  try {
    assemble({ stackable: true, lid: stack }, ({ box, cover, data }) => {
      const { bodyMM } = data.box;
      assert.ok(overlap(cover, top, [0, 0, bodyMM + 7]) < 0.05);
      assert.ok(overlap(cover, top, [0, 0, bodyMM + 6.6]) > 0.5);
    });
  } finally {
    top.delete();
  }
});
test("a lid needs a known type and a gap in range", () => {
  for (const lid of [
    { type: "round", gap: 0.2 },
    { type: "flat", gap: 0 },
    { type: "flat", gap: 1 },
    { type: "flat" },
  ])
    assert.throws(() => boxPlan(request({ lid })));
  // A stackable lid needs the lip, and is flat until the box has one.
  assert.equal(boxPlan(request({ lid: stack })).lid.type, "flat");
  assert.equal(boxPlan(request({ lid: null })).pieces.length, 1);
});
test("the lid is a second file in the color of the box", async () => {
  for (const format of ["stl", "3mf"]) {
    const zip = unzipSync(
      await run("download", { ...request({ bandMM: 3 }), format }),
    );
    assert.deepEqual(Object.keys(zip), [`box.${format}`, `lid.${format}`]);
  }
  const plan = await run("plan", request({ magnets: { size: "6x2" } }));
  assert.deepEqual(Object.keys(plan.meshes), ["box", "lid"]);
  assert.deepEqual(
    plan.meshes.lid[2].map(([, color]) => color),
    [defaultBox.bodyColor],
  );
  const print = { bedX: "256", bedY: "256", margin: "0", maxX: "12" };
  Object.assign(print, { maxY: "12", strategy: "balanced", rotate: true });
  const { files, errors } = await buildModels(
    [{ name: "Bolts", type: "Box", design: request({}).box, print }],
    "stl",
    run,
    () => {},
    () => false,
  );
  assert.equal(errors.size, 0);
  assert.deepEqual(
    files.map(([name]) => name),
    ["Bolts.stl", "Bolts - lid.stl"],
  );
});
test("layouts count the lid, and only stackable lids carry a box", () => {
  const grid = { width: 4, depth: 4 };
  const spec = (name, design) => ({
    ...boxSpec({ ...request({ bodyMM: 21, ...design }).box }),
    name,
  });
  const specs = new Map([
    ["flat", spec("Flat", { stackable: true })],
    ["stack", spec("Stack", { stackable: true, lid: stack })],
    ["open", spec("Open", { lid: null })],
  ]);
  const at = (part) => ({ part, x: 0, y: 0, turn: 0 });
  const [, onStack] = settle([at("stack"), at("open")], specs, grid);
  assert.equal(onStack.error, undefined);
  assert.equal(onStack.z, 28);
  const [low, onFlat] = settle([at("flat"), at("open")], specs, grid);
  assert.equal(low.top, 26.2);
  assert.match(onFlat.error, /“Flat” has a flat lid/);
});
test("lids survive saving, and damaged ones are refused", () => {
  const part = (lid) => ({
    version: 1,
    name: "Box",
    type: "Box",
    unit: "U",
    print: {},
    design: { ...defaultBox, lid },
  });
  const palette = ["bodyColor", "textColor", "bandColor"].map(
    (key) => defaultBox[key],
  );
  const read = (lid) => readProject(part(lid), palette).design.lid;
  assert.deepEqual(read({ ...stack, extra: 1 }), stack);
  assert.equal(read(null), null);
  assert.equal(read(undefined), undefined);
  for (const lid of [
    5,
    "flat",
    {},
    { ...flat, gap: 9 },
    { ...flat, type: "x" },
  ])
    assert.throws(() => read(lid), /Invalid or unsupported/);
});
