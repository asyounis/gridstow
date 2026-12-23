// Baseplates that end in half a cell, for drawers that don't divide evenly.
import { test } from "node:test";
import assert from "node:assert/strict";
import init from "manifold-3d";
import {
  boxSpec,
  findSpot,
  moveTo,
  plateGrid,
  rotate,
  settle,
  step,
} from "../src/static/arrangement.js";
import { baseplate, plateLayout } from "../src/static/baseplate.js";
import { defaultBox } from "../src/static/defaults.js";
import { parts } from "../src/static/engine/engine.js";
import { cellsIn } from "../src/static/engine/grid.js";
import { boxPlan, platePlan } from "../src/static/engine/plan.js";
import { readProject } from "../src/static/projectFormat.js";
import { plateSize } from "../src/static/projectSettings.js";

const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const solid = ({ v, f }) =>
  new Manifold(new Mesh({ numProp: 3, vertProperties: v, triVerts: f }));
const close = (a, b, e = 0.001) =>
  assert.ok(Math.abs(a - b) <= e, `${a} differs from ${b}`);
const bed = { bedX: 2000, bedY: 2000, margin: 0, rotate: false };
const design = (options) => ({
  dimensions: [105, 63],
  custom: false,
  halfCells: true,
  alignX: 1,
  alignY: 1,
  ...options,
});
const plan = (plate, options) =>
  platePlan({
    ...bed,
    plate,
    maxX: 12,
    maxY: 12,
    clearance: 0.2,
    strategy: "balanced",
    tabs: false,
    style: "lightweight",
    magnets: null,
    ...options,
  });
const grids = [30, 42, 60];
const styles = ["solid", "lightweight", "ultralight"];
const wide = {
  size: "other",
  diameter: 8,
  thickness: 2,
  side: 0.5,
  extra: 0.4,
};

test("half cells use a leftover strip of at least half a cell", () => {
  const drawer = { dimensions: [320, 230], custom: true, alignX: 0, alignY: 1 };
  const whole = plateLayout(design({ ...drawer, halfCells: false }));
  assert.deepEqual([whole.width, whole.depth, whole.right], [7, 5, 26]);
  const half = plateLayout(design(drawer));
  // The other side has only 20 mm left over.
  assert.deepEqual(
    [half.width, half.depth, half.left, half.right],
    [7.5, 5, 0, 5],
  );
  assert.deepEqual([half.back, half.front], [10, 10]);
  assert.equal(cellsIn(12.5 * 35.7, 35.7, true), 12.5);
  assert.equal(cellsIn(12.5 * 35.7, 35.7), 12);
});
test("boxes seat in half cells on every grid, style and magnet size", () => {
  for (const pitch of grids)
    for (const style of styles)
      for (const magnets of [null, { size: "6x2" }]) {
        const plate = plateLayout(
          design({ dimensions: [2.5 * pitch, 1.5 * pitch], pitch }),
        );
        const base = solid(
          parts(plan(plate, { style, magnets }).pieces[0].spec)[0],
        );
        assert.equal(base.status(), "NoError");
        assert.equal(base.decompose().length, 1);
        const { min, max } = base.boundingBox();
        close(max[0] - min[0], 2.5 * pitch);
        close(max[1] - min[1], 1.5 * pitch);
        const top = max[2] - (style === "ultralight" ? 2.2 : 5);
        const overlap = (width, depth, x, y) => {
          const box = {
            ...defaultBox,
            halfCells: true,
            width,
            depth,
            pitch,
            magnets,
          };
          const bin = solid(
            parts(boxPlan({ ...bed, box }).pieces[0].spec, true)[0],
          );
          // Rows count from the back, which is the far side of the model.
          return base
            .intersect(
              bin.translate([
                x * pitch + 0.25,
                (1.5 - y - depth) * pitch + 0.25,
                top + 0.3501,
              ]),
            )
            .volume();
        };
        close(overlap(0.5, 0.5, 2, 1), 0, 0.01);
        close(overlap(0.5, 1, 2, 0), 0, 0.01);
        close(overlap(1.5, 1.5, 1, 0), 0, 0.01);
        assert.ok(overlap(0.5, 1, 1.75, 0) > 1);
      }
});
test("magnet holes in half cells line up with half-size boxes", () => {
  for (const pitch of grids) {
    const plate = plateLayout(
      design({ dimensions: [1.5 * pitch, 1.5 * pitch], pitch }),
    );
    const make = (style, magnets) =>
      solid(parts(plan(plate, { style, magnets }).pieces[0].spec)[0]);
    const base = make("solid", { size: "6x2" });
    // Slice through the holes, just below the ledge that feet rest on.
    const slice = base.slice(base.boundingBox().max[2] - 5 + 0.2);
    const holes = slice
      .toPolygons()
      .map((path) => {
        const xs = path.map((p) => p[0]),
          ys = path.map((p) => p[1]);
        return [
          (Math.min(...xs) + Math.max(...xs)) / 2,
          1.5 * pitch - (Math.min(...ys) + Math.max(...ys)) / 2,
          Math.max(...xs) - Math.min(...xs),
        ];
      })
      .filter(([, , w]) => w < 10);
    // One per half-size foot.
    assert.equal(holes.length, 9);
    for (const n of holes.flatMap(([x, y]) => [x, y]))
      close(Math.min(n % pitch, pitch - (n % pitch)), 8, 0.01);
  }
});
test("magnets too wide for a small half cell are left out of it", () => {
  for (const style of styles) {
    const make = (dimensions) =>
      solid(
        parts(
          plan(plateLayout(design({ dimensions, pitch: 30 })), {
            style,
            magnets: wide,
          }).pieces[0].spec,
        )[0],
      );
    const base = make([45, 30]);
    assert.equal(base.status(), "NoError");
    // Removing the left cell leaves the same half cell on any plate.
    assert.ok(base.volume() > make([30, 30]).volume());
  }
});
test("split plates keep the half cell on the last piece", () => {
  const plate = plateLayout(
    design({ dimensions: [320, 63], custom: true, alignX: 0 }),
  );
  const { pieces, columns } = plan(plate, { bedX: 180, tabs: true });
  assert.equal(columns, 2);
  assert.equal(
    pieces.reduce((n, { spec }) => n + spec.nx, 0),
    7.5,
  );
  assert.ok(Number.isInteger(pieces[0].spec.nx));
  close(
    pieces.reduce((n, { spec }) => n + spec.w, 0),
    320,
  );
  assert.ok(pieces.every(({ size }) => size[0] <= 180));
  // The joined pieces, tabs included, don't run into each other.
  const [a, b] = pieces.map(({ spec }) => solid(parts(spec)[0]));
  const joined = b.translate([pieces[1].x, 0, 0]);
  close(a.intersect(joined).volume(), 0);
  assert.equal(plan({ ...plate, width: 12.5 }).pieces[0].spec.nx, 12.5);
  assert.throws(() => plan({ ...plate, width: 7.25 }), /whole or half cells/);
  assert.throws(() => plan({ ...plate, width: 13 }), /between 1 and 12.5/);
});
test("the preview covers the whole plate", () => {
  for (const pitch of grids)
    for (const style of styles)
      for (const magnets of [null, { size: "6x2" }, wide]) {
        const plate = plateLayout(
          design({
            dimensions: [2.5 * pitch + 4, 1.5 * pitch + 2],
            custom: true,
            alignX: 0,
            pitch,
          }),
        );
        const geo = baseplate(plate, style, magnets);
        const { array } = geo.getAttribute("position");
        assert.ok(array.every(Number.isFinite));
        geo.computeBoundingBox();
        const { min, max } = geo.boundingBox;
        close(max.x, 1.25 * pitch + 2);
        close(min.x, -1.25 * pitch - 2);
        close(max.z - min.z, 1.5 * pitch + 2);
      }
});
test("half cells are saved and follow a new grid size", () => {
  const read = (d) =>
    readProject(
      {
        version: 1,
        name: "Plate",
        type: "Baseplate",
        unit: "mm",
        print: {},
        design: { ...d, style: "solid", color: "#FFFFFF" },
      },
      ["#FFFFFF"],
    ).design;
  assert.equal(read(design()).halfCells, true);
  assert.equal(read(design({ halfCells: undefined })).halfCells, undefined);
  assert.throws(() => read(design({ halfCells: 1 })), /Invalid/);
  assert.deepEqual(plateSize(design(), 50), [125, 75]);
  assert.deepEqual(plateSize(design({ halfCells: false }), 50), [100, 50]);
});

