// Projects can use another grid size. Everything has to fit on it together.
import { test } from "node:test";
import assert from "node:assert/strict";
import init from "manifold-3d";
import { layout as plateLayout } from "../src/static/baseplate.js";
import { baseplate } from "../src/static/baseplate.js";
import { defaultBox, defaultCutout, pocket } from "../src/static/defaults.js";
import { parts } from "../src/static/engine/engine.js";
import { cellsIn } from "../src/static/engine/grid.js";
import { cutPlan, layout } from "../src/static/engine/layout.js";
import {
  boxPlan,
  riserPlan,
  platePlan,
  sample,
} from "../src/static/engine/plan.js";
import { fitPair } from "../src/static/engine/solids.js";
import {
  items,
  search,
  versionsOf,
  itemsFor,
} from "../src/static/library/catalog.js";
import { readCollection } from "../src/static/projectFormat.js";
import { applySettings, fresh } from "../src/static/projectSettings.js";
import { gridWarning } from "../src/static/settingsPanel.js";
import { rectangle } from "../src/static/shapes.js";

const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const solid = ({ v, f }) =>
  new Manifold(new Mesh({ numProp: 3, vertProperties: v, triVerts: f }));
const close = (a, b, e = 0.001) =>
  assert.ok(Math.abs(a - b) <= e, `${a} differs from ${b}`);
const size = (body) => {
  const { min, max } = body.boundingBox();
  return max.map((n, i) => n - min[i]);
};
const bed = { bedX: 2000, bedY: 2000, margin: 0, rotate: false };
const grids = [30, 35.5, 42, 50, 60];
const settings = (pitch) => ({ magnets: null, height: null, pitch });
const plate = (pitch, options = {}) =>
  platePlan({
    ...bed,
    plate: plateLayout(2 * pitch, pitch, 1, 1, pitch),
    maxX: 12,
    maxY: 12,
    clearance: 0.2,
    strategy: "balanced",
    tabs: false,
    ...options,
  }).pieces;

test("boxes seat in baseplates of the same grid without touching", () => {
  for (const pitch of grids)
    for (const magnets of [
      null,
      { size: "6x2" },
      { size: "other", diameter: 8, thickness: 2, side: 0.5, extra: 0.4 },
    ])
      for (const style of ["solid", "lightweight", "ultralight"]) {
        const [piece] = plate(pitch, { style, magnets });
        const base = solid(parts(piece.spec)[0]);
        const box = { ...defaultBox, width: 2, depth: 1, pitch, magnets };
        const bin = solid(
          parts(boxPlan({ ...bed, box }).pieces[0].spec, true)[0],
        );
        assert.equal(base.status(), "NoError");
        assert.equal(bin.decompose().length, 1);
        assert.equal(base.decompose().length, 1);
        const [w, d] = size(base);
        close(w, 2 * pitch);
        close(d, pitch);
        const [u, v] = size(bin);
        close(u, 2 * pitch - 0.5);
        close(v, pitch - 0.5);
        // Lift the feet to the ledge, 0.35 mm above the thinnest base.
        const top =
          base.boundingBox().max[2] - (style === "ultralight" ? 2.2 : 5);
        const seated = bin.translate([0.25, 0.25, top + 0.3501]);
        close(base.intersect(seated).volume(), 0, 0.01);
        // Half a millimeter off, it no longer fits.
        const moved = bin.translate([1, 0.25, top + 0.3501]);
        assert.ok(base.intersect(moved).volume() > 1);
      }
});
test("magnet holes in boxes and baseplates face each other", () => {
  for (const pitch of grids) {
    const magnets = { size: "6x2" };
    const box = { ...defaultBox, width: 1, depth: 1, pitch };
    const make = (m) =>
      solid(
        parts(
          boxPlan({ ...bed, box: { ...box, magnets: m } }).pieces[0].spec,
          true,
        )[0],
      );
    const holes = make(null).subtract(make(magnets)).decompose();
    assert.equal(holes.length, 4);
    for (const hole of holes) {
      const { min, max } = hole.boundingBox();
      const x = (min[0] + max[0]) / 2 + 0.25;
      close(Math.min(x, pitch - x), 8);
    }
  }
});
test("the 3D preview of a baseplate has the size of the model", () => {
  for (const pitch of grids)
    for (const magnets of [null, { size: "6x2" }]) {
      const geo = baseplate(
        plateLayout(2 * pitch, pitch, 1, 1, pitch),
        "lightweight",
        magnets,
      );
      geo.computeBoundingBox();
      const { min, max } = geo.boundingBox;
      close(max.x - min.x, 2 * pitch);
      close(max.z - min.z, pitch);
      assert.ok(geo.getAttribute("position").array.every(Number.isFinite));
    }
});
test("dovetails and their fit test work on every grid", () => {
  for (const pitch of grids) {
    const data = {
      plate: plateLayout(2 * pitch, pitch, 1, 1, pitch),
      clearance: 0.2,
      style: "lightweight",
    };
    const pair = solid(fitPair(sample(data))[0]);
    assert.equal(pair.decompose().length, 2);
    close(size(pair)[0], 2 * pitch + 7);
    const pieces = plate(pitch, { tabs: true, bedX: pitch + 5, bedY: 200 });
    assert.equal(pieces.length, 2);
  }
});
test("decimal grids don't lose a cell to rounding", () => {
  for (let pitch = 30; pitch <= 60; pitch = +(pitch + 0.1).toFixed(2))
    for (let n = 1; n <= 12; n++)
      assert.equal(cellsIn(+(n * pitch).toFixed(3), pitch), n);
});

