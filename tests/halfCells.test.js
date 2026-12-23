// Boxes with half-size feet, in sizes like 1.5 × 1 cells.
import { test } from "node:test";
import assert from "node:assert/strict";
import init from "manifold-3d";
import {
  boxSpec,
  cutSpec,
  findSpot,
  plateGrid,
  rotate,
  settle,
  step,
  stride,
} from "../src/static/arrangement.js";
import { layout as plateLayout } from "../src/static/baseplate.js";
import { defaultBox } from "../src/static/defaults.js";
import { parts } from "../src/static/engine/engine.js";
import { boxPlan, platePlan } from "../src/static/engine/plan.js";
import { readProject } from "../src/static/projectFormat.js";

const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const solid = ({ v, f }) =>
  new Manifold(new Mesh({ numProp: 3, vertProperties: v, triVerts: f }));
const close = (a, b, e = 0.001) =>
  assert.ok(Math.abs(a - b) <= e, `${a} differs from ${b}`);
const bed = { bedX: 2000, bedY: 2000, margin: 0, rotate: false };
const design = (options) => ({ ...defaultBox, halfCells: true, ...options });
const plan = (options) => boxPlan({ ...bed, box: design(options) });
const model = (options) => solid(parts(plan(options).pieces[0].spec, true)[0]);
const plate = (pitch, options = {}) =>
  solid(
    parts(
      platePlan({
        ...bed,
        plate: plateLayout(3 * pitch, 2 * pitch, 1, 1, pitch),
        maxX: 12,
        maxY: 12,
        clearance: 0.2,
        strategy: "balanced",
        tabs: false,
        style: "lightweight",
        magnets: null,
        ...options,
      }).pieces[0].spec,
    )[0],
  );
const ledge = 0.3501;

