import { test } from "node:test";
import assert from "node:assert/strict";
import init from "manifold-3d";
import { pla } from "../src/static/colors.js";
import { parts } from "../src/static/engine/engine.js";
import { cutPlan, layout } from "../src/static/engine/layout.js";
import { boxPlan, platePlan, riserPlan } from "../src/static/engine/plan.js";
import {
  categories,
  filters,
  freeName,
  items,
  search,
  itemsFor,
  summary,
  valuesOf,
  versionsOf,
  versionWith,
} from "../src/static/library/catalog.js";
import { plateLayout } from "../src/static/baseplate.js";
import { drawers } from "../src/static/library/furniture.js";
import { board, box, grid } from "../src/static/library/holders.js";
import { readProject } from "../src/static/projectFormat.js";

const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const bed = { bedX: 504, bedY: 504, margin: 0, rotate: false };
const plateBed = {
  ...bed,
  bedX: 600,
  bedY: 600,
  maxX: 12,
  maxY: 12,
  clearance: 0.2,
  strategy: "balanced",
  tabs: false,
};
// Set LIBRARY=batteries to check one category.
const only = process.env.LIBRARY;

const chosenItems = items.filter((i) => !only || i.category.id === only);
// Boxes of a group only differ in size and text. So the first one stands for
// their versions, with one option changed at a time.
const oneChange = (item) =>
  versionsOf(item).filter(
    ({ choice }) =>
      Object.keys(choice).filter(
        (id) => String(choice[id]) !== String(item.choice[id]),
      ).length <= 1,
  );
const checked = chosenItems.flatMap((item) =>
  item.type !== "Box"
    ? versionsOf(item)
    : item.name === item.group.items[0].name
      ? oneChange(item)
      : [item],
);
for (const item of checked)
  test(`library: ${item.category.name} / ${item.name} ${Object.values(item.choice).join(" ")}`, () => {
    const { type, design, cells, units, stackable } = item;
    if (type === "Riser") assert(stackable && design.ownHeight);
    else if (type !== "Baseplate")
      assert.equal(type === "Box" ? design.stackable : design.lip, stackable);
    assert(item.name.length <= 70 && item.detail, "name and detail");
    // It has to survive being saved and reopened unchanged.
    const saved = readProject(
      JSON.parse(
        JSON.stringify({
          version: 1,
          name: item.name,
          type,
          unit: type === "Baseplate" ? "mm" : "U",
          print: {},
          design,
        }),
      ),
      Object.values(pla),
    );
    assert.deepEqual(saved.design, JSON.parse(JSON.stringify(design)));
    if (type === "Cutout") {
      const result = layout(design);
      assert.equal(result.error, "");
      assert.deepEqual([result.cols, result.rows], cells);
      assert.equal(result.height, 7 * units);
      // Opening the part must not shift anything.
      result.positions.forEach(({ x, y }, i) => {
        assert(Math.abs(x - design.items[i].x) < 0.01);
        assert(Math.abs(y - design.items[i].y) < 0.01);
      });
      const holes = design.items.reduce(
        (n, { grid }) => n + (grid ? grid.columns * grid.rows : 1),
        0,
      );
      assert(holes >= 1);
    } else if (type === "Baseplate") {
      const { width, depth } = plateLayout(design);
      assert.deepEqual([width, depth], cells);
    } else {
      assert.deepEqual([design.width, design.depth], cells);
      assert.equal(design.bodyMM, 7 * units);
    }
    const { pieces } =
      type === "Cutout"
        ? cutPlan({ ...bed, cutout: design })
        : type === "Baseplate"
          ? platePlan({ ...plateBed, plate: plateLayout(design) })
          : type === "Riser"
            ? riserPlan({ ...bed, riser: design })
            : boxPlan({ ...bed, box: design });
    for (const { v, f } of parts(pieces[0].spec)) {
      const body = new Manifold(
        new Mesh({ numProp: 3, vertProperties: v, triVerts: f }),
      );
      assert.equal(body.status(), "NoError");
      assert(body.volume() > 0);
      body.delete();
    }
  });