const tray = () => ({
  ...defaultCutout(),
  frame: { cols: 3, rows: 2 },
  items: [
    { ...pocket(rectangle(30, 30), "A"), x: 25, y: 25 },
    { ...pocket(rectangle(30, 30), "B"), x: 100, y: 25 },
  ],
  labels: [{ text: "A", size: 5, angle: 0, style: "flush", x: 25, y: 60 }],
});
test("a tray keeps its cells and spacing, and grows when it has to", () => {
  const part = { type: "Cutout", design: tray() };
  const before = layout(part.design);
  assert.equal(before.error, "");
  for (const pitch of [30, 35, 50, 60]) {
    const [next] = applySettings([part], settings(pitch));
    const after = layout(next.design);
    assert.equal(after.error, "", `at ${pitch} mm`);
    assert.ok(after.cols >= 3 && after.rows >= 2);
    if (pitch > 42) assert.deepEqual([after.cols, after.rows], [3, 2]);
    close(after.widthMM, after.cols * pitch - 0.5);
    // Pockets and labels move together.
    for (const axis of ["x", "y"]) {
      const shift = after.positions[0][axis] - before.positions[0][axis];
      close(after.positions[1][axis] - before.positions[1][axis], shift);
      close(after.labels[0][axis] - before.labels[0][axis], shift);
    }
    // Going back restores the tray exactly.
    const [back] = applySettings([next], settings(42));
    assert.deepEqual(back.design, part.design);
    const [model] = cutPlan({ ...bed, cutout: next.design }).pieces;
    close(size(solid(parts(model.spec, true)[0]))[0], after.widthMM);
  }
});
const platesFit = (design) =>
  design.dimensions.every((mm) => {
    const cells = cellsIn(mm, design.pitch);
    return cells >= 1 && cells <= 12;
  });
test("library parts work on every grid, new or already in a project", () => {
  // Screw bins only differ in size and text, so a few stand for all.
  const some = items.filter((item, i) => item.type !== "Box" || i % 25 === 0);
  for (const pitch of [30, 36, 50, 60])
    for (const item of some) {
      const added = fresh(
        item.type,
        item.build({ ...item.choice, pitch }).design,
        settings(pitch),
      );
      assert.equal(added.pitch, pitch);
      const [changed] = applySettings(
        [{ type: item.type, design: item.design }],
        settings(pitch),
      );
      for (const [how, design] of [
        ["added", added],
        ["changed", changed.design],
      ]) {
        const name = `${item.name} ${how} at ${pitch} mm`;
        if (item.type === "Cutout")
          assert.equal(layout(design).error, "", name);
        else if (item.type === "Baseplate") assert.ok(platesFit(design), name);
        else if (item.type === "Riser")
          assert.ok(riserPlan({ ...bed, riser: design }), name);
        else
          assert.doesNotThrow(
            () => boxPlan({ ...bed, box: design }),
            undefined,
            name,
          );
      }
    }
});
test("library sizes and filters use the project's grid", () => {
  const wide = itemsFor(30);
  const index = items.findIndex((i) => i.options.cells);
  versionsOf(items[index]).forEach((part, i) => {
    const [w, d] = versionsOf(wide[index])[i].cells;
    assert.ok(w >= part.cells[0] && d >= part.cells[1]);
  });
  const found = search(wide, "", { width: new Set([2]) });
  assert.ok(found.size);
  for (const part of [...found.values()].flat()) {
    assert.equal(part.cells[0], 2);
    assert.equal(part.design.pitch, 30);
  }
});
test("baseplates keep their cells or their drawer size", () => {
  const design = { alignX: 1, alignY: 1 };
  const change = (dimensions, custom, pitch) =>
    applySettings(
      [{ type: "Baseplate", design: { ...design, dimensions, custom } }],
      settings(pitch),
    )[0].design.dimensions;
  assert.deepEqual(change([210, 168], false, 50), [250, 200]);
  assert.deepEqual(change([310, 200], true, 50), [310, 200]);
  assert.deepEqual(change([500, 45], true, 30), [360, 45]);
  // Twelve cells may have leftover space around them.
  assert.deepEqual(change([522, 45], true, 42), [522, 45]);
  assert.deepEqual(change([380, 390], true, 30), [380, 360]);
});
test("the warning names what a new grid size affects", () => {
  const drawer = {
    type: "Baseplate",
    name: "Drawer",
    design: { dimensions: [500, 300], custom: true },
  };
  assert.equal(gridWarning([drawer], 42, 42), "");
  assert.match(gridWarning([], 50, 42), /won't fit standard Gridfinity/);
  assert.doesNotMatch(gridWarning([drawer], 50, 42), /Drawer/);
  assert.match(gridWarning([drawer], 30, 42), /“Drawer”/);
  const cutout = { type: "Cutout", name: "Tray", design: tray() };
  assert.match(gridWarning([cutout], 50, 42), /Check your cutouts/);
  assert.doesNotMatch(gridWarning([cutout], 50, 50), /Check your cutouts/);
});
test("projects save their grid size and refuse mixed or bad ones", () => {
  const colors = Object.values(defaultCutout()).filter(
    (v) => typeof v === "string",
  );
  const part = (design) => ({
    id: "a",
    version: 1,
    name: "Tray",
    type: "Cutout",
    unit: "U",
    print: {},
    design,
  });
  const [{ design }] = applySettings([part(tray())], settings(50));
  const file = {
    version: 2,
    name: "Drawer",
    settings: settings(50),
    parts: [part(design)],
    arrangements: [],
  };
  const saved = JSON.parse(JSON.stringify(file));
  assert.deepEqual(readCollection(saved, colors), saved);
  for (const pitch of [42, 29, 61, "50"])
    assert.throws(() =>
      readCollection({ ...saved, settings: settings(pitch) }, colors),
    );
  assert.throws(() =>
    readCollection({ ...saved, settings: undefined }, colors),
  );
});