const grid = plateGrid({ design: design() });
const spec = (name, width, halfCells) => [
  name.toLowerCase(),
  { ...boxSpec({ ...defaultBox, width, depth: 1, halfCells }), name },
];
const specs = new Map([
  spec("Slim", 0.5, true),
  spec("Fine", 1, true),
  spec("Whole", 1, false),
]);
const at = (part, x, y, turn = 0) => ({ part, x, y, turn });
test("layouts put half-size boxes in half cells, held on every side", () => {
  assert.deepEqual([grid.width, grid.depth], [2.5, 1.5]);
  const [slim] = settle([at("slim", 2, 0)], specs, grid);
  assert.deepEqual([slim.error, slim.slides], [undefined, []]);
  const [out] = settle([at("slim", 2.5, 0)], specs, grid);
  assert.match(out.error, /past the edge/);
  const items = [at("fine", 0, 0), at("fine", 1, 0)];
  assert.deepEqual(
    findSpot(items, "slim", 1, specs, grid).item,
    at("slim", 2, 0),
  );
});
test("whole boxes stop at the last whole cell", () => {
  const whole = at("whole", 1, 0);
  assert.match(
    settle([at("whole", 2, 0)], specs, grid)[0].error,
    /past the edge/,
  );
  // With and without half-size boxes around, which make the steps smaller.
  for (const items of [[whole], [at("slim", 0, 0), whole]]) {
    assert.equal(step(items, whole, 1, 0, specs, grid).move, undefined);
    assert.equal(step(items, whole, 0, 1, specs, grid).move, undefined);
    const [moved] = moveTo(items, whole, 9, 9, specs, grid).moved;
    assert.deepEqual([moved.x, moved.y], [1, 0]);
  }
  const [turned] = rotate([whole], whole, specs, grid).moved;
  assert.deepEqual([turned.x, turned.y], [1, 0]);
  const fine = at("fine", 1, 0);
  assert.equal(step([fine], fine, 1, 0, specs, grid).move.moved[0].x, 1.5);
});
