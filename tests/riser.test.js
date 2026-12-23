// Risers sit in a baseplate, hold bins on top and follow the project.
import { test } from "node:test";
import assert from "node:assert/strict";
import init from "manifold-3d";
import {
  boxSpec,
  moveTo,
  riserSpec,
  settle,
} from "../src/static/arrangement.js";
import { autofill } from "../src/static/autofill.js";
import { layout as plateLayout } from "../src/static/baseplate.js";
import { defaultBox, defaultRiser } from "../src/static/defaults.js";
import { parts, run } from "../src/static/engine/engine.js";
import { boxPlan, platePlan, riserPlan } from "../src/static/engine/plan.js";
import { magnetNote } from "../src/static/magnets.js";
import { modelRequest } from "../src/static/models.js";
import { readCollection } from "../src/static/projectFormat.js";
import {
  applySettings,
  fresh,
  lifted,
  overrides,
  riserNote,
} from "../src/static/projectSettings.js";

const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const solid = ({ v, f }) =>
  new Manifold(new Mesh({ numProp: 3, vertProperties: v, triVerts: f }));
const close = (a, b, e = 0.001) =>
  assert.ok(Math.abs(a - b) <= e, `${a} differs from ${b}`);
const bed = { bedX: 2000, bedY: 2000, margin: 0, rotate: false };
const standard = { size: "6x2" };
const spec = (options) =>
  riserPlan({ ...bed, riser: { ...defaultRiser, ...options } }).pieces[0].spec;
const riser = (options) => solid(parts(spec(options), true)[0]);
const box = (options) =>
  solid(
    parts(
      boxPlan({ ...bed, box: { ...defaultBox, ...options } }).pieces[0].spec,
      true,
    )[0],
  );
const plate = (pitch, magnets) =>
  solid(
    parts(
      platePlan({
        ...bed,
        plate: plateLayout(2 * pitch, pitch, 1, 1, pitch),
        maxX: 12,
        maxY: 12,
        clearance: 0.2,
        strategy: "balanced",
        tabs: false,
        style: "lightweight",
        magnets,
      }).pieces[0].spec,
    )[0],
  );

test("risers are one solid piece of the right size", () => {
  for (const pitch of [30, 60])
    for (const bodyMM of [7, 11.5, 21, 168])
      for (const wall of [0.8, 3])
        for (const magnets of [null, standard]) {
          const body = riser({ pitch, bodyMM, wall, magnets, width: 3 });
          assert.equal(body.status(), "NoError");
          assert.equal(body.decompose().length, 1);
          const { min, max } = body.boundingBox();
          [3 * pitch - 0.5, 2 * pitch - 0.5, lifted({ bodyMM })].forEach(
            (size, axis) => close(max[axis] - min[axis], size),
          );
          body.delete();
        }
});
test("risers seat in a baseplate and hold a bin exactly at their height", () => {
  for (const pitch of [30, 42, 55.5])
    for (const magnets of [null, standard]) {
      const same = { pitch, magnets, width: 2, depth: 1 };
      const body = riser({ ...same, bodyMM: 14 }),
        base = plate(pitch, magnets);
      const top = base.boundingBox().max[2] - 5 + 0.3501;
      close(
        base.intersect(body.translate([0.25, 0.25, top])).volume(),
        0,
        0.01,
      );
      for (const width of [1, 2]) {
        const bin = box({ ...same, width });
        close(body.intersect(bin.translate([0, 0, 14.0001])).volume(), 0, 0.01);
        // It rests on the shelf, and the rim stops it from sliding.
        assert.ok(body.intersect(bin.translate([0, 0, 13.9])).volume() > 1);
        assert.ok(body.intersect(bin.translate([0.8, 0, 14.01])).volume() > 1);
      }
    }
});
test("magnets in a riser face those in the plate and the bin", () => {
  const options = { width: 1, depth: 1, bodyMM: 21, magnets: standard };
  const body = riser(options);
  const at = (z) =>
    Manifold.cylinder(2.3, 3.2, 3.2, 32).translate([7.75, 7.75, z]);
  close(body.intersect(at(0.05)).volume(), 0);
  close(body.intersect(at(21 - 2.35)).volume(), 0);
  // Closed above the lower magnet and below the upper one.
  const plug = (z) =>
    Manifold.cylinder(0.7, 3, 3, 32).translate([7.75, 7.75, z]);
  for (const z of [2.45, 21 - 3.15])
    close(body.intersect(plug(z)).volume(), plug(z).volume(), 0.01);
});
test("magnets need room between them", () => {
  const thick = {
    size: "other",
    diameter: 6,
    thickness: 4,
    side: 0.5,
    extra: 0.75,
  };
  assert.throws(() => spec({ bodyMM: 7, magnets: thick }), /at least 10\.3 mm/);
  spec({ bodyMM: 10.3, magnets: thick });
  spec({ bodyMM: 7, magnets: standard });
  assert.throws(() => spec({ bodyMM: 6 }), /between 7 and 168/);
  assert.throws(() => spec({ width: 1.2 }), /whole grid units/);
  assert.match(
    magnetNote(standard, "riser"),
    /under the feet and in the socket/,
  );
});
test("saved risers preview, download and estimate like other parts", async () => {
  const print = {
    bedX: "256",
    bedY: "256",
    margin: "0",
    maxX: "12",
    maxY: "12",
  };
  const design = { ...defaultRiser, magnets: standard };
  const request = modelRequest({ type: "Riser", design, print });
  const { holeZ, meshes, pieces } = await run("plan", request);
  assert.equal(pieces.length, 1);
  holeZ.forEach((z, i) => close(z, [2.4, 18.6][i]));
  const [v, , colors] = meshes.riser;
  for (const z of holeZ)
    assert.ok(v.some((n, i) => i % 3 === 2 && Math.abs(n - z) < 1e-4));
  assert.equal(colors[0][1], design.bodyColor.toUpperCase());
  for (const format of ["3mf", "stl"])
    assert.ok((await run("download", { ...request, format })).length > 1000);
  const [mm3] = await run("estimate", request);
  assert.ok(mm3 > 1000);
});

