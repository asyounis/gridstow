import { test } from "node:test";
import assert from "node:assert/strict";
import init from "manifold-3d";
import { run } from "../src/static/engine/engine.js";
import { fitTestSpec } from "../src/static/engine/fitTest.js";
import { fitTest } from "../src/static/engine/solids.js";
import {
  fitTestRequest,
  magnetChoices,
  objects,
} from "../src/static/fitTestChoices.js";

const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const bit = { shape: "hexagon", size: 6.35 };
const label = { text: "M3x12", picture: "socket" };
const all = { magnets: { size: "6x2" }, pocket: bit, label };
const solid = (data) => {
  const [{ v, f }] = fitTest(fitTestSpec(data));
  const body = new Manifold(
    new Mesh({ numProp: 3, vertProperties: v, triVerts: f }),
  );
  assert.equal(body.status(), "NoError");
  return body;
};
const near = (a, b, e = 0.02) =>
  assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`);
// Areas of the closed gaps in a slice of the part.
const openings = (body, z) =>
  body
    .slice(z)
    .toPolygons()
    .map(
      (path) =>
        path.reduce((sum, [x, y], i) => {
          const [u, v] = path[(i + 1) % path.length];
          return sum + x * v - y * u;
        }, 0) / 2,
    )
    .filter((area) => area < 0)
    .map((area) => -area);
const circleArea = (d) => 24 * Math.sin(Math.PI / 24) * (d / 2) ** 2;

test("the three test pieces print together on a small bed", () => {
  const body = solid(all);
  assert.equal(body.decompose().length, 3);
  const { min, max } = body.boundingBox();
  near(min[2], 0);
  assert(max[0] - min[0] < 160 && max[1] - min[1] < 160);
  near(max[2], 6);
});
test("each piece can be left out, but not all of them", () => {
  const none = { magnets: null, pocket: null, label: null };
  for (const key of Object.keys(all))
    assert.equal(solid({ ...none, [key]: all[key] }).decompose().length, 1);
  assert.throws(() => fitTestSpec(none), /at least one/);
});
test("magnet holes step up in width on both faces", () => {
  const body = solid({ magnets: { size: "6x2" } });
  // 2.4 mm deep holes in a 3.2 mm piece. Slice below and above the numbers.
  near(body.boundingBox().max[2], 3.2, 0.001);
  for (const [z, kept] of [
    [0.7, "bottom"],
    [2.5, "top"],
  ]) {
    const areas = openings(body, z).sort((a, b) => a - b);
    assert.equal(areas.length, 7, kept);
    areas.forEach((area, i) => near(area, circleArea(6.1 + i / 10)));
  }
  // Both rows overlap in height only in the middle.
  assert.equal(openings(body, 1.6).length, 14);
});
test("the largest magnets leave out holes that are too wide for a foot", () => {
  const { holes, depth } = fitTestSpec({
    magnets: {
      size: "other",
      diameter: 8,
      thickness: 4,
      side: 0.5,
      extra: 0.75,
    },
  }).magnets;
  assert.deepEqual(
    holes.map(([side]) => side),
    [0.1, 0.2, 0.3, 0.4, 0.5],
  );
  assert.equal(depth, 4.75);
});
test("pockets grow by the clearance on every side and keep a floor", () => {
  const body = solid({ pocket: { shape: "circle", size: 14.5 } });
  const areas = openings(body, 3).sort((a, b) => a - b);
  assert.equal(areas.length, 5);
  areas.forEach((area, i) =>
    near(Math.sqrt((4 * area) / Math.PI), 14.5 + 0.2 * (i + 1), 0.03),
  );
  assert.equal(openings(body, 0.5).length, 0);
});
test("labels are 0.6 mm high and 0.6 mm deep", () => {
  const body = solid({ label });
  near(body.boundingBox().max[2], 2.2, 0.001);
  assert(openings(body, 1.3).length > 0);
  assert.equal(openings(body, 0.9).length, 0);
});
test("the label piece is as wide as a box on the project's grid", () => {
  for (const pitch of [undefined, 50]) {
    const { min, max } = solid({ label, pitch }).boundingBox();
    near(max[0] - min[0], (pitch ?? 42) - 0.5, 0.001);
  }
});
test("unusable choices are refused", () => {
  for (const [data, message] of [
    [{ pocket: { shape: "slot", size: 10 } }, /round or hexagonal/],
    [{ pocket: { shape: "circle", size: 3 } }, /between 4 and 20/],
    [{ pocket: { shape: "circle", size: NaN } }, /between 4 and 20/],
    [{ label: { text: "  ", picture: null } }, /Enter a label/],
    [{ label: { text: "M3", picture: "constructor" } }, /picture/],
    [{ magnets: { size: "7x7" } }, /magnet size/],
  ])
    assert.throws(() => fitTestSpec(data), message);
  assert.throws(
    () =>
      solid({
        label: { text: "A very long label for one cell", picture: null },
      }),
    /Shorten/,
  );
});
test("the engine returns a preview or a file", async () => {
  const { meshes } = await run("fit-test", all);
  assert(meshes.test[0].length && meshes.test[1].length);
  const stl = await run("fit-test", { ...all, format: "stl" });
  assert.equal(
    new DataView(stl.buffer, stl.byteOffset).getUint32(80, true),
    meshes.test[1].length / 3,
  );
  const zip = await run("fit-test", { ...all, format: "3mf" });
  assert.deepEqual([...zip.subarray(0, 2)], [80, 75]);
});
test("the window starts from the project's magnets", () => {
  assert.equal(magnetChoices(null).chosen, 0);
  assert.equal(magnetChoices({ size: "5x2" }).chosen, 2);
  const own = { size: "other", diameter: 7, thickness: 3, side: 0.2, extra: 0 };
  const { list, chosen } = magnetChoices(own);
  assert.equal(chosen, 3);
  assert.equal(list[3].name, "7 × 3 mm (project)");
  assert.deepEqual(list[3].magnets, own);
});
test("every object on offer makes a pocket", () => {
  for (const object of Object.keys(objects)) {
    const request = fitTestRequest({ object, size: 12 });
    assert.equal(request.pocket.size, objects[object].size ?? 12);
    assert.doesNotThrow(() => fitTestSpec(request));
  }
  assert.equal(fitTestRequest({ size: 12 }).pocket, null);
});
