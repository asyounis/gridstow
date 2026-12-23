import { test } from "node:test";
import assert from "node:assert/strict";
import { boxSpec, settle } from "../src/static/arrangement.js";
import { autofill, headroom } from "../src/static/autofill.js";
import { readCollection } from "../src/static/projectFormat.js";

const grid = (width, depth) => ({ width, depth });
const box = (width, depth, units = 3, stackable = false, halfCells = false) =>
  boxSpec({ width, depth, bodyMM: units * 7, stackable, halfCells });
// Fill a drawer and check the rules every suggestion has to follow.
function run(parts, counts, plate, options) {
  const specs = new Map(
    Object.entries(parts).map(([id, spec]) => [id, { ...spec, name: id }]),
  );
  const wanted = Object.entries(counts).map(([part, count]) => ({
    part,
    count,
  }));
  const result = autofill(wanted, specs, plate, options);
  const placed = settle(result.items, specs, plate);
  for (const p of placed) {
    assert.equal(p.error, undefined);
    // Only half-size boxes can stand loose, and only on the plate.
    if (p.spec.foot !== 0.5 || p.layer > 1) assert.deepEqual(p.slides, []);
  }
  for (const { part, count } of wanted) {
    const used = result.items.filter((item) => item.part === part).length;
    const missing = result.left.find((l) => l.part === part)?.count ?? 0;
    assert.equal(used + missing, count, part);
  }
  if (!options?.stacking) assert(placed.every((p) => p.layer === 1));
  return { ...result, placed };
}
const reasons = ({ left }) => left.map((l) => [l.part, l.count, l.reason]);