const grid = { width: 6, depth: 4 };
const specs = new Map(
  Object.entries({
    riser: riserSpec({ width: 3, depth: 3, bodyMM: 21 }),
    small: boxSpec({ width: 1, depth: 1, bodyMM: 21, stackable: true }),
    tall: boxSpec({ width: 1, depth: 3, bodyMM: 42, stackable: true }),
    wide: boxSpec({ width: 2, depth: 1, bodyMM: 21 }),
  }).map(([name, spec]) => [name, { ...spec, name }]),
);
const at = (part, x, y) => ({ part, x, y, turn: 0 });
test("a riser holds a bin on any of its cells, on every side", () => {
  const [, middle, corner] = settle(
    [at("riser", 0, 0), at("small", 1, 1), at("wide", 0, 0)],
    specs,
    grid,
  );
  for (const p of [middle, corner])
    assert.deepEqual([p.error, p.slides, p.z, p.top], [undefined, [], 21, 42]);
});
test("a short bin on a riser ends level with a tall one", () => {
  const items = [at("riser", 0, 0), at("small", 2, 0), at("tall", 3, 0)];
  const [, , , bridge] = settle([...items, at("wide", 2, 0)], specs, grid);
  assert.deepEqual([bridge.error, bridge.z], [undefined, 42]);
  // Risers stack on lipped bins and on each other, but need support as well.
  const [, , twice] = settle(
    [at("riser", 0, 0), at("riser", 0, 0), at("riser", 0, 0)],
    specs,
    grid,
  );
  assert.deepEqual([twice.error, twice.z], [undefined, 42]);
  const [, over] = settle([at("riser", 0, 0), at("riser", 1, 0)], specs, grid);
  assert.match(over.error, /hangs over/);
});

test("half-size feet sit in a riser's sockets like in a baseplate", () => {
  const options = { width: 1.5, depth: 1, halfCells: true, magnets: standard };
  const bin = box(options);
  const body = riser({ bodyMM: 14, magnets: standard });
  close(body.intersect(bin.translate([0, 0, 14.0001])).volume(), 0, 0.01);
  const local = new Map(specs)
    .set("half", { ...boxSpec({ ...options, bodyMM: 21 }), name: "half" })
    .set("strong", { ...specs.get("riser"), magnets: true, name: "strong" })
    .set("fine", {
      ...boxSpec({ width: 0.5, depth: 1, bodyMM: 21, halfCells: true }),
      name: "fine",
    });
  const on = (riser, ...items) =>
    settle([at(riser, 1, 0), ...items], local, grid).at(-1);
  // Held by the walls it touches, and loose toward the middle of a cell.
  assert.deepEqual(on("riser", at("half", 1, 0)).slides, []);
  assert.deepEqual(on("riser", at("fine", 1, 0)).slides, ["right"]);
  // Magnets face the riser's only from a corner of one of its cells.
  assert.equal(on("riser", at("half", 1.5, 0)).magnetsOff, false);
  assert.equal(on("strong", at("half", 1.5, 0)).magnetsOff, true);
  assert.equal(on("strong", at("half", 2, 0)).magnetsOff, false);
  // A whole foot can't stand on the wall between two sockets.
  assert.match(on("riser", at("small", 1.5, 0)).error, /would straddle/);
});