test("library: ids, names and files stay unique", () => {
  const names = items.map((item) => item.name.toLowerCase());
  assert.equal(new Set(names).size, names.length);
  const groups = categories.flatMap(({ id, groups }) =>
    groups.map((group) => id + "/" + group.id),
  );
  assert.equal(new Set(groups).size, groups.length);
});
test("library search finds words in any order and ignores inch marks", () => {
  const names = (query) =>
    [...search(items, query).keys()].map((item) => item.name);
  assert.equal(search(items, "").size, items.length);
  assert.deepEqual(names("m3x12 socket"), ["M3x12 socket head screws"]);
  assert.deepEqual(names("SOCKET  M3×12"), ["M3x12 socket head screws"]);
  const quarter = names('1/4" bit');
  assert(quarter.length);
  assert.deepEqual(names("1/4 inch bit"), quarter);
  assert.deepEqual(names("bit 1/4-in"), quarter);
  // Category names count too, and AA does not have to be typed in full.
  assert(names("batteries lithium").includes("18650 battery holder"));
  assert(names("P1S").every((name) => /^(X1\/P1|Bambu|PTFE)/.test(name)));
  assert.deepEqual(names("teapot"), []);
});
test("library cards say how much a part holds and takes up", () => {
  const part = { cells: [1, 1], units: 4, detail: "M3 × 12 mm" };
  assert.equal(summary(part), "1 × 1 cell · 4 U · M3 × 12 mm");
  assert.equal(
    summary({ ...part, holds: 8, cells: [2, 1] }),
    "Holds 8 · 2 × 1 cells · 4 U · M3 × 12 mm",
  );
});
const inches = (text) =>
  25.4 *
  text
    .split("-")
    .map((part) => part.split("/").map(Number))
    .reduce((sum, [top, bottom = 1]) => sum + top / bottom, 0);
