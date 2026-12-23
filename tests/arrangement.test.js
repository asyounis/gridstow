import { test } from "node:test";
import assert from "node:assert/strict";
import {
  boxSpec,
  cutSpec,
  plateGrid,
  settle,
  carried,
  moveTo,
  rotate,
  findSpot,
  findRoom,
  step,
  turnTo,
  printList,
  layoutSubject,
} from "../src/static/arrangement.js";
import { readCollection } from "../src/static/projectFormat.js";

const grid = { width: 5, depth: 4 };
function box(name, width, depth, units, stackable = true) {
  return { ...boxSpec({ width, depth, bodyMM: units * 7, stackable }), name };
}
const specs = new Map(
  Object.entries({
    small: box("Small", 1, 1, 3),
    wide: box("Wide", 2, 1, 3),
    square: box("Square", 2, 2, 3),
    tall: box("Tall", 1, 1, 6),
    bare: box("Bare", 2, 2, 3, false),
    trio: box("Trio", 3, 1, 3),
    big: box("Big", 3, 3, 3),
  }),
);
const at = (part, x, y, turn = 0) => ({ part, x, y, turn });
const run = (...items) => settle(items, specs, grid);

test("bins on the plate are locked, off the plate are not allowed", () => {
  const [a, b] = run(at("square", 0, 0), at("square", 4, 0));
  assert.deepEqual([a.layer, a.z, a.error, a.slides], [1, 0, undefined, []]);
  assert.match(b.error, /past the edge/);
});
test("same footprint stacks lock and add body heights without the lip", () => {
  const placed = run(
    at("square", 1, 1),
    at("square", 1, 1),
    at("square", 1, 1),
  );
  assert.deepEqual(
    placed.map((p) => [p.layer, p.z, p.error, p.slides.length]),
    [
      [1, 0, undefined, 0],
      [2, 21, undefined, 0],
      [3, 42, undefined, 0],
    ],
  );
});
test("a bin without a lip cannot carry anything", () => {
  const [, top] = run(at("bare", 0, 0), at("square", 0, 0));
  assert.match(top.error, /“Bare” has no stacking lip/);
});
test("every cell needs support", () => {
  const [, top] = run(at("small", 0, 0), at("wide", 0, 0));
  assert.match(top.error, /hangs over/);
});
test("supports must end at the same height", () => {
  const [, , top] = run(at("small", 0, 0), at("tall", 1, 0), at("wide", 0, 0));
  assert.match(top.error, /different heights \(21 mm and 42 mm\)/);
  const level = run(at("small", 0, 0), at("small", 1, 0), at("wide", 0, 0));
  assert.equal(level[2].error, undefined);
  assert.deepEqual(level[2].slides, []);
});
test("two short bins and one tall bin can carry the same bridge", () => {
  const placed = run(
    at("small", 0, 0),
    at("small", 0, 0),
    at("tall", 1, 0),
    at("wide", 0, 0),
  );
  assert.equal(placed[3].error, undefined);
  assert.deepEqual([placed[3].layer, placed[3].z], [3, 42]);
});
test("a bin seated on only two adjacent sides tips into an open box", () => {
  assert.match(run(at("square", 0, 0), at("small", 0, 0))[1].error, /tip/);
  assert.match(run(at("big", 0, 0), at("small", 1, 1))[1].error, /tip/);
  assert.match(run(at("big", 0, 0), at("square", 0, 0))[1].error, /tip/);
});
test("half of a lip leaves one side loose until a neighbor fills it", () => {
  const one = run(at("square", 0, 0), at("wide", 0, 0));
  assert.equal(one[1].error, undefined);
  assert.deepEqual(one[1].slides, ["front"]);
  const two = run(at("square", 0, 0), at("wide", 0, 0), at("wide", 0, 1));
  assert.deepEqual([two[1].slides, two[2].slides], [[], []]);
  // One that only meets it at a corner doesn't hold it.
  const across = run(
    at("square", 0, 0),
    at("square", 2, 0),
    at("wide", 0, 0),
    at("wide", 2, 1),
  );
  assert.deepEqual([across[2].slides, across[3].slides], [["front"], ["back"]]);
  const down = run(
    at("square", 0, 0),
    at("square", 0, 2),
    at("wide", 0, 0, 1),
    at("wide", 1, 2, 1),
  );
  assert.deepEqual([down[2].slides, down[3].slides], [["right"], ["left"]]);
});
test("two loose bins next to each other don't hold each other", () => {
  const middle = run(at("big", 0, 0), at("trio", 0, 1), at("trio", 0, 0));
  assert.deepEqual(middle[1].slides, ["front"]);
});
test("solid blocks support small bins, raised lettering does not", () => {
  const layout = { cols: 2, rows: 2, height: 21, error: "" };
  const design = { lip: true, insert: false, labels: [] };
  const local = new Map(specs);
  const block = (d) => ({
    ...cutSpec({ ...design, ...d }, layout),
    name: "Block",
  });
  local.set("block", block({}));
  let top = settle([at("block", 0, 0), at("small", 0, 0)], local, grid)[1];
  assert.equal(top.error, undefined);
  assert.deepEqual(top.slides, ["right", "front"]);
  local.set("block", block({ labels: [{ style: "extruded" }] }));
  top = settle([at("block", 0, 0), at("square", 0, 0)], local, grid)[1];
  assert.match(top.error, /Extruded labels/);
  local.set("block", block({ insert: true }));
  [top] = settle([at("block", 0, 0)], local, grid);
  assert.match(top.error, /inside a box/);
  assert.match(cutSpec(design).error, /no objects/);
});
test("moving a bin carries its stack and leaves the original untouched", () => {
  const items = [
    at("square", 0, 0),
    at("square", 0, 0),
    at("small", 4, 0),
    at("small", 4, 0),
  ];
  const before = structuredClone(items);
  const next = moveTo(items, items[0], 9, 9, specs, grid);
  assert.deepEqual(next.moved, [at("square", 3, 2), at("square", 3, 2)]);
  const placed = settle(next.items, specs, grid);
  assert.ok(placed.every((p) => !p.error));
  assert.deepEqual(items, before);
  assert.equal(carried(settle(items, specs, grid), items[2]).length, 2);
});
test("dropping a stack onto a lipped bin puts it on the next layer", () => {
  const items = [at("square", 0, 0), at("square", 2, 0)];
  const { items: next, moved } = moveTo(items, items[0], 2, 0, specs, grid);
  const top = settle(next, specs, grid).at(-1);
  assert.equal(top.item, moved[0]);
  assert.deepEqual([top.layer, top.error], [2, undefined]);
});
test("removing a bin lets the one above settle", () => {
  const items = [at("square", 0, 0), at("square", 0, 0), at("square", 0, 0)];
  const placed = run(items[0], items[2]);
  assert.deepEqual(
    placed.map((p) => p.layer),
    [1, 2],
  );
});
test("rotation turns a whole stack and returns after four turns", () => {
  let items = [at("wide", 1, 1), at("small", 1, 1), at("small", 2, 1)];
  const specs2 = new Map(specs);
  specs2.set("wide", { ...specs.get("wide"), hollow: false });
  const start = structuredClone(items);
  let turned = rotate(items, items[0], specs2, grid);
  assert.deepEqual(turned.moved, [
    at("wide", 1, 1, 1),
    at("small", 1, 1, 1),
    at("small", 1, 2, 1),
  ]);
  assert.ok(settle(turned.items, specs2, grid).every((p) => !p.error));
  for (let i = 0; i < 3; i++)
    turned = rotate(turned.items, turned.moved[0], specs2, grid);
  assert.deepEqual(turned.items, start);
});
test("automatic placement stays on the requested layer", () => {
  const { item } = findSpot([at("bare", 0, 0)], "square", 1, specs, grid);
  assert.deepEqual([item.x, item.y], [2, 0]);
  assert.match(
    findSpot([at("bare", 0, 0)], "square", 2, specs, grid).reason,
    /lip/,
  );
  const above = findSpot([at("square", 3, 2)], "square", 2, specs, grid);
  assert.deepEqual([above.item.x, above.item.y], [3, 2]);
  const narrow = findSpot([], "trio", 1, specs, { width: 1, depth: 4 });
  assert.equal(narrow.item.turn, 1);
  assert.equal(
    findSpot([], "big", 1, specs, { width: 2, depth: 2 }).item,
    undefined,
  );
});
test("the print list counts every copy and the baseplate once", () => {
  const parts = ["small", "unused", "p", "wide"].map((id) => ({ id }));
  const items = [at("wide", 0, 0), at("small", 3, 0), at("wide", 0, 0)];
  assert.deepEqual(
    printList({ plate: "p", items }, parts).map((r) => [r.part.id, r.count]),
    [
      ["small", 1],
      ["p", 1],
      ["wide", 2],
    ],
  );
  assert.deepEqual(printList({ plate: null, items: [] }, parts), []);
});
test("padding does not change the number of cells", () => {
  const design = { custom: true, dimensions: [230, 100], alignX: 0, alignY: 1 };
  const { width, depth, left, right } = plateGrid({ design });
  assert.deepEqual([width, depth, left, right], [5, 2, 0, 20]);
});