test("a riser stays off the half cell of a baseplate, but its bin fits", () => {
  const plate = { width: 4.5, depth: 2 };
  const local = new Map([
    ["riser", { ...riserSpec({ ...defaultRiser, width: 2 }), name: "Riser" }],
    ["bin", { ...boxSpec({ ...defaultBox, width: 1, depth: 1 }), name: "Bin" }],
  ]);
  const items = [at("riser", 0, 0), at("bin", 1, 0)];
  const { items: moved } = moveTo(items, items[0], 4, 0, local, plate);
  const [below, above] = settle(moved, local, plate);
  assert.deepEqual([below.x, above.x], [2, 3]);
  assert(!below.error && !above.error);
  assert.deepEqual(above.slides, []);
  assert(settle([at("riser", 2.5, 0)], local, plate)[0].error);
});

test("Auto-fill stacks bins on a riser", () => {
  const plate = { width: 3, depth: 3 };
  const wanted = [
    { part: "riser", count: 1 },
    { part: "small", count: 9 },
  ];
  const { items, left } = autofill(wanted, specs, plate, { stacking: true });
  assert.deepEqual(left, []);
  const placed = settle(items, specs, plate);
  assert(placed.every((p) => !p.error && !p.slides.length));
  assert.equal(placed.filter((p) => p.z === 21).length, 9);
});

const settings = { magnets: standard, height: 42, pitch: 50 };
test("a riser makes up the difference to the project's height", () => {
  const part = {
    type: "Riser",
    design: fresh("Riser", defaultRiser, settings),
  };
  const { design } = part;
  assert.deepEqual(
    [design.bodyMM, design.pitch, design.magnets, design.ownHeight],
    [21, 50, standard, false],
  );
  const change = (part, height, all) =>
    applySettings([part], { ...settings, height }, all)[0];
  assert.equal(change(part, 63).design.bodyMM, 42);
  // Never lower than a riser can be.
  assert.equal(change(part, 21).design.bodyMM, 7);
  assert.equal(change(change(part, 63), null).design.bodyMM, 21);
  const own = { ...part, design: { ...design, bodyMM: 14, ownHeight: true } };
  assert.ok(overrides(own).height);
  assert.equal(change(own, 63).design.bodyMM, 14);
  assert.equal(change(own, 63, { height: true }).design.bodyMM, 42);
  // Its own height matches again, so it follows the project from now on.
  assert.equal(change(own, 35).design.ownHeight, false);
});
test("the note compares the stack with the project's height", () => {
  assert.equal(
    riserNote(defaultRiser, null),
    "A 21 mm (3 U) bin on this riser ends level with a 42 mm (6 U) bin.",
  );
  assert.equal(riserNote(defaultRiser, 42), riserNote(defaultRiser, null));
  assert.match(riserNote(defaultRiser, 56), /project height is 56 mm \(8 U\)/);
});
test("saved risers open again, and damaged ones are refused", () => {
  const design = JSON.parse(JSON.stringify(fresh("Riser", defaultRiser)));
  const read = (changes) =>
    readCollection(
      {
        version: 1,
        type: "Riser",
        name: "Riser",
        unit: "U",
        print: {},
        design: { ...design, ...changes },
      },
      [defaultRiser.bodyColor],
    ).parts[0].design;
  assert.deepEqual(read({ markup: "<b>" }), design);
  for (const bad of [
    { bodyMM: 6 },
    { binMM: "21" },
    { width: 13 },
    { wall: 9 },
    { bodyColor: "<b>" },
  ])
    assert.throws(() => read(bad), /Invalid or unsupported/);
});