test("small part bins come in 1 × 1, 1 × 2 and 2 × 1", () => {
  for (const item of items.filter(
    (i) => i.category.id === "screws" && i.group.id !== "mixed",
  )) {
    // Only screws too long to lie in a smaller size skip it.
    const sizes = [...new Set(versionsOf(item).map((p) => String(p.cells)))];
    const [, metric, inch] =
      item.detail.match(/× ([\d.]+) mm|× ([\d/-]+) in/) ?? [];
    const length = +(metric ?? (inch ? inches(inch) : 0));
    assert(length > 30 || sizes.join(" ") === "1,1 1,2 2,1", item.name);
    assert(length < 39 || !sizes.includes("1,1"), item.name);
    assert(length <= 60 || sizes.join() === "2,1", item.name);
    assert(length < 81 && item.design.scoop, item.name);
    assert(versionsOf(item).includes(item), item.name);
    for (const { cells, design, choice } of versionsOf(item)) {
      assert.deepEqual([design.width, design.depth], cells);
      const { spec } = boxPlan({ ...bed, box: design }).pieces[0];
      assert.equal(!!spec.label, choice.labeled);
      assert.equal(!!spec.picture, choice.labeled);
    }
  }
});
test("library filters widen within one filter and narrow across filters", () => {
  const pick = (query, picked) =>
    search(
      items,
      query,
      Object.fromEntries(
        Object.entries(picked).map(([id, values]) => [id, new Set(values)]),
      ),
    );
  assert.equal(pick("", { width: [] }).size, items.length);
  const [one, two, both] = [[1], [2], [1, 2]].map((width) =>
    pick("aa battery", { width }),
  );
  assert(one.size && two.size && both.size > two.size);
  assert(both.size <= one.size + two.size);
  // Only the sizes of a bin that pass are offered.
  const sizes = (picked) =>
    [
      ...pick("m3x12 socket", {
        stacking: ["Stackable"],
        label: ["Labeled"],
        height: [4],
        ...picked,
      }).values(),
    ]
      .flat()
      .map((part) => String(part.cells));
  assert.deepEqual(sizes({}), ["1,1", "1,2", "2,1"]);
  assert.deepEqual(sizes({ width: [2] }), ["2,1"]);
  assert.deepEqual(sizes({ width: [1] }), ["1,1", "1,2"]);
  assert.deepEqual(sizes({ width: [1], depth: [2] }), ["1,2"]);
  assert.deepEqual(sizes({ width: [2], depth: [2] }), []);
  assert.deepEqual(sizes({ height: [4] }).length, 3);
  assert.deepEqual(sizes({ height: [5] }), []);
  // Every listed value finds something.
  for (const filter of filters)
    for (const value of valuesOf(filter, items))
      assert(pick("", { [filter.id]: [value] }).size);
});
test("boxes come with and without a stacking lip, memory cards only without", () => {
  const stacking = (item) =>
    versionsOf(item)
      .map((part) => part.stackable)
      .sort();
  const of = (id) => items.filter((item) => item.category.id === id);
  const kinds = (item) => [...new Set(stacking(item))];
  // A stackable lid needs the stacking lip, and hinges need a plain rim.
  const lids = { stack: [true], hinged: [false], latch: [false] };
  for (const item of items.filter((i) => i.type === "Box"))
    assert.deepEqual(
      kinds(item),
      item.design.tilt
        ? [false]
        : (lids[item.design.lid?.type] ?? [false, true]),
      item.name,
    );
  for (const item of of("cards")) assert.deepEqual(kinds(item), [false]);
  const cards = (value) =>
    search(items, "sd card", { stacking: new Set([value]) }).size;
  assert.equal(cards("Stackable"), 0);
  assert(cards("Not stackable") > 0);
});
test("labels can be left out, and a filter finds either kind", () => {
  const label = (value) => search(items, "", { label: new Set([value]) });
  const [labeled, blank, plain] = ["Labeled", "Blank label", "Not labeled"].map(
    label,
  );
  assert([...blank.keys()].every((item) => item.group.id === "blank-label"));
  assert.equal(blank.size, 36);
  for (const item of items) {
    assert.equal(!!item.options.labeled, labeled.has(item), item.name);
    if (labeled.has(item)) assert(plain.has(item), item.name);
  }
  // Without its label, a holder never holds less.
  for (const item of labeled.keys())
    if (item.holds) {
      const most = (found) => Math.max(...found.get(item).map((p) => p.holds));
      assert(most(plain) >= most(labeled), item.name);
    }
});
test("long bins come with or without a finger cutout", () => {
  const forks = items.find((item) => item.name === "Fork bin");
  const { stackable, cells } = forks;
  assert.deepEqual(forks.design.notchSides, ["front"]);
  const plain = versionWith(forks, forks, "cutouts", false);
  assert.deepEqual(plain.design.notchSides, []);
  assert.deepEqual(
    [plain.stackable, plain.design.label, plain.cells],
    [stackable, "Forks", cells],
  );
});
test("magnet stacks keep their distance, also from the next tray", () => {
  const holders = items.filter((item) => item.name.endsWith("magnet holder"));
  assert.equal(holders.length, 13);
  for (const { name, design, cells, choice } of holders.flatMap(versionsOf)) {
    const [{ grid, x, y, points, gap }] = design.items;
    assert(grid.wall >= 6, name);
    const across = Math.max(...points.map(([px]) => px)) * 2 + 2 * gap;
    const half = (n) => (n * across + (n - 1) * grid.wall) / 2;
    const rim = Math.min(
      x - half(grid.columns),
      42 * cells[0] - 0.5 - x - half(grid.columns),
      y - half(grid.rows),
      42 * cells[1] - 0.5 - y - half(grid.rows),
    );
    assert(rim >= 2.99, `${name} ${JSON.stringify(choice)} ${rim}`);
  }
});
test("wrench organizers name every compartment", () => {
  const list = items.filter((item) => item.name.includes("wrench organizer"));
  assert.equal(list.length, 4);
  for (const { design } of list)
    assert.equal(design.label.split("|").length, design.columns);
});
test("everyday things turn up in a search", () => {
  const finds = {
    "6x2 magnet": "6x2 magnet holder",
    608: "608 bearings",
    "o ring 010": "AS568-010 O-rings",
    fork: "Fork bin",
    "k-cup": "K-Cup pod holder",
    "post-it": "Sticky note box, 76 × 76",
    "band-aid": "Bandage bin",
    toothbrush: "Toothbrush bin",
    "raspberry pi pico": "Raspberry Pi Pico bin",
    bobbin: "L style bobbin holder, small",
    allen: "Metric hex key holder",
    "wrench 13 mm": "Metric wrench organizer, 6–13 mm",
    caliper: "Caliper bin",
    "er20 collet": "ER20 collet holder",
    "stanley blade": "Utility blade tray",
    "flush cutter": "Flush cutter bin",
    "snap lid": "Box with snap-on lid",
    riser: "Riser, 3 U",
    "m3 standoff": "M3x10 standoffs",
    "m2.5 spacer male": "M2.5x10+6 standoffs",
    "m3x15 standoff": "M3x15+6 standoffs",
    "impact socket": "Metric impact socket holder, 3/8 inch drive",
    unclogging: "Bambu unclogging tool bin",
  };
  for (const [query, name] of Object.entries(finds))
    assert(
      [...search(items, query).keys()].some((item) => item.name === name),
      query,
    );
});
test("every battery holder names its battery", () => {
  const holders = items.filter((item) => item.category.id === "batteries");
  for (const { name, design } of holders)
    for (const { text } of design.labels) assert(name.includes(text), name);
  assert(holders.every(({ design }) => design.labels.length));
  // A pack holds what its name says, with or without the label.
  for (const item of holders) {
    const pack = item.name.match(/(\d+)-pack/);
    if (pack)
      for (const { holds } of versionsOf(item)) assert.equal(holds, +pack[1]);
  }
});
test("a stackable battery tray keeps the batteries below the rim", () => {
  const trays = items.filter((item) => item.group.id === "lying-down");
  assert(trays.length >= 8);
  for (const item of trays)
    for (const part of versionsOf(item)) {
      const thick = +item.detail.split(" ")[0];
      const [{ depth }] = part.design.items;
      if (part.stackable) assert(depth > thick, item.name);
      else assert(depth >= thick / 2 && depth < thick * 0.7, item.name);
    }
});
test("general boxes cover every size from 1 × 1 to 6 × 6", () => {
  const [plain, blank] = items
    .find((item) => item.category.id === "boxes")
    .category.groups.map((group) => items.filter((i) => i.group === group));
  for (const list of [plain, blank])
    assert.equal(new Set(list.map((item) => String(item.cells))).size, 36);
  assert(plain.every(({ design }) => design.label === null));
  assert(blank.every(({ design }) => design.label === ""));
});
test("divided boxes have as many compartments as they say", () => {
  const divided = items.filter((item) => item.group.id === "divided");
  assert.equal(divided.length, 4);
  for (const { name, design } of divided.flatMap(versionsOf))
    assert.equal(design.columns * design.rows, +name.match(/\d/)[0]);
});
test("the library is built once for each grid size", () => {
  assert.equal(itemsFor(42), items);
  assert.equal(itemsFor(50), itemsFor(50));
  const [box] = itemsFor(63.5).filter((item) => item.name === "Box 6 × 6");
  assert.deepEqual(box.cells, [4, 4]);
  assert(versionsOf(box).every((part) => String(part.cells) === "4,4"));
});
test("a tray that can be stacked gets deeper pockets and a wider edge", () => {
  const { options, build } = grid({
    name: "Pin",
    shape: "circle",
    width: 9.5,
    units: 3,
    cells: [1, 1],
    stackDepth: 20,
  });
  assert.deepEqual(options, { stackable: [false, true] });
  const { design, units } = build({ stackable: true });
  assert.equal(design.lip, true);
  assert.equal(design.items[0].depth, 20);
  assert.equal(units, 4);
  assert(design.items[0].grid.wall >= 3.8);
});
test("a part added twice gets a new name", () => {
  const parts = [{ name: "D battery holder" }, { name: "Box 1" }];
  assert.equal(freeName("C battery holder", parts), "C battery holder");
  assert.equal(freeName("D battery holder", parts), "D battery holder 2");
  parts.push({ name: "D battery holder 2" });
  assert.equal(freeName("D battery holder", parts), "D battery holder 3");
});
test("hole grids fill their cells and keep the wall asked for", () => {
  const cell = { name: "Pin", shape: "circle", units: 3, cells: [1, 1] };
  const { holds, design } = grid({
    ...cell,
    width: 9.5,
    gap: 0.25,
    wall: 2,
  }).build();
  // 3 holes of 10 mm with 2.875 mm around them, across 41.5 mm.
  assert.equal(holds, 9);
  assert.equal(design.items[0].grid.wall, 2.87);
  assert.throws(() => grid({ ...cell, width: 50 }).build(), /needs more cells/);
});
test("boards add rows as needed and reject pockets that are too wide", () => {
  const pocket = (width) => ({
    name: "Pin",
    shape: "circle",
    width,
    label: "A",
  });
  const pins = (n) =>
    board({ pockets: Array(n).fill(pocket(18)), columns: 1, units: 3 }).build();
  assert.deepEqual(pins(1).cells, [1, 1]);
  assert.deepEqual(pins(4).cells, [1, 3]);
  assert.throws(
    () => board({ pockets: [pocket(40)], columns: 1, units: 3 }).build(),
    /needs more columns/,
  );
});
test("a box picture needs lettering to be on and has to exist", () => {
  const { design } = box({ cells: [1, 1], units: 4, label: "M3" }).build();
  const plan = (change) =>
    boxPlan({ ...bed, box: { ...design, ...change } }).pieces[0].spec.picture;
  assert.equal(plan({ picture: "nut" }), "nut");
  assert.equal(plan({ picture: "nut", labelMode: "blank" }), null);
  assert.equal(plan({ picture: "nut", label: null }), null);
  assert.equal(plan({}), null);
  assert.throws(() => plan({ picture: "toString" }), /Choose a picture/);
});

