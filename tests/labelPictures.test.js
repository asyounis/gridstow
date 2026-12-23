import { test } from "node:test";
import assert from "node:assert/strict";
import init from "manifold-3d";
import { defaultBox } from "../src/static/defaults.js";
import { parts } from "../src/static/engine/engine.js";
import { pictures, pictureWidth } from "../src/static/engine/labelPictures.js";
import { boxPlan } from "../src/static/engine/plan.js";

const wasm = await init();
wasm.setup();
const { CrossSection, Manifold, Mesh } = wasm;

const volumes = (box) => {
  const { pieces } = boxPlan({
    bedX: 256,
    bedY: 256,
    margin: 0,
    rotate: false,
    box: { ...defaultBox, width: 1, depth: 1, ...box },
  });
  return parts(pieces[0].spec).map(({ v, f }) => {
    const body = new Manifold(
      new Mesh({ numProp: 3, vertProperties: v, triVerts: f }),
    );
    assert.equal(body.status(), "NoError");
    const volume = body.volume();
    body.delete();
    return volume;
  });
};
const total = (list) => list.reduce((sum, n) => sum + n, 0);
const plain = total(volumes({ label: "M3x12", labelMode: "engrave" }));

for (const [key, { name, paths }] of Object.entries(pictures))
  test(`label picture: ${key}`, () => {
    assert(name);
    const points = paths.flat();
    assert(points.flat().every(Number.isFinite));
    const xs = points.map(([x]) => x),
      ys = points.map(([, y]) => y);
    assert(Math.abs(Math.min(...xs)) < 0.01, "starts at x = 0");
    assert(pictureWidth(key) <= 12.5, "leaves room for the text");
    assert(Math.max(...ys) <= 3.25 && Math.min(...ys) >= -3.25);
    assert(Math.abs(Math.max(...ys) + Math.min(...ys)) < 0.1, "centered");

    const drawing = CrossSection.evenOdd(paths);
    const area = drawing.area();
    assert(area > 5);
    // Lines and gaps under 0.45 mm vanish in these two passes. Only slivers at
    // sharp corners may go.
    const lines = drawing.offset(-0.225, "Miter").offset(0.225, "Miter");
    const gaps = drawing.offset(0.225, "Miter").offset(-0.225, "Miter");
    assert(area - lines.area() < 0.15, "no thin lines");
    assert(gaps.area() - area < 0.15, "no thin gaps");
    for (const shape of [drawing, lines, gaps]) shape.delete();

    const box = { label: "M3x12", picture: key };
    // Engraving the picture removes material that the text alone leaves.
    const engraved = total(volumes({ ...box, labelMode: "engrave" }));
    assert(plain - engraved > 1);
    // On its own, the engraving is exactly the drawing, 0.6 mm deep.
    const alone = total(volumes({ ...box, label: "", labelMode: "engrave" }));
    const blank = total(volumes({ label: "", labelMode: "engrave" }));
    assert(Math.abs(blank - alone - 0.6 * area) < 0.05, "whole drawing");
    assert(volumes({ ...box, labelMode: "raised" }).every((v) => v > 0));
    for (const size of [{ width: 2 }, { depth: 2 }])
      assert.equal(volumes({ ...box, ...size, scoop: true }).length, 1);
  });

test("a label picture goes to the left of the text", () => {
  // Weigh what engraving removes from each half of the shelf. The full stop
  // is far lighter than the washer.
  const removed = (box) => {
    const bodies = [box, { label: "" }].map((change) => {
      const { pieces } = boxPlan({
        bedX: 256,
        bedY: 256,
        margin: 0,
        rotate: false,
        box: {
          ...defaultBox,
          width: 1,
          depth: 1,
          labelMode: "engrave",
          ...change,
        },
      });
      const [{ v, f }] = parts(pieces[0].spec);
      return new Manifold(
        new Mesh({ numProp: 3, vertProperties: v, triVerts: f }),
      );
    });
    const halves = [0, 20.75].map((x) => {
      const half = Manifold.cube([20.75, 42, 60]).translate([x, 0, 0]);
      const [now, before] = bodies.map((body) => {
        const cut = body.intersect(half);
        const volume = cut.volume();
        cut.delete();
        return volume;
      });
      half.delete();
      return before - now;
    });
    bodies.forEach((body) => body.delete());
    return halves;
  };
  const [left, right] = removed({ label: "..........", picture: "washer" });
  assert(left > right + 1, `${left} left, ${right} right`);
});

test("text separated by | labels each column of a divided box", () => {
  const box = { width: 4, columns: 4, picture: "nut", labelMode: "engrave" };
  const cut = (change) =>
    total(volumes({ ...box, label: "", picture: null })) -
    total(volumes({ ...box, ...change }));
  // Four pictures and four texts take far more away than one of each.
  assert(cut({ label: "M3|M4|M5|M6" }) > 3 * cut({ label: "M3" }));
  // Columns too narrow for the picture keep their text.
  assert(cut({ width: 2, label: "M3|M4|M5|M6" }) !== 0);
  assert.throws(
    () => volumes({ ...box, label: "M3|M4" }),
    /one label per column/,
  );
  assert.throws(() => volumes({ ...box, picture: null, label: "|||" }));
});