const colors = ["#111111"];
const plate = {
  version: 1,
  type: "Baseplate",
  name: "Plate",
  unit: "mm",
  print: {},
  design: {
    dimensions: [210, 168],
    custom: false,
    alignX: 1,
    alignY: 1,
    style: "solid",
    color: "#111111",
  },
};
test("older projects open with part ids and no arrangements", () => {
  const project = readCollection(
    { version: 2, name: "Old", parts: [plate, plate] },
    colors,
  );
  assert.deepEqual(project.arrangements, []);
  assert.ok(project.parts[0].id);
  assert.notEqual(project.parts[0].id, project.parts[1].id);
  assert.deepEqual(readCollection(plate, colors).arrangements, []);
});
test("arrangements survive a round trip and bad ones are rejected", () => {
  const saved = {
    version: 2,
    name: "Drawer",
    parts: [
      { ...plate, id: "p" },
      { ...plate, id: "q" },
    ],
    arrangements: [
      { name: "Top", plate: "p", items: [at("q", 1, 2, 3)] },
      { name: "Empty", plate: null, items: [] },
    ],
  };
  const open = (data) =>
    readCollection(JSON.parse(JSON.stringify(data)), colors);
  assert.deepEqual(open(saved).arrangements, saved.arrangements);
  assert.deepEqual(open(open(saved)), open(saved));
  for (const change of [
    (a) => (a.plate = "missing"),
    (a) => (a.items[0].part = "missing"),
    (a) => (a.items[0].x = 1.25),
    (a) => (a.items[0].y = 12.5),
    (a) => (a.items[0].turn = 4),
    (a) => (a.name = " "),
  ]) {
    const bad = structuredClone(saved);
    change(bad.arrangements[0]);
    assert.throws(() => open(bad), /Invalid or unsupported/);
  }
  const duplicate = structuredClone(saved);
  duplicate.parts[1].id = "p";
  assert.throws(() => open(duplicate), /Invalid or unsupported/);
});
test("a layout's picture is redrawn only when it would look different", () => {
  const parts = ["plate", "bin", "other"].map((id) => ({ id }));
  const layout = {
    name: "Top",
    plate: "plate",
    items: [{ part: "bin", x: 0, y: 0, turn: 0 }],
  };
  const first = layoutSubject(layout, parts);
  layout.name = "Renamed";
  parts[2] = { id: "other" };
  assert.equal(layoutSubject(layout, parts), first);
  parts[1] = { id: "bin" };
  const edited = layoutSubject(layout, parts);
  assert.notEqual(edited, first);
  layout.items = [...layout.items];
  const moved = layoutSubject(layout, parts);
  assert.notEqual(moved, edited);
  layout.plate = null;
  assert.notEqual(layoutSubject(layout, parts), moved);
  assert.notEqual(layoutSubject(structuredClone(layout), parts), moved);
});
test("only an unbroken row of bins up to the lip stops sliding", () => {
  const local = new Map(specs).set("long", box("Long", 5, 1, 3));
  const slides = (...row) =>
    settle(
      [
        at("long", 0, 0),
        at("wide", 0, 0),
        ...row.map((x) => at("small", x, 0)),
      ],
      local,
      grid,
    )[1].slides;
  assert.deepEqual(slides(2, 3, 4), []);
  assert.deepEqual(slides(4), ["right"]);
  assert.deepEqual(slides(3, 4), ["right"]);
});
test("automatic placement falls back to a spot that can slide", () => {
  const { item } = findSpot([at("square", 0, 0)], "wide", 2, specs, grid);
  assert.deepEqual([item.x, item.y], [0, 0]);
  assert.deepEqual(run(at("square", 0, 0), item)[1].slides, ["front"]);
});
test("a design with an error cannot be placed", () => {
  const design = { lip: false, insert: false, labels: [] };
  const layout = { cols: 1, rows: 1, height: 21, error: "Too close" };
  const local = new Map([["tray", { ...cutSpec(design, layout), name: "T" }]]);
  const [tray] = settle([at("tray", 0, 0)], local, grid);
  assert.match(tray.error, /problem to fix in its design/);
});

