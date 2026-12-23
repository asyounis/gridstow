import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import init from "manifold-3d";
import refs from "./fixtures/reference.json" with { type: "json" };
import { baseplate, layout } from "../src/static/baseplate.js";
import { parts, run } from "../src/static/engine/engine.js";
import { cutPlan } from "../src/static/engine/layout.js";
import { magnetHole, plateBase, sizes } from "../src/static/engine/magnets.js";
import { boxPlan, platePlan } from "../src/static/engine/plan.js";
import { magnetNote } from "../src/static/magnets.js";
import { modelRequest } from "../src/static/models.js";
import { readProject } from "../src/static/projectFormat.js";

const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const standard = { size: "6x2" };
const largest = {
  size: "other",
  diameter: 8,
  thickness: 4,
  side: 0.5,
  extra: 0.75,
};
const close = (a, b, e = 0.001) =>
  assert.ok(Math.abs(a - b) <= e, `${a} differs from ${b} by more than ${e}`);
const solid = ({ v, f }) =>
  new Manifold(new Mesh({ numProp: 3, vertProperties: v, triVerts: f }));
function measure(spec) {
  const body = solid(parts(spec, true)[0]);
  try {
    assert.equal(body.status(), "NoError");
    assert.equal(body.decompose().length, 1);
    const { min, max } = body.boundingBox();
    return { volume: body.volume(), min, max };
  } finally {
    body.delete();
  }
}
// Volume of the part inside a thin rod, to tell a hole from solid material.
function filled(spec, x, y, bottom, top) {
  const body = solid(parts(spec, true)[0]);
  const rod = Manifold.cylinder(top - bottom, 0.5, 0.5, 16, false);
  const placed = rod.translate([x, y, bottom]);
  const inside = body.intersect(placed);
  const share = inside.volume() / rod.volume();
  [body, rod, placed, inside].forEach((handle) => handle.delete());
  return share;
}
const holeVolume = ({ diameter, depth }) =>
  // The kernel builds each hole with 48 sides.
  24 * Math.sin(Math.PI / 24) * (diameter / 2) ** 2 * depth;

const boxData = (magnets) => ({
  ...refs.blankTrue.data,
  box: { ...refs.blankTrue.data.box, magnets },
});
const cutData = (magnets, insert = false) => ({
  ...refs.flushFalse.data,
  cutout: { ...refs.flushFalse.data.cutout, magnets, insert },
});
const plateData = (style, magnets, opts = {}) => ({
  ...refs.lightweight.data,
  plate: layout(84, 42, 1, 1),
  tabs: false,
  style,
  magnets,
  ...opts,
});
const spec = (plan) => plan.pieces[0].spec;

test("the standard hole is 6.5 × 2.4 mm for a 6 × 2 mm magnet", () => {
  assert.deepEqual(magnetHole(standard), { diameter: 6.5, depth: 2.4 });
  assert.equal(magnetHole(null), null);
  assert.equal(magnetHole(undefined), null);
  assert.deepEqual(magnetHole(largest), { diameter: 8.5, depth: 4.75 });
});
test("unusable magnet sizes are refused", () => {
  for (const magnets of [
    { size: "7x7" },
    { size: "toString" },
    { ...largest, diameter: 9 },
    { ...largest, thickness: 0.5 },
    { ...largest, side: undefined },
    { ...largest, side: 0.6 },
    { ...largest, extra: "1" },
  ])
    assert.throws(() => magnetHole(magnets));
});
for (const [name, data, plan] of [
  ["boxes", boxData, boxPlan],
  ["cutout blocks", cutData, cutPlan],
])
  test(`${name} get four open holes under every cell`, () => {
    const plain = measure(spec(plan(data(null))));
    for (const magnets of [
      ...Object.keys(sizes).map((size) => ({ size })),
      largest,
    ]) {
      const part = spec(plan(data(magnets))),
        hole = magnetHole(magnets);
      const { volume, min, max } = measure(part);
      const count = 4 * part.nx * part.ny;
      close(plain.volume - volume, count * holeVolume(hole), 0.5);
      assert.deepEqual([min, max], [plain.min, plain.max]);
      for (let i = 0; i < part.nx; i++)
        for (const [dx, dy] of [
          [-13, -13],
          [-13, 13],
          [13, -13],
          [13, 13],
        ]) {
          const at = [20.75 + 42 * i + dx, 20.75 + dy];
          close(filled(part, ...at, 0, hole.depth), 0);
          // At least the 0.8 mm minimum floor stays above the magnet.
          close(filled(part, ...at, hole.depth, hole.depth + 0.8), 1);
        }
    }
  });
test("dividers and a scooped front leave the magnet holes open", () => {
  const box = { columns: 3, rows: 2, scoop: true, floor: 0.8 };
  const make = (magnets) => {
    const data = boxData(magnets);
    return spec(boxPlan({ ...data, box: { ...data.box, ...box } }));
  };
  const part = make(largest);
  const holes = 4 * part.nx * part.ny * holeVolume(magnetHole(largest));
  close(measure(make(null)).volume - measure(part).volume, holes, 0.5);
});
test("inserts and fit sheets have no magnet holes", () => {
  assert.equal(spec(cutPlan(cutData(standard, true))).magnets, null);
  const sheet = { ...cutData(standard), fitSheetMM: 0.4 };
  assert.equal(spec(cutPlan(sheet)).magnets, null);
});
for (const style of ["lightweight", "solid", "ultralight"])
  test(`${style} plates hold magnets below the bins`, () => {
    for (const magnets of [standard, largest]) {
      const hole = magnetHole(magnets);
      const part = spec(platePlan(plateData(style, magnets)));
      const base = plateBase(style, hole),
        top = base + 0.35;
      const { max } = measure(part);
      close(max[2], base + (style === "ultralight" ? 2.2 : 5));
      for (const [x, y] of [
        [8, 8],
        [34, 8],
        [50, 34],
        [76, 34],
      ]) {
        close(filled(part, x, y, top - hole.depth, top + 1), 0);
        close(filled(part, x, y, 0, top - hole.depth), 1);
      }
      // The middle of a frame stays open.
      close(filled(part, 21, 21, 0, 1), style === "solid" ? 1 : 0);
    }
  });
