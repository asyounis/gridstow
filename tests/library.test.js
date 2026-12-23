import { test } from "node:test";
import assert from "node:assert/strict";
import init from "manifold-3d";
import { pla } from "../src/static/colors.js";
import { parts } from "../src/static/engine/engine.js";
import { cutPlan, layout } from "../src/static/engine/layout.js";
import { boxPlan } from "../src/static/engine/plan.js";
import {
  categories,
  freeName,
  items,
  search,
  summary,
} from "../src/static/library/catalog.js";
import { board, box, grid } from "../src/static/library/holders.js";
import { readProject } from "../src/static/projectFormat.js";

const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const bed = { bedX: 504, bedY: 504, margin: 0, rotate: false };
// Set LIBRARY=batteries to check one category.
const only = process.env.LIBRARY;

for (const item of items.filter((i) => !only || i.category.id === only))
  test(`library: ${item.category.name} / ${item.name}`, () => {
    const { type, design, cells } = item;
    assert(item.name.length <= 70 && item.detail, "name and detail");
    // It has to survive being saved and reopened unchanged.
    const saved = readProject(
      JSON.parse(
        JSON.stringify({
          version: 1,
          name: item.name,
          type,
          unit: "U",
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
    } else assert.deepEqual([design.width, design.depth], cells);
    const { pieces } =
      type === "Cutout"
        ? cutPlan({ ...bed, cutout: design })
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