// Bounds of every hole in a tray, measured without the layout engine.
function holes({ design }) {
  return design.items.flatMap(({ points, x, y, gap, grid, ...item }) => {
    const reach = [0, 1].map(
      (axis) => Math.max(...points.map((p) => p[axis])) + gap,
    );
    const { columns = 1, rows = 1, wall = 0 } = grid ?? {};
    const recess = item.finger === "manual" ? item.diameter / 2 : 0;
    return Array.from({ length: columns * rows }, (_, i) => {
      const cx =
          x + ((i % columns) - (columns - 1) / 2) * (2 * reach[0] + wall),
        cy =
          y +
          (Math.floor(i / columns) - (rows - 1) / 2) * (2 * reach[1] + wall);
      return [
        cx - reach[0],
        cy - reach[1],
        Math.max(cx + reach[0], recess && cx + item.fx + recess),
        Math.max(cy + reach[1], recess && cy + item.fy + recess),
      ];
    });
  });
}
for (const pitch of [30, 36, 50, 60])
  test(`library parts adapt to a ${pitch} mm grid`, () => {
    for (const item of items.flatMap(versionsOf)) {
      const part = item.build({ ...item.choice, pitch });
      const [w, h] = part.cells.map((n) => n * pitch - 0.5);
      // Drawer baseplates and angled holders have their own tests.
      if (part.type === "Baseplate") continue;
      assert(Math.max(...part.cells) <= 12, item.name);
      if (part.design.tilt) continue;
      if (part.type === "Box" || part.type === "Riser") {
        // The contents and the label still need their room.
        item.cells.forEach((n, i) =>
          assert(part.cells[i] * pitch >= n * 42 - 0.1 * pitch, item.name),
        );
        continue;
      }
      if (!item.design.items[0].shape) {
        // The outline of a rack changes with the number of things in it.
        const bounds = layout(part.design);
        assert.equal(bounds.error, "", item.name);
        assert.equal(part.design.items[0].depth, item.design.items[0].depth);
        continue;
      }
      // The real sizes never change.
      const sizes = ({ design }) =>
        new Set(design.items.map((i) => JSON.stringify([i.points, i.depth])));
      assert.deepEqual(sizes(part), sizes(item), item.name);
      assert(part.holds >= item.holds * 0.5, item.name);
      const all = holes(part);
      assert.equal(all.length, part.holds, item.name);
      all.forEach(([a, b, c, d], i) => {
        assert(
          Math.min(a, b, w - c, h - d) > (part.stackable ? 3.79 : 1.99),
          item.name + " edge",
        );
        for (const [e, f, g, k] of all.slice(0, i))
          assert(
            Math.max(a - g, e - c, b - k, f - d) > 1.9,
            item.name + " spacing",
          );
      });
    }
  });

