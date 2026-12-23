import { test } from "node:test";
import assert from "node:assert/strict";
import init from "manifold-3d";
import { boxPlan } from "../src/static/engine/plan.js";
import { parts } from "../src/static/engine/engine.js";
import { notchesOf } from "../src/static/engine/notch.js";
import { boxSpec, settle } from "../src/static/arrangement.js";
import { defaultBox } from "../src/static/defaults.js";

const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const design = (options) => ({ ...defaultBox, ...options });
const build = (options) => {
  const bed = { bedX: 520, bedY: 520, margin: 0, rotate: false };
  const { spec } = boxPlan({ ...bed, box: design(options) }).pieces[0];
  const [{ v, f }] = parts(spec, true);
  return new Manifold(new Mesh({ numProp: 3, vertProperties: v, triVerts: f }));
};
const close = (a, b, e = 0.01) =>
  assert.ok(Math.abs(a - b) <= e, `${a} differs from ${b}`);
// Volume of a body inside a region given as [x, y, z, dx, dy, dz].
function filled(body, [x, y, z, ...size]) {
  const cube = Manifold.cube(size),
    region = cube.translate([x, y, z]),
    overlap = body.intersect(region);
  try {
    return overlap.volume();
  } finally {
    [cube, region, overlap].forEach((m) => m.delete());
  }
}
const sound = (body) => {
  assert.equal(body.status(), "NoError");
  assert.equal(body.decompose().length, 1);
};

// A 3 × 2 box is 125.5 × 83.5 mm and its walls are 1.2 mm.
const middles = {
  front: [62.75 - 10, 0, 28, 20, 1.2, 14],
  back: [62.75 - 10, 82.3, 28, 20, 1.2, 14],
  left: [0, 41.75 - 10, 28, 1.2, 20, 14],
  right: [124.3, 41.75 - 10, 28, 1.2, 20, 14],
};
test("each chosen wall is open in the middle and the others stay whole", () => {
  for (const side of Object.keys(middles)) {
    const body = build({ notchSides: [side] });
    sound(body);
    for (const [name, region] of Object.entries(middles))
      close(filled(body, region), name === side ? 0 : 20 * 1.2 * 14);
    body.delete();
  }
});
test("a notch has the chosen size, round corners and a sill", () => {
  const body = build({ notchSides: ["front"], notchWidth: 30, notchDepth: 25 });
  const wall = (x, z, dx, dz) => filled(body, [x, 0, z, dx, 1.2, dz]);
  // Straight sides 15 mm from the middle, and a level bottom 25 mm down.
  close(wall(47.75, 28, 30, 11), 0);
  close(wall(46.75, 28, 1, 11), 1.2 * 11);
  close(wall(77.75, 28, 1, 11), 1.2 * 11);
  close(wall(58, 16, 9, 1), 1.2 * 9);
  close(wall(58, 17.05, 9, 5), 0);
  // The lower corners are filled in by a 10 mm curve.
  const corner = wall(47.75, 17, 10, 10) / 1.2;
  close(corner, 100 * (1 - Math.PI / 4), 0.5);
  body.delete();
});
test("every compartment along a wall gets its own notch", () => {
  const at = (options) => notchesOf(design(options)).map((n) => [n.side, n.at]);
  const sides = ["left", "front"];
  const found = at({ notchSides: sides, columns: 3, rows: 2 });
  assert.deepEqual(
    found.map(([side]) => side),
    ["front", "front", "front", "left", "left"],
  );
  close(found[1][1], 62.75);
  close(found[0][1] + found[2][1], 125.5);
  close(found[3][1] + found[4][1], 83.5);
  // Diagonal dividers meet the walls anywhere, so there is one in the middle.
  const diagonal = at({ notchSides: sides, columns: 3, diagonal: true });
  assert.deepEqual(diagonal, [
    ["front", 62.75],
    ["left", 41.75],
  ]);
});
test("notches shrink to leave posts beside them and a sill above the floor", () => {
  const options = { notchSides: ["front"], notchWidth: 200, notchDepth: 160 };
  const [one] = notchesOf(design(options));
  close(one.width, 123.1 - 10);
  close(one.depth, 42 - 4.75 - 1.2 - 3);
  const [narrow] = notchesOf(design({ ...options, columns: 4 }));
  close(narrow.width, (125.5 - 5 * 1.2) / 4 - 10);
  const body = build({ ...options, columns: 4 });
  sound(body);
  body.delete();
});
test("a scoop leads straight to a front notch", () => {
  const options = { scoop: true, notchDepth: 30 };
  const region = [60, 0, 12.05, 5, 30, 30];
  const whole = build(options),
    cut = build({ ...options, notchSides: ["front"] });
  assert.ok(filled(whole, region) > 200);
  close(filled(cut, region), 0);
  // Below the notch the scoop is still there.
  const low = [60, 0, 6, 5, 30, 5.9];
  close(filled(cut, low), filled(whole, low));
  sound(cut);
  [whole, cut].forEach((b) => b.delete());
});
test("side notches stay in front of the label shelf", () => {
  const options = { label: "", notchSides: ["left", "right"], rows: 2 };
  const shelf = [0, 68.5, 6, 125.5, 15, 36];
  const whole = build({ ...options, notchSides: [] }),
    cut = build(options);
  close(filled(whole, shelf), filled(cut, shelf));
  sound(cut);
  [whole, cut].forEach((b) => b.delete());
});
test("notches build with every other option", () => {
  for (const options of [
    { stackable: true },
    { stackable: true, scoop: true, columns: 3, rows: 2, notchWidth: 10 },
    { stackable: true, wall: 3, floor: 3, notchDepth: 160 },
    { diagonal: true, scoop: true, notchDepth: 160 },
    { halfCells: true, width: 1.5, depth: 0.5 },
    { pitch: 50, bodyMM: 21 },
    { wall: 0.8, notchWidth: 200, bodyMM: 168, notchDepth: 160 },
    { magnets: { size: "6x2" } },
  ]) {
    const body = build({ ...options, notchSides: ["front", "left", "right"] });
    sound(body);
    body.delete();
  }
});
test("combinations that need the same wall are refused", () => {
  const lid = (type) => ({ type, gap: 0.2 });
  for (const [options, message] of [
    [{ notchSides: ["back"], label: "" }, /label shelf needs the back/],
    [{ notchSides: ["back"], lid: lid("hinged") }, /hinge needs the back/],
    [{ notchSides: ["back"], lid: lid("latch") }, /hinge needs the back/],
    [{ notchSides: ["front"], lid: lid("latch") }, /latch needs the front/],
    [{ notchSides: ["left"], lid: lid("snap") }, /grips the left and right/],
    [{ notchSides: ["front"], columns: 8 }, /too narrow/],
    [{ notchSides: ["front"], bodyMM: 14, floor: 3 }, /too low/],
    [{ notchSides: ["top"] }, /Choose the front/],
    [{ notchSides: ["front"], notchWidth: 5 }, /between 8 and 200/],
  ])
    assert.throws(() => notchesOf(design(options)), message);
  // A hinged lid turns into a flat one on a box with a lip.
  const flat = { notchSides: ["back"], lid: lid("hinged"), stackable: true };
  assert.equal(notchesOf(design(flat)).length, 1);
});