test("half-size boxes are half a cell smaller, with the usual gap", () => {
  for (const [width, depth] of [
    [0.5, 0.5],
    [1.5, 1],
    [2, 2.5],
  ]) {
    const { min, max } = model({ width, depth }).boundingBox();
    close(max[0] - min[0], width * 42 - 0.5);
    close(max[1] - min[1], depth * 42 - 0.5);
    close(min[2], 0);
  }
});
test("half-size boxes seat in the plate at every half cell", () => {
  for (const pitch of [30, 42, 60])
    for (const style of ["solid", "lightweight", "ultralight"])
      for (const magnets of [null, { size: "6x2" }]) {
        const base = plate(pitch, { style, magnets });
        const bin = model({ width: 1.5, depth: 1, pitch, magnets });
        assert.equal(bin.status(), "NoError");
        assert.equal(bin.decompose().length, 1);
        const top =
          base.boundingBox().max[2] - (style === "ultralight" ? 2.2 : 5);
        const overlap = (x, y) =>
          base
            .intersect(
              bin.translate([x * pitch + 0.25, y * pitch + 0.25, top + ledge]),
            )
            .volume();
        for (const [x, y] of [
          [0, 0],
          [0.5, 0],
          [1, 0.5],
          [1.5, 1],
        ])
          close(overlap(x, y), 0, 0.01);
        assert.ok(overlap(0.25, 0) > 1);
      }
});
test("a whole box between grid lines needs the smaller feet", () => {
  const base = plate(42);
  const overlap = (halfCells) =>
    base
      .intersect(
        model({ width: 1, depth: 1, halfCells }).translate([
          21.25,
          0.25,
          ledge,
        ]),
      )
      .volume();
  assert.ok(overlap(false) > 1);
  close(overlap(true), 0, 0.01);
});
test("half-size boxes lock onto lips without touching them", () => {
  const lower = model({ width: 1.5, depth: 1, bodyMM: 21, stackable: true });
  for (const width of [0.5, 1, 1.5]) {
    const upper = model({ width, depth: 1, bodyMM: 21 });
    for (let x = 0; x + width <= 1.5; x += 0.5)
      close(
        lower.intersect(upper.translate([x * 42, 0, 21.0001])).volume(),
        0,
        0.01,
      );
  }
});
test("magnet holes face the plate's from the back left corner", () => {
  const magnets = { size: "6x2" };
  for (const pitch of [30, 42])
    for (const [width, depth] of [
      [1.5, 1.5],
      [0.5, 1],
      [2, 1],
    ]) {
      const size = { width, depth, pitch };
      const holes = model(size).subtract(model({ ...size, magnets }));
      const found = holes.decompose().map((hole) => {
        const { min, max } = hole.boundingBox();
        return [
          (min[0] + max[0]) / 2 + 0.25,
          depth * pitch - 0.25 - (min[1] + max[1]) / 2,
        ];
      });
      // One magnet per foot, 8 mm from both of the nearest grid lines.
      assert.equal(found.length, 4 * width * depth);
      for (const n of found.flat())
        close(Math.min(n % pitch, pitch - (n % pitch)), 8, 0.01);
    }
});
test("half-size boxes that can't be built are refused", () => {
  assert.throws(() => plan({ width: 1.25 }), /steps of half a cell/);
  assert.throws(() => plan({ width: 0 }), /between 0.5 and 12/);
  assert.throws(
    () => plan({ width: 1.5, halfCells: false }),
    /whole grid units/,
  );
  assert.throws(() => plan({ depth: 0.5, label: "" }), /nearly close/);
  assert.throws(
    () =>
      plan({
        pitch: 30,
        magnets: {
          size: "other",
          diameter: 8,
          thickness: 2,
          side: 0.5,
          extra: 0.4,
        },
      }),
    /too small for these magnets/,
  );
});
test("half sizes are saved, and only with half cells turned on", () => {
  const read = (d) =>
    readProject(
      {
        version: 1,
        name: "Bin",
        type: "Box",
        unit: "U",
        print: {},
        design: JSON.parse(JSON.stringify(d)),
      },
      Object.values(design({})).filter((v) => /^#/.test(v)),
    ).design;
  const saved = read(design({ width: 1.5, depth: 0.5 }));
  assert.deepEqual(
    [saved.width, saved.depth, saved.halfCells],
    [1.5, 0.5, true],
  );
  const old = { ...defaultBox };
  delete old.halfCells;
  assert.equal(read(old).halfCells, false);
  for (const bad of [
    { width: 1.25 },
    { width: 0 },
    { depth: 12.5 },
    { width: 1.5, halfCells: false },
    { halfCells: 1 },
  ])
    assert.throws(() => read(design(bad)), /Invalid/);
});

const grid = { width: 4, depth: 2 };
const bin = (name, width, depth, options) => ({
  ...boxSpec(design({ width, depth, bodyMM: 21, stackable: true, ...options })),
  name,
});
const specs = new Map(
  Object.entries({
    long: bin("Long", 1.5, 1),
    slim: bin("Slim", 0.5, 1),
    fine: bin("Fine", 1, 1),
    whole: bin("Whole", 1, 1, { halfCells: false }),
    wide: bin("Wide", 2, 1, { halfCells: false }),
    strong: bin("Strong", 1.5, 1, { magnets: { size: "6x2" } }),
    tray: {
      ...cutSpec(
        { lip: true, insert: false, labels: [] },
        { cols: 1, rows: 1, height: 21 },
      ),
      name: "Tray",
    },
  }),
);
const at = (part, x, y, turn = 0) => ({ part, x, y, turn });
const run = (...items) => settle(items, specs, grid);

test("a half cell slides in its socket until something fills the rest", () => {
  assert.deepEqual(run(at("long", 0, 0))[0].slides, []);
  assert.deepEqual(run(at("long", 0.5, 0))[0].slides, []);
  assert.deepEqual(run(at("slim", 0, 0))[0].slides, ["right"]);
  assert.deepEqual(run(at("slim", 0.5, 0))[0].slides, ["left"]);
  const pair = run(at("slim", 0, 0), at("slim", 0.5, 0));
  assert.deepEqual(
    pair.map((p) => p.slides),
    [[], []],
  );
});
test("only half-size feet fit between grid lines", () => {
  assert.equal(run(at("fine", 1.5, 0))[0].error, undefined);
  assert.match(
    run(at("whole", 1.5, 0))[0].error,
    /between grid lines\. Turn on Half-cell sizes/,
  );
  assert.match(run(at("tray", 1.5, 0))[0].error, /between grid lines\.$/);
});
test("whole feet stack anywhere except across the edge of a part", () => {
  // Two 1.5 cell boxes meet in the middle of a cell.
  const pair = [at("long", 0, 0), at("long", 1.5, 0)];
  assert.equal(run(...pair, at("whole", 1.5, 0))[2].error, undefined);
  assert.match(run(...pair, at("wide", 0, 0))[2].error, /would straddle/);
  assert.equal(run(...pair, at("long", 0.5, 0))[2].error, undefined);
  assert.match(run(at("long", 0, 0), at("wide", 0, 0))[1].error, /hangs over/);
});
test("magnets that miss the plate's are reported until the box is turned", () => {
  const strong = { ...grid, magnets: true };
  const off = (item, g = strong) => settle([item], specs, g)[0].magnetsOff;
  assert.equal(off(at("strong", 0, 0)), false);
  assert.equal(off(at("strong", 0.5, 0)), true);
  assert.equal(off(at("strong", 0.5, 0, 2)), false);
  assert.equal(off(at("strong", 0, 0, 1)), false);
  assert.equal(off(at("strong", 0, 0.5, 1)), true);
  assert.equal(off(at("strong", 0, 0.5, 3)), false);
  assert.equal(off(at("strong", 0.5, 0), grid), false);
  const base = { design: { dimensions: [84, 84], alignX: 1, alignY: 1 } };
  assert.equal(plateGrid(base).magnets, false);
  base.design.magnets = { size: "6x2" };
  assert.equal(plateGrid(base).magnets, true);
});
test("keys and automatic placement step by half cells only when useful", () => {
  assert.equal(stride([], "whole", specs), 1);
  assert.equal(stride([], "long", specs), 0.5);
  assert.equal(stride([at("long", 0, 0)], "whole", specs), 0.5);
  const long = at("long", 0, 0);
  assert.equal(step([long], long, 1, 0, specs, grid).move.moved[0].x, 0.5);
  // A whole box skips the half steps where it would not seat.
  const whole = at("whole", 0, 0);
  const items = [at("slim", 3, 1), whole];
  assert.equal(step(items, whole, 1, 0, specs, grid).move.moved[0].x, 1);
  // The row holds 1.5 + 1.5 + 1 cells.
  const row = [at("long", 0, 0)];
  for (const part of ["long", "fine"])
    row.push(findSpot(row, part, 1, specs, grid).item);
  assert.deepEqual(
    row.map((i) => [i.x, i.y]),
    [
      [0, 0],
      [1.5, 0],
      [3, 0],
    ],
  );
});
test("a turned stack keeps its half-cell offsets", () => {
  const base = at("long", 0, 0);
  let items = [base, at("slim", 1, 0), at("slim", 0, 0)];
  let moved = items;
  for (let n = 0; n < 4; n++) {
    ({ items, moved } = rotate(items, moved[0], specs, grid));
    for (const p of settle(items, specs, grid))
      assert.equal(p.error, undefined);
  }
  assert.deepEqual(items, [base, at("slim", 1, 0), at("slim", 0, 0)]);
});
