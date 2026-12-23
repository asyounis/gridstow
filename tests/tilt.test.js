import { test } from "node:test";
import assert from "node:assert/strict";
import init from "manifold-3d";
import { boxSpec } from "../src/static/arrangement.js";
import { pla } from "../src/static/colors.js";
import { parts } from "../src/static/engine/engine.js";
import { boxPlan } from "../src/static/engine/plan.js";
import { inRows, tiltPlan } from "../src/static/engine/tilt.js";
import { itemsFor, items } from "../src/static/library/catalog.js";
import { readProject } from "../src/static/projectFormat.js";
import { follow, fresh } from "../src/static/projectSettings.js";

const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const bed = { bedX: 520, bedY: 520, margin: 0, rotate: false };
const solid = ({ v, f }) =>
  new Manifold(new Mesh({ numProp: 3, vertProperties: v, triVerts: f }));
const specOf = (box) => boxPlan({ ...bed, box }).pieces[0].spec;
const holders = items.filter(({ design }) => design.tilt);
const holder = holders.find((item) => /common types/.test(item.name));
const file = (design) => ({
  version: 1,
  type: "Box",
  name: "Holder",
  unit: "U",
  print: {},
  design: structuredClone(design),
});
const read = (design) => readProject(file(design), Object.values(pla)).design;

test("every angled holder keeps a floor, a rim and walls between its holes", () => {
  assert.equal(holders.length, 9);
  for (const item of holders)
    for (const labeled of [true, false]) {
      const { design } = item.build({ labeled });
      const spec = specOf(design);
      const { holes, front, slope, deep } = spec.tilt;
      const flat = holes.map(({ points, x, v }) =>
        points.map(([a, b]) => [a + x, b + v]),
      );
      flat.forEach((points, i) => {
        for (const [x, v] of points) {
          assert(x > 2 && x < spec.w - 2, item.name);
          assert(v > 2, item.name);
          // The far and the low end of the hole.
          const y = v * Math.cos(slope) + deep * Math.sin(slope);
          const z = front + v * Math.sin(slope) - deep * Math.cos(slope);
          assert(y < spec.h - 2 && z > 6.7, `${item.name} ${y} ${z}`);
        }
        const radius = (o) => Math.max(...o.points.map((p) => p[0]));
        for (const other of holes.slice(i + 1)) {
          const apart = Math.hypot(other.x - holes[i].x, other.v - holes[i].v);
          assert(apart > radius(other) + radius(holes[i]) + 1.9, item.name);
        }
      });
      const body = solid(parts(spec, true)[0]);
      assert.equal(body.status(), "NoError");
      assert.equal(body.decompose().length, 1);
      const { min, max } = body.boundingBox();
      assert(Math.abs(max[2] - min[2] - design.bodyMM) < 0.5, item.name);
      assert.equal(
        holes.filter((o) => o.text).length,
        labeled ? item.holds : 0,
      );
    }
});
test("the front is lower than the back, and labels sit in front of their holes", () => {
  const { tilt, height } = specOf(holder.design);
  assert(tilt.front > 7 && tilt.front < height - 20);
  for (const { v, label, points } of tilt.holes)
    assert(label + 2 < v + Math.min(...points.map((p) => p[1])));
});
test("labels print in their own color", () => {
  const made = parts(specOf(holder.design));
  assert.deepEqual(
    made.map((p) => p.name),
    ["Body", "Text"],
  );
  const { design } = holder.build({ labeled: false });
  assert.equal(parts(specOf(design)).length, 1);
});
test("angled holders grow for a finer grid and shrink back", () => {
  const box = fresh("Box", holder.design);
  const finer = follow("Box", box, { magnets: null, height: null, pitch: 30 });
  const { width, depth, bodyMM } = tiltPlan(box.tilt, 30);
  assert.deepEqual(
    [finer.width, finer.depth, finer.bodyMM],
    [width, depth, bodyMM],
  );
  assert(finer.width > box.width);
  assert.equal(specOf(finer).w, width * 30 - 0.5);
  const back = follow("Box", finer, { magnets: null, height: null, pitch: 42 });
  assert.deepEqual(
    [back.width, back.depth, back.bodyMM],
    [box.width, box.depth, box.bodyMM],
  );
  const made = itemsFor(30).find((item) => item.name === holder.name);
  assert.deepEqual(made.cells, [width, depth]);
});
test("a project height leaves angled holders alone, magnets don't", () => {
  const settings = { magnets: { size: "6x2" }, height: 21, pitch: 42 };
  const box = fresh("Box", holder.design, settings);
  assert.equal(box.bodyMM, holder.design.bodyMM);
  assert.deepEqual(box.magnets, settings.magnets);
  assert(specOf(box).magnets);
  const all = follow("Box", { ...box, ownHeight: false }, settings);
  assert.equal(all.bodyMM, holder.design.bodyMM);
});
test("nothing stands on an angled holder in a layout", () => {
  const spec = boxSpec(holder.design);
  assert.equal(spec.covered, true);
  assert.equal(spec.lip, false);
});
test("saved holders keep their holes, and bad ones are refused", () => {
  assert.deepEqual(read(holder.design).tilt, holder.design.tilt);
  const hole = { shape: "circle", width: 10 };
  for (const tilt of [
    { depth: 10, rows: [] },
    { depth: 10, rows: [[]] },
    { depth: 10, rows: "x" },
    { depth: 900, rows: [[hole]] },
    { depth: 10, rows: [[{ ...hole, width: 900 }]] },
    { depth: 10, rows: [[{ ...hole, shape: "slot" }]] },
    { depth: 10, rows: [[{ ...hole, text: 5 }]] },
    { depth: 10, rows: [Array(25).fill(hole)] },
  ])
    assert.throws(() => read({ ...holder.design, tilt }), JSON.stringify(tilt));
  assert.throws(
    () =>
      specOf({
        ...holder.design,
        tilt: { depth: 10, rows: [Array(24).fill({ ...hole, width: 60 })] },
      }),
    /too large/,
  );
});
test("holes are split into even rows", () => {
  assert.deepEqual(inRows([1, 2, 3, 4, 5], 2), [
    [1, 2, 3],
    [4, 5],
  ]);
});