const grid = { width: 5, depth: 5 };
const place = (options, items) => {
  const specs = new Map([
    ["below", { name: "Below", ...boxSpec(design(options)) }],
    ["cell", { name: "Cell", ...boxSpec(design({ width: 1, depth: 1 })) }],
  ]);
  return settle(items, specs, grid);
};
const item = (part, x, y, turn = 0) => ({ part, x, y, turn });
test("a small notch still lets a box stack and lock", () => {
  const [, top] = place(
    { width: 1, depth: 1, stackable: true, notchSides: ["front", "left"] },
    [item("below", 0, 0), item("cell", 0, 0)],
  );
  assert.equal(top.error, undefined);
  assert.deepEqual(top.slides, []);
});
test("a wide notch leaves nothing to rest on, whichever way it is turned", () => {
  const options = {
    width: 3,
    depth: 1,
    stackable: true,
    notchSides: ["front"],
    notchWidth: 70,
  };
  // The middle cell of the box, for each quarter turn.
  for (const [turn, x, y] of [
    [0, 1, 0],
    [1, 0, 1],
    [2, 1, 0],
    [3, 0, 1],
  ]) {
    const middle = item("cell", x, y);
    const [, top] = place(options, [item("below", 0, 0, turn), middle]);
    assert.match(top.error, /would tip/);
    const whole = { ...options, notchSides: [] };
    const [, fine] = place(whole, [item("below", 0, 0, turn), middle]);
    assert.equal(fine.error, undefined);
  }
  // Beside the notch the rim still holds a box.
  const [, beside] = place(options, [item("below", 0, 0), item("cell", 0, 0)]);
  assert.equal(beside.error, undefined);
  assert.deepEqual(beside.slides, ["right"]);
});