test("parts that fit are all placed, the way they were designed", () => {
  const { left, items } = run(
    { a: box(2, 1), b: box(1, 2), c: box(3, 2) },
    { a: 2, b: 1, c: 1 },
    grid(5, 4),
  );
  assert.deepEqual(left, []);
  assert.equal(items.length, 4);
  assert(items.every((item) => item.turn === 0));
});
test("parts turn when that is the only way to fit", () => {
  const { left, items } = run({ a: box(3, 1) }, { a: 2 }, grid(2, 3));
  assert.deepEqual(left, []);
  assert.deepEqual(
    items.map((item) => item.turn),
    [1, 1],
  );
});
test("a tight puzzle with no free cell is solved", () => {
  // Four turned around a hole, with the hole filled.
  const pinwheel = run(
    { long: box(3, 2), dot: box(1, 1) },
    { long: 4, dot: 1 },
    grid(5, 5),
  );
  assert.deepEqual(pinwheel.left, []);
  const mixed = run(
    {
      a: box(4, 3),
      b: box(3, 3),
      c: box(1, 5),
      d: box(1, 3),
      e: box(2, 2),
      f: box(2, 1),
    },
    { a: 1, b: 1, c: 1, d: 1, e: 1, f: 1 },
    grid(7, 5),
  );
  assert.deepEqual(mixed.left, []);
});
test("what doesn't fit is counted with a reason", () => {
  const result = run(
    {
      square: box(2, 2),
      huge: box(6, 1),
      tall: box(1, 1, 12),
      empty: { ...box(1, 1), error: "has no objects yet" },
    },
    { square: 5, huge: 1, tall: 2, empty: 1 },
    grid(4, 4),
    { limit: 60 },
  );
  assert.equal(result.items.length, 4);
  assert.deepEqual(reasons(result), [
    ["square", 1, "has no room left"],
    ["huge", 1, "is larger than the drawer"],
    ["tall", 2, "is too tall for the drawer"],
    ["empty", 1, "has no objects yet"],
  ]);
  assert.deepEqual(
    result.left.map((l) => l.full),
    [true, false, false, false],
  );
});
test("the plate is covered as far as possible when there are too many", () => {
  const { items } = run(
    { big: box(3, 3), small: box(1, 1) },
    { big: 2, small: 20 },
    grid(5, 3),
  );
  assert.equal(items.filter((i) => i.part === "big").length, 1);
  assert.equal(items.filter((i) => i.part === "small").length, 6);
});
test("stacking starts only when the plate is full", () => {
  const parts = { bin: box(2, 2, 3, true) };
  const flat = run(parts, { bin: 4 }, grid(4, 4), { stacking: true });
  assert(flat.placed.every((p) => p.layer === 1));
  const six = run(parts, { bin: 6 }, grid(4, 4), { stacking: true });
  assert.deepEqual(six.left, []);
  assert.equal(six.placed.filter((p) => p.layer === 2).length, 2);
  assert.equal(run(parts, { bin: 6 }, grid(4, 4)).left[0].count, 2);
});
test("bins with a lip go below the ones without", () => {
  const { left, placed } = run(
    { plain: box(3, 3), lipped: box(3, 3, 3, true) },
    { plain: 1, lipped: 1 },
    grid(3, 3),
    { stacking: true },
  );
  assert.deepEqual(left, []);
  assert.deepEqual(
    placed.map((p) => p.spec.name),
    ["lipped", "plain"],
  );
});
test("small bins side by side can carry a wide one", () => {
  const { left } = run(
    { small: box(1, 1, 3, true), wide: box(2, 1) },
    { small: 2, wide: 1 },
    grid(2, 1),
    { stacking: true },
  );
  assert.deepEqual(left, []);
});
test("bins share a stack to leave room for parts that can't go on top", () => {
  const { left, placed } = run(
    { bin: box(3, 2, 3, true), clip: box(1, 1), tray: box(4, 1) },
    { bin: 3, clip: 6, tray: 1 },
    grid(5, 4),
    { stacking: true },
  );
  assert.deepEqual(left, []);
  assert.equal(Math.max(...placed.map((p) => p.layer)), 3);
});
test("stacks stay below the drawer height, lip included", () => {
  const parts = { bin: box(1, 1, 3, true) };
  const at = (limit) =>
    run(parts, { bin: 9 }, grid(1, 1), { stacking: true, limit }).items.length;
  assert.equal(at(3 * 21 + 3.8), 3);
  assert.equal(at(3 * 21 + 3.7), 2);
  assert.equal(at(Infinity), 9);
});
test("a part exactly as tall as the drawer fits", () => {
  const bin = { bin: box(1, 1, 3) };
  const at = (limit) => run(bin, { bin: 1 }, grid(1, 1), { limit });
  assert.deepEqual(at(21).left, []);
  assert.deepEqual(reasons(at(20.9)), [
    ["bin", 1, "is too tall for the drawer"],
  ]);
});
test("a layout never gets more parts than a file accepts", () => {
  const limit = "goes over the limit of 500 parts in one layout";
  const tiny = box(0.5, 0.5, 3, false, true);
  const flat = run({ tiny }, { tiny: 625 }, grid(12.5, 12.5));
  assert.equal(flat.items.length, 500);
  assert.deepEqual(reasons(flat), [["tiny", 125, limit]]);
  // Stacking wouldn't make room for them either.
  assert.equal(flat.left[0].full, false);
  const stacked = run({ bin: box(1, 1, 2, true) }, { bin: 510 }, grid(12, 12), {
    stacking: true,
  });
  assert.equal(stacked.items.length, 500);
  assert.deepEqual(reasons(stacked), [["bin", 10, limit]]);
});
test("nothing stacks on raised labels", () => {
  const { items } = run(
    { tray: { ...box(2, 2, 3, true), raised: true } },
    { tray: 2 },
    grid(2, 2),
    { stacking: true },
  );
  assert.equal(items.length, 1);
});
test("the headroom leaves out the baseplate below the bins", () => {
  const plate = { style: "lightweight", magnets: null };
  assert.equal(headroom(80, plate), 79.65);
  assert.equal(headroom(80, { ...plate, style: "solid" }), 78);
  assert.equal(headroom(80, plate, true), 76.65);
  assert(headroom(80, { ...plate, magnets: { size: "6x2" } }) < 78);
});
test("half-size boxes share cells and hold each other in place", () => {
  const { left, placed } = run(
    { half: box(1.5, 1, 3, false, true), whole: box(2, 1) },
    { half: 4, whole: 1 },
    grid(4, 2),
  );
  assert.deepEqual(left, []);
  assert(placed.every((p) => !p.slides.length));
});
test("half-size boxes fill the plate next to parts with whole feet", () => {
  const { left } = run(
    { slim: box(0.5, 2, 3, false, true), whole: box(2, 2) },
    { slim: 4, whole: 1 },
    grid(4, 2),
  );
  assert.deepEqual(left, []);
});
test("half squares at the edge take only half-size boxes", () => {
  const parts = { slim: box(0.5, 1, 3, true, true), whole: box(1, 1, 3, true) };
  for (const stacking of [false, true]) {
    const { placed } = run(parts, { slim: 2, whole: 9 }, grid(2.5, 2), {
      stacking,
      limit: 30,
    });
    assert.deepEqual(
      placed.filter((p) => p.x + p.w > 2).map((p) => p.spec.name),
      ["slim", "slim"],
    );
    assert.equal(placed.length, 6);
  }
});
test("half-size boxes stack like the others", () => {
  const { left, placed } = run(
    { half: box(1.5, 1, 3, true, true) },
    { half: 4 },
    grid(3, 1),
    { stacking: true },
  );
  assert.deepEqual(left, []);
  assert.equal(Math.max(...placed.map((p) => p.layer)), 2);
});
test("mixed drawers always give a valid layout that a file accepts", () => {
  let seed = 7;
  const random = (n) => (seed = (seed * 48271) % 2147483647) % n;
  for (let round = 0; round < 30; round++) {
    const parts = {},
      counts = {};
    for (let i = 0; i < 6; i++) {
      const id = "p" + i;
      const halves = round % 3 === 2 && !!random(2);
      const extra = () => (halves ? random(2) / 2 : 0);
      parts[id] = box(
        1 + random(4) + extra(),
        1 + random(3) + extra(),
        2 + random(3),
        !!random(2),
        halves,
      );
      counts[id] = random(5);
    }
    const plate = grid(3 + random(10), 3 + random(10));
    const { items } = run(parts, counts, plate, {
      stacking: !!(round % 2),
      limit: 90,
    });
    for (const { x, y, turn } of items)
      assert(x < 12 && y < 12 && [0, 1].includes(turn));
    if (!round) {
      const plate = {
        id: "plate",
        version: 1,
        type: "Baseplate",
        name: "Plate",
        unit: "mm",
        print: {},
        design: {
          dimensions: [210, 168],
          custom: true,
          alignX: 1,
          alignY: 1,
          style: "solid",
          color: "red",
        },
      };
      const saved = items.map((item) => ({ ...item, part: "plate" }));
      const project = readCollection(
        {
          version: 2,
          name: "Drawer",
          parts: [plate],
          arrangements: [{ name: "Fill", plate: "plate", items: saved }],
        },
        ["red"],
      );
      assert.deepEqual(project.arrangements[0].items, saved);
    }
  }
});
