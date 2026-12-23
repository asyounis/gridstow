import test from "node:test";
import assert from "node:assert/strict";
import {
  applySettings,
  differs,
  follow,
  fresh,
  keptHeight,
  overrides,
} from "../src/static/projectSettings.js";
import { readCollection, readProject } from "../src/static/projectFormat.js";
import { defaultCutout, pocket } from "../src/static/defaults.js";
import { pla } from "../src/static/colors.js";
import { rectangle } from "../src/static/shapes.js";
import { items } from "../src/static/library/catalog.js";
import { layout } from "../src/static/engine/layout.js";

const magnets = { size: "6x2" };
const off = { magnets: null, height: null };
const on = { magnets, height: 63 };
const box = { bodyMM: 42, magnets: null, bandMM: 0, stackable: false };

test("a new part takes the project's magnets and height", () => {
  assert.equal(fresh("Box", box, on).bodyMM, 63);
  assert.deepEqual(fresh("Box", box, on).magnets, magnets);
  assert.deepEqual(fresh("Baseplate", {}, on).magnets, magnets);
  assert.equal(fresh("Cutout", { magnets: null }, on).baseMM, 63);
  assert.equal(fresh("Box", box, off).bodyMM, 42);
  // Also one saved to the library with a height of its own, unlike risers.
  const own = { ...box, bodyMM: 21, ownHeight: true };
  assert.equal(fresh("Box", own, on).bodyMM, 63);
  assert.equal(fresh("Riser", own, on).bodyMM, 21);
});
test("following parts change with the project and go back again", () => {
  const start = [
    { type: "Box", design: fresh("Box", box, off) },
    { type: "Baseplate", design: fresh("Baseplate", {}, off) },
    { type: "Cutout", design: fresh("Cutout", { magnets: null }, off) },
  ];
  const changed = applySettings(start, on);
  assert.deepEqual(
    changed.map((p) => p.design.magnets),
    [magnets, magnets, magnets],
  );
  assert.equal(changed[0].design.bodyMM, 63);
  assert.equal(changed[2].design.baseMM, 63);
  assert.deepEqual(applySettings(changed, off), start);
  // The originals stay as they were, because pictures are cached by part.
  assert.equal(start[0].design.bodyMM, 42);
});
test("parts keep their own values unless they are replaced too", () => {
  const own = { size: "5x2" };
  const parts = [
    {
      type: "Box",
      design: { ...box, bodyMM: 21, ownHeight: true, magnets: own },
    },
    { type: "Cutout", design: { bodyMM: 30, magnets: own } },
  ];
  assert.deepEqual(
    applySettings(parts, on).map(({ design }) => [
      design.bodyMM,
      design.magnets,
    ]),
    [
      [21, own],
      [30, own],
    ],
  );
  const all = applySettings(parts, on, { magnets: true, height: true });
  assert.equal(all[0].design.bodyMM, 63);
  assert.deepEqual(
    [all[1].design.bodyMM, all[1].design.baseMM],
    [undefined, 63],
  );
  for (const part of all) {
    assert.deepEqual(part.design.magnets, magnets);
    assert.deepEqual(overrides(part), { magnets: false, height: false });
  }
});
test("parts from before project settings look the same", () => {
  assert.deepEqual(follow("Box", box, off), box);
  assert.equal(follow("Box", box, on).bodyMM, 42);
  assert.deepEqual(overrides({ type: "Box", design: box }), {
    magnets: false,
    height: true,
  });
});
test("a part that matches the project follows it again", () => {
  const design = { ...box, bodyMM: 63, magnets, ownMagnets: true };
  const part = { type: "Box", design: follow("Box", design, on) };
  assert.deepEqual(overrides(part), { magnets: false, height: false });
  // Magnets turned off on one part stay off while the project has them.
  const bare = { ...box, ownMagnets: true };
  assert.equal(follow("Box", bare, on).magnets, null);
});
test("library parts follow the settings and get their own height back", () => {
  for (const item of items) {
    const design = fresh(item.type, item.design, off);
    const [part] = applySettings([{ type: item.type, design }], on);
    assert.deepEqual(part.design.magnets, magnets);
    if (item.type !== "Baseplate")
      // Angled holders are as tall as their holes need, and risers keep the lift
      // in their name.
      assert.equal(
        part.design.bodyMM ?? part.design.baseMM,
        design.tilt || item.type === "Riser" ? item.design.bodyMM : 63,
        item.name,
      );
    const [back] = applySettings([part], off);
    // A lift that equals the project's follows it from then on.
    if (design.bodyMM === 42 && item.type === "Riser") design.ownHeight = false;
    assert.deepEqual(back.design, design, item.name);
  }
});
test("inserts have no height or magnets to override", () => {
  const design = { insert: true, bodyMM: 5, magnets };
  assert.deepEqual(overrides({ type: "Cutout", design }), {
    magnets: false,
    height: false,
  });
});
test("a lower project height shortens the color band", () => {
  const design = fresh("Box", { ...box, bandMM: 30 }, on);
  const low = { magnets: null, height: 14 };
  assert.equal(follow("Box", design, low).bandMM, 13.8);
  assert.equal(follow("Box", { ...design, stackable: true }, low).bandMM, 17.6);
});
test("magnets match the project whatever way off is written", () => {
  assert.equal(differs(null, off), false);
  assert.equal(differs(undefined, off), false);
  assert.equal(differs(magnets, on), false);
  assert.equal(differs(magnets, off), true);
});
test("project settings survive saving, and bad ones are refused", () => {
  const file = {
    version: 2,
    name: "Drawer",
    settings: on,
    parts: [],
    arrangements: [],
  };
  assert.deepEqual(readCollection(structuredClone(file), []), file);
  for (const settings of [
    null,
    {},
    { magnets: null, height: 13 },
    { magnets: null, height: "42" },
    { magnets: { size: "9x9" }, height: null },
  ])
    assert.throws(() => readCollection({ ...file, settings }, []));
});
test("a cutout uses the project height until a pocket needs more", () => {
  const height = (depth, baseMM, insert = false) =>
    layout({
      insert,
      lip: false,
      wall: 1.2,
      fit: 0.3,
      floor: 2,
      spacing: 2,
      labels: [],
      baseMM,
      items: [
        {
          name: "Block",
          points: [
            [0, 0],
            [20, 0],
            [20, 20],
            [0, 20],
          ],
          x: 0,
          y: 0,
          depth,
          gap: 0.5,
          angle: 0,
          finger: "off",
          diameter: 20,
          fingerDepth: 8,
          fx: 0,
          fy: 0,
        },
      ],
    }).height;
  assert.equal(height(5), 14);
  assert.equal(height(5, 30), 30);
  assert.equal(height(23.25, 30), 30);
  assert.equal(height(24, 30), 35);
  assert.equal(height(5, 30, true), 7);
});

test("a tray too deep for its height can still be saved and opened", () => {
  const item = {
    ...pocket(rectangle(20, 40), "Rod"),
    depth: 160,
    x: 30,
    y: 30,
  };
  const design = { ...defaultCutout(), items: [item], floor: 9 };
  const { height } = layout(design, true);
  assert.equal(height, 175);
  const open = (bodyMM, bandMM = 0) =>
    readProject(
      {
        version: 1,
        type: "Cutout",
        name: "Tray",
        unit: "mm",
        print: {},
        design: { ...design, bodyMM, bandMM },
      },
      Object.values(pla),
    ).design;
  assert.equal(keptHeight(height), 168);
  assert.equal(keptHeight(63), 63);
  assert.equal(open(keptHeight(height)).bodyMM, 168);
  // Files saved with the taller height open too.
  const old = open(height, 178.6);
  assert.deepEqual([old.bodyMM, old.bandMM], [168, 172]);
  assert.throws(() => open(176), /Invalid/);
});