test("magnets in the plate line up with magnets in a bin", () => {
  const plate = spec(platePlan(plateData("lightweight", standard)));
  const bin = spec(boxPlan(boxData(standard)));
  // Bins sit 0.25 mm in from the edge of the grid.
  for (const x of [8, 34]) {
    close(filled(plate, x, 8, 2, 3), 0);
    close(filled(bin, x - 0.25, 7.75, 0, 1), 0);
  }
});
test("the design preview matches the exported plate", () => {
  for (const style of ["lightweight", "solid", "ultralight"])
    for (const magnets of [null, standard, largest]) {
      const plate = layout(100, 130, 0, 2);
      const exact = measure(
        spec(platePlan(plateData(style, magnets, { plate, bedY: 256 }))),
      );
      const geo = baseplate(plate, style, magnets);
      const p = geo.getAttribute("position").array;
      let volume = 0;
      for (let i = 0; i < p.length; i += 9) {
        const [a, b, c, d, e, f, g, h, k] = p.subarray(i, i + 9);
        volume +=
          (a * (e * k - f * h) - b * (d * k - f * g) + c * (d * h - e * g)) / 6;
      }
      close(volume, exact.volume, exact.volume * 0.001);
      geo.computeBoundingBox();
      const { min, max } = geo.boundingBox;
      close(max.y - min.y, exact.max[2]);
    }
});
test("dovetails still assemble when the plate holds magnets", async () => {
  for (const magnets of [standard, largest]) {
    const placed = [];
    const data = plateData("lightweight", magnets, {
      plate: layout(168, 84, 1, 1),
      tabs: true,
      bedX: 90,
      bedY: 90,
    });
    for (const { spec, x, y } of platePlan(data).pieces) {
      const mesh = solid(parts(spec)[0]),
        piece = mesh.translate([x, -y - spec.h, 0]);
      mesh.delete();
      for (const other of placed) {
        const overlap = piece.intersect(other);
        close(overlap.volume(), 0);
        overlap.delete();
      }
      placed.push(piece);
    }
    assert.ok(placed.length > 1);
    placed.forEach((piece) => piece.delete());
  }
  const sample = await run("fit-sample", {
    clearance: 0.2,
    style: "solid",
    magnets: standard,
    format: "stl",
  });
  const plain = await run("fit-sample", {
    clearance: 0.2,
    style: "solid",
    format: "stl",
  });
  assert.ok(sample.length > plain.length);
});
test("saved parts keep their magnets, and bulk exports use them", () => {
  const print = { tabs: false };
  const part = (magnets) => ({
    version: 1,
    name: "Plate",
    type: "Baseplate",
    unit: "mm",
    print,
    design: {
      dimensions: [84, 42],
      custom: false,
      alignX: 1,
      alignY: 1,
      style: "solid",
      color: "#FFFFFF",
      ...(magnets === undefined ? {} : { magnets }),
    },
  });
  const read = (magnets) => readProject(part(magnets), ["#FFFFFF"]).design;
  for (const magnets of [standard, largest]) {
    assert.deepEqual(read(magnets).magnets, magnets);
    assert.equal(modelRequest(part(magnets)).magnets, magnets);
  }
  assert.deepEqual(read({ ...standard, markup: "<b>" }).magnets, standard);
  assert.equal(read(null).magnets, null);
  assert.ok(!("magnets" in read(undefined)));
  for (const bad of ["6x2", { size: "<b>" }, { ...largest, diameter: 20 }])
    assert.throws(() => read(bad), /Invalid or unsupported/);
});
test("previews know where the magnet holes end", async () => {
  for (const [data, z] of [
    [boxData(standard), 2.4],
    [cutData(standard), 2.4],
    [plateData("lightweight", standard), 0.8],
    [plateData("solid", standard), 0.8],
  ]) {
    const { holeZ, meshes } = await run("plan", data);
    close(holeZ, z);
    const [v] = Object.values(meshes)[0];
    assert.ok(v.some((n, i) => i % 3 === 2 && Math.abs(n - holeZ) < 1e-4));
  }
  assert.equal((await run("plan", boxData(null))).holeZ, undefined);
});
test("the note states the hole and the extra plate thickness", () => {
  assert.equal(
    magnetNote(standard),
    "Holes are 6.5 mm wide and 2.4 mm deep, four per cell. They open at the bottom of the feet.",
  );
  assert.match(magnetNote(standard, "lightweight"), / 2\.85 mm thicker/);
  assert.match(magnetNote(standard, "solid"), / 1\.2 mm thicker/);
});
test("every workflow has a Magnets section", () => {
  const html = readFileSync(
    new URL("../src/static/index.html", import.meta.url),
    "utf8",
  );
  for (const id of ["plateMagnets", "boxMagnets", "cutMagnets"])
    assert.ok(html.includes(`id="${id}"`), `${id} is missing`);
});