test("drawer baseplates fit inside their drawers on every grid", () => {
  const plates = (drawer, pitch) =>
    itemsFor(pitch)
      .filter((item) => item.name.startsWith(drawer.name))
      .map((item) => plateLayout(item.design));
  for (const drawer of drawers) {
    for (const pitch of [30, 36, 42, 50, 60]) {
      const list = plates(drawer, pitch);
      const width = list.reduce((sum, plate) => sum + plate.widthMM, 0);
      assert(width < drawer.inside[0], drawer.name);
      for (const plate of list) {
        assert(plate.depthMM < drawer.inside[1], drawer.name);
        assert(plate.width <= 12.5 && plate.depth <= 12.5, drawer.name);
      }
      if (list.length < 2) {
        // Half cells leave less than half a cell, up to the size limit.
        const [{ width, depth, widthMM, depthMM }] = list;
        assert(widthMM - width * pitch < pitch / 2, drawer.name);
        assert(depthMM - depth * pitch < pitch / 2, drawer.name);
        continue;
      }
      // No gap where the halves meet, and as many cells as one plate has.
      const [left, right] = list;
      assert.equal(list.length, 2);
      assert(Math.abs(left.right) < 0.01 && Math.abs(right.left) < 0.01);
      const cells = Math.floor(
        (drawer.inside[0] - (drawer.rounded ? 6 : 1)) / pitch,
      );
      assert.equal(left.width + right.width, cells);
    }
  }
  // Sizes in whole centimeters may be 5 mm too large.
  const helmer = drawers.find(({ name }) => name.includes("HELMER"));
  const [plate] = plates(helmer, 42);
  assert.deepEqual([plate.widthMM, plate.depthMM], [214, 364]);
  const half = items.filter((item) => item.design.halfCells);
  assert.deepEqual(
    half.map((item) => [item.name, ...item.cells]),
    [
      ["IKEA MAXIMERA 40 × 60 cm drawer", 6.5, 11.5],
      ["IKEA MAXIMERA 60 × 60 cm drawer", 11, 11.5],
      ["IKEA HELMER 28 × 65 cm drawer", 5, 8.5],
      ["Milwaukee Packout 3-drawer tool box", 9.5, 7.5],
    ],
  );
});
test("cards of baseplates leave out the height", () => {
  assert.equal(
    summary({ cells: [7, 12], detail: "IKEA" }),
    "7 × 12 cells · IKEA",
  );
});

test("a numbered name still fits in a save file", () => {
  const long = "x".repeat(80);
  assert.equal(freeName(long, [{ name: long }]), "x".repeat(78) + " 2");
  const taken = [long, ...Array.from({ length: 9 }, (_, i) => i + 2)].map(
    (n) => ({
      name: n === long ? long : "x".repeat(80 - ` ${n}`.length) + " " + n,
    }),
  );
  assert.equal(freeName(long, taken), "x".repeat(77) + " 11");
});