test("a click stacks on the top layer once the current one is full", () => {
  const tray = { width: 2, depth: 2 };
  const items = [at("square", 0, 0)];
  const layer = (list, part, from) => {
    const { item } = findRoom(list, part, from, specs, tray);
    return item && settle([...list, item], specs, tray).at(-1).layer;
  };
  assert.equal(layer([], "square", 1), 1);
  assert.equal(layer(items, "square", 1), 2);
  assert.equal(layer([...items, at("square", 0, 0)], "square", 2), 3);
  assert.equal(findRoom(items, "square", 1, specs, grid).item.x, 2);
  const bare = findRoom([at("bare", 0, 0)], "square", 1, specs, tray);
  assert.equal(bare.item, undefined);
  assert.match(bare.reason, /no stacking lip/);
});
test("arrow keys carry a bin onto its neighbor and past unusable spots", () => {
  const items = [at("square", 0, 0), at("square", 2, 0)];
  // One column over would hang off the side, so it lands squarely on top.
  const { move } = step(items, items[1], -1, 0, specs, grid);
  assert.equal(move.moved[0].x, 0);
  assert.equal(settle(move.items, specs, grid).at(-1).layer, 2);
  assert.deepEqual(step(items, items[0], -1, 0, specs, grid), {
    reason: undefined,
  });
  const blocked = [at("bare", 0, 0), at("square", 2, 0)];
  assert.match(step(blocked, blocked[1], -1, 0, specs, grid).reason, /lip/);
});

test("a dragged stack can turn on the way to its new spot", () => {
  const items = [at("trio", 0, 0), at("square", 0, 1), at("trio", 0, 0)];
  const { items: next, moved } = turnTo(items, items[0], 1, 4, 1, specs, grid);
  assert.deepEqual(moved, [at("trio", 4, 1, 1), at("trio", 4, 1, 1)]);
  const placed = settle(next, specs, grid);
  assert(placed.every((p) => !p.error));
  assert.deepEqual(
    placed.map((p) => p.layer),
    [1, 1, 2],
  );
  assert.deepEqual(
    turnTo(items, items[1], 0, 3, 2, specs, grid),
    moveTo(items, items[1], 3, 2, specs, grid),
  );
});
