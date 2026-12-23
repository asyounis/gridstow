import { test } from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "fflate";
import init from "manifold-3d";
import refs from "./fixtures/reference.json" with { type: "json" };
import { platePlan, boxPlan } from "../src/static/engine/plan.js";
import { layout, cutPlan } from "../src/static/engine/layout.js";
import { size as spanOf } from "../src/static/shapes.js";
import { parts, run } from "../src/static/engine/engine.js";
import { capture } from "../src/static/engine/photos.js";
const wasm = await init();
wasm.setup();
const { Manifold, Mesh } = wasm;
const close = (a, b, e = 0.0001) =>
  assert.ok(Math.abs(a - b) <= e, `${a} differs from ${b} by more than ${e}`);
const solid = ({ v, f }) =>
  new Manifold(new Mesh({ numProp: 3, vertProperties: v, triVerts: f }));
const model = (bytes) => strFromU8(unzipSync(bytes)["3D/3dmodel.model"]);
for (const [name, { data, parts: expected }] of Object.entries(refs))
  test("Python reference " + name, () => {
    const plan = (data.box ? boxPlan : data.cutout ? cutPlan : platePlan)(data);
    assert.equal(plan.pieces.length, expected.length);
    plan.pieces.forEach(({ spec }, i) => {
      const meshes = parts(spec);
      assert.equal(meshes.length, expected[i].length);
      const bodies = meshes.map(solid);
      try {
        bodies.forEach((body, j) => {
          const [bounds, volume] = expected[i][j];
          assert.equal(body.status(), "NoError");
          const { min, max } = body.boundingBox();
          [...min, ...max].forEach((v, k) => close(v, bounds[k]));
          close(body.volume(), volume, Math.max(0.001, volume * 0.00001));
          for (const other of bodies.slice(0, j)) {
            const intersection = body.intersect(other);
            try {
              close(intersection.volume(), 0);
            } finally {
              intersection.delete();
            }
          }
        });
      } finally {
        bodies.forEach((b) => b.delete());
      }
    });
  });
const plate = refs.lightweight.data,
  box = refs.raisedTrue.data;
const base = refs.flushFalse.data.cutout;
const item = (overrides = {}) => ({
  ...base.items[0],
  x: 0,
  y: 0,
  finger: "off",
  ...overrides,
});
const design = (items, opts = {}) => ({
  ...base,
  lip: false,
  labels: [],
  bandMM: 0,
  items,
  frame: null,
  ...opts,
});
test("balanced, first and last splits", () => {
  for (const [strategy, expected] of [
    ["balanced", [213, 210]],
    ["first", [255, 168]],
    ["last", [171, 252]],
  ])
    assert.deepEqual(
      platePlan({ ...plate, strategy })
        .pieces.slice(0, 2)
        .map((p) => p.size[0]),
      expected,
    );
  assert.equal(platePlan({ ...plate, maxX: 3 }).columns, 4);
  assert.throws(() => platePlan({ ...plate, bedX: 44, rotate: false }));
  const custom = platePlan({
    ...plate,
    bedX: 340,
    bedY: 425,
    plate: { ...plate.plate, left: 1.25, right: 3, front: 1, back: 2 },
  });
  assert.ok(custom.rotated);
  assert.deepEqual(custom.pieces[0].size, [339, 424.25]);
});
test("assembled dovetails do not intersect", () => {
  for (const clearance of [0.05, 0.2, 0.5]) {
    const placed = [];
    try {
      for (const { spec, x, y } of platePlan({
        ...plate,
        clearance,
        plate: { ...plate.plate, left: 2.5, right: 1.5, front: 3.25, back: 10 },
      }).pieces) {
        const mesh = solid(parts(spec)[0]),
          piece = mesh.translate([x, -y - spec.h, 0]);
        mesh.delete();
        for (const other of placed) {
          const intersection = piece.intersect(other);
          close(intersection.volume(), 0);
          intersection.delete();
        }
        placed.push(piece);
      }
    } finally {
      placed.forEach((p) => p.delete());
    }
  }
});
function checkSTL(bytes, size) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.length);
  assert.equal(bytes.length, 84 + 50 * view.getUint32(80, true));
  const max = [0, 0, 0],
    min = [Infinity, Infinity, Infinity];
  for (let i = 84; i < bytes.length; i += 50) {
    const vec = (j) =>
      [0, 1, 2].map((k) => view.getFloat32(i + 12 * j + 4 * k, true));
    const [normal, a, b, c] = [0, 1, 2, 3].map(vec);
    const [x, y, z] = b.map((v, k) => v - a[k]),
      [u, t, w] = c.map((v, k) => v - a[k]);
    const cross = [y * w - z * t, z * u - x * w, x * t - y * u];
    cross.forEach((n, k) => close(n / Math.hypot(...cross), normal[k], 1e-6));
    for (const p of [a, b, c])
      p.forEach((v, k) => {
        max[k] = Math.max(max[k], v);
        min[k] = Math.min(min[k], v);
      });
  }
  size.forEach((v, k) => {
    close(max[k], v);
    close(min[k], 0);
  });
}
test("sample pairs, clearance limits and split archives", async () => {
  for (const clearance of [0.05, 0.15, 0.2, 0.3, 0.5])
    checkSTL(
      await run("fit-sample", { clearance, format: "stl" }),
      [91, 42, 8],
    );
  checkSTL(
    await run("fit-sample", {
      clearance: 0.2,
      style: "ultralight",
      format: "stl",
    }),
    [91, 42, 5.2],
  );
  for (const clearance of [0, 0.51])
    await assert.rejects(run("fit-sample", { clearance }));
  for (const format of ["stl", "3mf"]) {
    const zip = unzipSync(await run("download", { ...plate, format }));
    assert.equal(Object.keys(zip).length, 4);
    platePlan(plate).pieces.forEach((p, i) => {
      const file = zip["plate-0" + (i + 1) + "." + format];
      if (format === "stl") checkSTL(file, [...p.size, 8]);
      else assert.match(model(file), /unit="millimeter"/);
    });
  }
});
test("rotated color assembly and fused STL", async () => {
  const data = {
    ...box,
    bedX: 90,
    bedY: 130,
    box: { ...box.box, bandColor: box.box.textColor },
  };
  const xml = model(await run("download", data));
  assert.equal(xml.match(/<base /g).length, 2);
  assert.equal(xml.match(/<component /g).length, 3);
  assert.match(xml, /name="Top band"/);
  checkSTL(
    await run("download", { ...data, format: "stl" }),
    [83.5, 125.5, 45.8],
  );
  await assert.rejects(run("download", { ...data, rotate: false }));
});
test("box validation and physical heights", async () => {
  for (const opts of [
    { width: 2.5 },
    { wall: 0.2 },
    { floor: 4 },
    { label: "M".repeat(41) },
    { label: "M".repeat(40) },
    { bodyMM: 13 },
    { bandMM: 0.1 },
    { bodyColor: "red" },
  ])
    await assert.rejects(run("plan", { ...box, box: { ...box.box, ...opts } }));
  const data = {
    ...box,
    box: { ...box.box, bodyMM: 25.4, label: null, stackable: false },
  };
  checkSTL(
    await run("download", { ...data, format: "stl" }),
    [125.5, 83.5, 25.4],
  );
});
test("pack, collision and manual positioning", () => {
  const config = design([item(), item()]);
  const near = [item({ x: 0 }), item({ x: 0 })];
  const [width] = spanOf(layout(design([item()])).paths[0].flat());
  near[1].x = width + config.spacing - 0.1;
  assert.match(layout(design(near)).error, /too close/);
  near[1].x += 0.2;
  assert.equal(layout(design(near)).error, "");
  const result = layout(config, true);
  assert.deepEqual([result.cols, result.rows, result.error], [1, 1, ""]);
  const manual = layout(
    design([item({ x: -10, y: 16 })], { frame: { cols: 3, rows: 1 } }),
  );
  assert.deepEqual(manual.positions, [{ x: 17.5, y: 16, angle: 0 }]);
  const tool = design([
    item({
      angle: 40,
      points: [
        [-55, -6],
        [55, -6],
        [55, 6],
        [-55, 6],
      ],
    }),
  ]);
  const packed = layout(tool, true);
  assert.equal(packed.cols * packed.rows, 3);
  assert.equal(layout(tool, "fixed").positions[0].angle, 40);
});
test("cutout floor, detached recess and size limits", () => {
  assert.match(layout(design([item()], { bodyMM: 14 })).error, /floor/);
  assert.throws(
    () => layout(design([item({ finger: "manual", fx: 200, fy: 200 })])),
    /touches/,
  );
  assert.throws(() => layout(design(Array(65).fill(item()))));
  assert.throws(() => layout(design([item({ points: [[1, 2]] })])));
});
test("label placement, collision and cutout fit sheet", async () => {
  const config = { ...base, labels: [{ text: "A8", angle: 0, size: 5 }] };
  const result = layout(config);
  assert.equal(result.error, "");
  assert.ok(result.labels[0].paths.length > 2);
  config.labels[0].x = 60;
  config.labels[0].y = 34;
  assert.ok(layout(config).labels[0].bad);
  await assert.rejects(
    run("download", { ...refs.flushFalse.data, cutout: config }),
  );
  assert.doesNotMatch(
    model(await run("download", refs.sheet.data)),
    /basematerials/,
  );
});
test("manual tool position survives full and sheet export", () => {
  const cutout = design([item({ x: 24, y: 13, angle: 15 })], {
    frame: { cols: 2, rows: 1 },
  });
  for (const opts of [{}, { fitSheetMM: 0.4 }]) {
    const { spec } = cutPlan({ ...refs.flushFalse.data, cutout, ...opts })
      .pieces[0];
    const [{ v }] = parts(spec);
    const top = [];
    for (let i = 0; i < v.length; i += 3)
      if (Math.abs(v[i + 2] - spec.height) < 0.0001) top.push([v[i], v[i + 1]]);
    for (const [x, y] of layout(cutout).paths[0][0])
      assert.ok(
        top.some(
          ([u, t]) => Math.hypot(u - 24 - x, t - 41.5 + 13 + y) < 0.0001,
        ),
      );
  }
});
test("manual calibration fallback and invalid corners", async () => {
  const blank = { size: [100, 100], pixels: new Uint8Array(10000) };
  assert.ok((await capture(blank)).manual);
  await assert.rejects(
    capture({
      ...blank,
      corners: [
        [0, 0],
        [0, 99],
        [99, 99],
        [99, 0],
      ],
    }),
    /clockwise/,
  );
});
test("fit sheet cuts through both faces even for shallow recesses", () => {
  for (const insert of [true, false]) {
    const cutout = design(
      [
        item({ depth: 0.2, finger: "auto", fingerDepth: 0.2 }),
        item({ y: 30, angle: 12 }),
      ],
      { insert, lip: true },
    );
    const data = { ...refs.flushFalse.data, cutout };
    const spec = cutPlan({ ...data, fitSheetMM: 0.4 }).pieces[0].spec;
    const full = cutPlan(data).pieces[0].spec;
    assert.deepEqual(
      spec.cuts.map((p) => p[0]),
      full.cuts.map((p) => p[0]),
    );
    const [{ v }] = parts(spec);
    for (let i = 2; i < v.length; i += 3)
      assert.ok(v[i] === 0 || Math.abs(v[i] - 0.4) < 1e-6);
  }
});
test("mixed label styles and cutout preview colors", async () => {
  const labels = ["flush", "engraved", "extruded"].map((style, i) => ({
    text: "A",
    size: 5,
    angle: 0,
    x: 20 + i * 30,
    y: 12,
    style,
  }));
  const cutout = { ...base, lip: false, labels, bandMM: 0.4 };
  const data = { ...refs.flushFalse.data, cutout };
  const spec = cutPlan(data).pieces[0].spec;
  const { v } = parts(spec)[2];
  for (const [x, offset] of [
    [20, 0],
    [50, -0.6],
    [80, 0.6],
  ]) {
    const z = [];
    for (let i = 0; i < v.length; i += 3)
      if (Math.abs(v[i] - x) < 10) z.push(v[i + 2]);
    close(Math.max(...z), spec.height + offset);
    close(Math.min(...z), spec.height + offset - 0.6);
  }
  const preview = await run("plan", data);
  assert.deepEqual(
    preview.meshes.cutout[2].map((pair) => pair[1]),
    ["#224466", "#ABCDEF", "#111111"],
  );
  checkSTL(await run("download", { ...data, format: "stl" }), [
    spec.w,
    spec.h,
    spec.height + 0.6,
  ]);
});
test("calibrated object dimensions and vertical alignment", async () => {
  const pixels = new Uint8Array(400 * 600).fill(30);
  for (let y = 40; y <= 560; y++)
    for (let x = 40; x <= 360; x++)
      pixels[y * 400 + x] = x > 100 && x < 300 && y > 80 && y < 120 ? 0 : 240;
  const data = { size: [400, 600], pixels };
  const { corners } = await capture(data);
  const { shapes } = await capture({ ...data, corners, paper: [160, 260] });
  assert.equal(shapes.length, 1);
  for (const [i, n] of [20, 100].entries()) {
    const axis = shapes[0].map((p) => p[i]);
    close(Math.max(...axis) - Math.min(...axis), n, 1);
  }
});
test("block lip and manual depth settings", () => {
  for (const insert of [false, true]) {
    const height = insert ? 25.4 : 42;
    const cutout = design([item({ depth: 12 })], {
      bodyMM: height,
      insert,
      lip: true,
    });
    const spec = cutPlan({ ...refs.flushFalse.data, cutout }).pieces[0].spec;
    const [{ v }] = parts(spec);
    const z = v.filter((_, i) => i % 3 === 2);
    close(Math.max(...z), height + (insert ? 0 : 3.8));
    assert.ok(z.some((n) => Math.abs(n - height + 12) < 1e-4));
  }
});
test("oversized layouts and outlines are refused", () => {
  const square = (n) => [
    [0, 0],
    [n, 0],
    [n, n],
    [0, n],
  ];
  assert.throws(
    () => layout(design([item({ points: square(600) })]), true),
    /exceed the 12 × 12 grid/,
  );
  assert.match(
    layout(design([item({ points: square(600) })])).error,
    /12 × 12 cells/,
  );
  assert.throws(
    () => layout(design([item({ points: Array(4097).fill([0, 0]) })])),
    /3–4096 points/,
  );
  const dense = Array.from({ length: 4000 }, (_, i) => [
    10 * Math.cos((i * Math.PI) / 2000),
    10 * Math.sin((i * Math.PI) / 2000),
  ]);
  assert.throws(
    () => layout(design(Array(5).fill(item({ points: dense })))),
    /Too many outline points/,
  );
});
test("a photo without objects explains what to do", async () => {
  await assert.rejects(
    capture({
      size: [400, 600],
      pixels: new Uint8Array(240000).fill(240),
      corners: [
        [40, 40],
        [360, 40],
        [360, 560],
        [40, 560],
      ],
      paper: [160, 260],
    }),
    /No objects found/,
  );
});
const divided = (overrides) => {
  const plan = boxPlan({
    ...box,
    box: {
      ...box.box,
      width: 3,
      depth: 2,
      bodyMM: 42,
      stackable: false,
      label: null,
      wall: 1.2,
      floor: 1.2,
      ...overrides,
    },
  });
  return plan.pieces[0].spec;
};
// Volume of the box inside a region given as [x, y, z, dx, dy, dz].
function filled(spec, [x, y, z, ...size]) {
  const body = solid(parts(spec, true)[0]),
    cube = Manifold.cube(size),
    region = cube.translate([x, y, z]),
    overlap = body.intersect(region);
  try {
    assert.equal(body.status(), "NoError");
    assert.equal(body.decompose().length, 1);
    return overlap.volume();
  } finally {
    [body, cube, region, overlap].forEach((m) => m.delete());
  }
}
test("dividers split a box into equal compartments", () => {
  const spec = divided({ columns: 3, rows: 2 });
  const across = (125.5 - 4 * 1.2) / 3,
    along = (83.5 - 3 * 1.2) / 2;
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 2; j++) {
      const x = 1.2 + i * (across + 1.2),
        y = 1.2 + j * (along + 1.2);
      // Skip the rounded corners of the box itself.
      close(filled(spec, [x + 3, y, 6, across - 6, along, 36]), 0, 0.01);
      if (i) close(filled(spec, [x - 1.2, y + 3, 6, 1.2, 9, 36]), 388.8, 0.01);
      if (j) close(filled(spec, [x + 3, y - 1.2, 6, 9, 1.2, 36]), 388.8, 0.01);
    }
});
test("dividers stay clear of stacked boxes and label shelves", () => {
  for (const [options, gap] of [
    [{ stackable: true }, 0.8],
    [{ label: "BOLTS", labelMode: "engrave" }, 0.8],
    [{ label: "BOLTS", labelMode: "raised" }, 1.4],
  ]) {
    const spec = divided({ columns: 2, rows: 2, ...options });
    // The front half has no shelf, so only the dividers could reach this high.
    const region = [5, 5, 42 - gap, 115, 50, gap];
    close(filled(spec, region), 0, 0.01);
    assert.ok(filled(spec, [5, 5, 41 - gap, 115, 50, 1]) > 100);
  }
});
test("a scoop curves up to the front of every row", () => {
  const spec = divided({ rows: 2, scoop: true });
  const along = (83.5 - 3 * 1.2) / 2,
    r = along / 2;
  for (const y of [1.2, 1.2 + along + 1.2]) {
    const area = filled(spec, [40, y, 5.95, 10, along, 36.05]) / 10;
    close(area, r * r * (1 - Math.PI / 4), 0.5);
    close(filled(spec, [40, y + r, 5.95, 10, along - r, 36]), 0, 0.01);
  }
});
test("a scoop fills the ledge under the stacking lip", () => {
  const region = [40, 1.2, 30, 10, 1.4, 10];
  close(filled(divided({ stackable: true }), region), 0, 0.01);
  close(filled(divided({ stackable: true, scoop: true }), region), 140, 0.01);
  // The lip itself must stay clear for the feet of the next box.
  const lip = [0, 0, 42, 125.5, 83.5, 4];
  close(
    filled(divided({ stackable: true, scoop: true }), lip),
    filled(divided({ stackable: true }), lip),
    0.01,
  );
});
test("scoops and dividers build at the size limits", () => {
  for (const wall of [0.8, 3])
    for (const bodyMM of [14, 168])
      for (const stackable of [false, true]) {
        const options = { wall, bodyMM, stackable, scoop: true };
        const spec = divided({ ...options, columns: 4, rows: 3 });
        const body = solid(parts(spec, true)[0]);
        const { min, max } = body.boundingBox();
        assert.equal(body.status(), "NoError");
        assert.equal(body.decompose().length, 1);
        [0, 0, 0].forEach((v, k) => close(min[k], v));
        [125.5, 83.5, bodyMM + (stackable ? 3.8 : 0)].forEach((v, k) =>
          close(max[k], v),
        );
        body.delete();
      }
});
test("compartments that are too small are refused", () => {
  assert.throws(() => divided({ columns: 12 }), /at least 10 mm/);
  assert.throws(() => divided({ columns: 1.5 }), /whole numbers/);
  assert.throws(() => divided({ rows: 13 }), /between 1 and 12/);
  assert.throws(() => divided({ rows: 4, label: "A" }), /cover the back row/);
  assert.equal(divided({ rows: 4 }).rows, 4);
  assert.equal(divided({ rows: 3, label: "A" }).rows, 3);
  // Older projects have no compartment fields.
  assert.deepEqual([divided({}).columns, divided({}).rows], [1, 1]);
});
const slanted = (options) =>
  divided({ diagonal: true, slots: 3, angle: 45, lean: "right", ...options });
// Areas of the open compartments at one height, smallest first.
function openings(spec, z) {
  const body = solid(parts(spec, true)[0]),
    cut = body.slice(z);
  try {
    const area = (path) =>
      path.reduce((sum, [x, y], i) => {
        const [u, v] = path[(i + 1) % path.length];
        return sum + (x * v - y * u) / 2;
      }, 0);
    return cut
      .toPolygons()
      .map((path) => -area(path))
      .filter((a) => a > 0)
      .sort((a, b) => a - b);
  } finally {
    body.delete();
    cut.delete();
  }
}
test("diagonal dividers make evenly spaced slots", () => {
  for (const [angle, slots] of [
    [15, 2],
    [45, 3],
    [60, 5],
    [75, 4],
  ]) {
    const spec = slanted({ angle, slots });
    const a = (angle * Math.PI) / 180;
    const width =
      (123.1 * Math.sin(a) + 81.1 * Math.cos(a) - (slots - 1) * 1.2) / slots;
    const open = openings(spec, 20);
    assert.equal(open.length, slots);
    // The compartments match in pairs from the two opposite corners.
    for (let i = 0; i + 1 < slots; i += 2) close(open[i], open[i + 1], 0.01);
    // A corner compartment is a right triangle, less the box's rounded corner.
    if (width / Math.sin(a) <= 123.1 && width / Math.cos(a) <= 81.1)
      close(
        open[0],
        width ** 2 / (2 * Math.sin(a) * Math.cos(a)) -
          2.55 ** 2 * (1 - Math.PI / 4),
        0.1,
      );
  }
});
test("diagonal dividers lean the way that was chosen", () => {
  // A divider that leans right climbs from the front left to the back right.
  const right = [35, 13, 20, 10, 10, 5],
    left = [80.5, 13, 20, 10, 10, 5];
  for (const [lean, hit, miss] of [
    ["right", right, left],
    ["left", left, right],
  ]) {
    const spec = slanted({ slots: 2, lean });
    assert.ok(filled(spec, hit) > 50);
    close(filled(spec, miss), 0, 0.01);
  }
});
test("diagonal dividers stay clear of stacked boxes and label shelves", () => {
  for (const [options, gap] of [
    [{ stackable: true }, 0.8],
    [{ label: "BOLTS", labelMode: "engrave" }, 0.8],
    [{ label: "BOLTS", labelMode: "raised" }, 1.4],
  ]) {
    const spec = slanted(options);
    close(filled(spec, [5, 5, 42 - gap, 115, 50, gap]), 0, 0.01);
    assert.ok(filled(spec, [5, 5, 41 - gap, 115, 50, 1]) > 50);
  }
});
test("diagonal dividers build in one piece at the size limits", () => {
  for (const wall of [0.8, 3])
    for (const bodyMM of [14, 168])
      for (const angle of [15, 75])
        for (const stackable of [false, true]) {
          const options = { wall, bodyMM, angle, stackable, scoop: true };
          const body = solid(parts(slanted({ ...options, slots: 4 }), true)[0]);
          const { min, max } = body.boundingBox();
          assert.equal(body.status(), "NoError");
          assert.equal(body.decompose().length, 1);
          [0, 0, 0].forEach((v, k) => close(min[k], v));
          [125.5, 83.5, bodyMM + (stackable ? 3.8 : 0)].forEach((v, k) =>
            close(max[k], v),
          );
          body.delete();
        }
});
test("diagonal dividers follow the grid size and replace the straight ones", () => {
  const spec = slanted({ pitch: 50, columns: 12, rows: 12 });
  assert.deepEqual([spec.columns, spec.rows], [1, 1]);
  close(spec.w, 149.5);
  assert.equal(openings(spec, 20).length, 3);
  assert.equal(divided({ slots: 3, angle: 45 }).diagonal, null);
});
test("diagonal dividers that leave no room are refused", () => {
  assert.throws(() => slanted({ slots: 12, angle: 15 }), /at least 10 mm/);
  assert.throws(() => slanted({ slots: 2.5 }), /whole number/);
  assert.throws(() => slanted({ slots: 1 }), /between 2 and 12/);
  assert.throws(() => slanted({ angle: 80 }), /between 15 and 75/);
  assert.throws(() => slanted({ lean: "up" }), /left or right/);
  assert.throws(() => slanted({ slots: 7, label: "A" }), /back corner/);
  assert.equal(slanted({ slots: 7 }).diagonal.slots, 7);
});
test("a part exactly as large as the bed still prints", () => {
  const { width, depth } = box.box;
  const [w, h] = [width * 42 - 0.5, depth * 42 - 0.5];
  const plan = (bedX, bedY, margin = 0) =>
    boxPlan({ ...box, bedX, bedY, margin, rotate: false });
  assert.deepEqual(plan(w, h).pieces[0].size, [w, h]);
  assert.deepEqual(plan(w + 10, h + 10, 5).pieces[0].size, [w, h]);
  assert.throws(() => plan(w - 0.01, h), /larger bed/);
  assert.throws(() => plan(w, h - 0.01), /larger bed/);
});
test("a baseplate must fit the bed in both directions", () => {
  for (const bed of [
    { bedX: 256, bedY: 30 },
    { bedX: 30, bedY: 256 },
  ])
    assert.throws(
      () => platePlan({ ...plate, ...bed, rotate: false }),
      /No whole-cell split fits/,
    );
});
test("labels are checked before anything is cut", () => {
  const label = { text: "A", size: 5, angle: 0, x: 20, y: 12 };
  const place = (labels) =>
    layout(
      design([item({ x: 60, y: 25 })], { labels, frame: { cols: 3, rows: 1 } }),
    );
  assert.equal(place([label]).labels.length, 1);
  assert.equal(place([{ ...label, text: ".".repeat(40) }]).labels.length, 1);
  for (const [change, message] of [
    [{ text: "  " }, /1–40 printable/],
    [{ text: "A".repeat(41) }, /1–40 printable/],
    [{ text: "A\u0007" }, /1–40 printable/],
    [{ text: "😀" }, /Unsupported label character/],
    [{ style: "neon" }, /Flush, Engraved or Extruded/],
    [{ size: 1 }, /between 2 and 40/],
  ])
    assert.throws(() => place([{ ...label, ...change }]), message);
  assert.throws(() => place(Array(33).fill(label)), /up to 32 labels/);
});
test("engraved labels keep the minimum floor under them", () => {
  const shallow = (style) =>
    layout(
      design([item({ depth: 0.2, x: 60, y: 25 })], {
        insert: true,
        floor: 2,
        frame: { cols: 3, rows: 1 },
        labels: [{ text: "A", size: 5, angle: 0, x: 20, y: 12, style }],
      }),
    ).height;
  close(shallow("flush"), 2.2);
  close(shallow("engraved"), 2.6);
});
test("self-crossing outlines are repaired, empty ones are refused", () => {
  // A photo outline that crosses itself in the corner of a 20 mm square.
  const outline = [
    [0, 0],
    [20, 0],
    [20, 20],
    [1, 20],
    [1, 21],
    [2, 19],
    [0, 20],
  ];
  const result = layout(design([item({ points: outline, gap: 0 })]));
  assert.equal(result.error, "");
  const xs = result.paths[0][0].map((p) => p[0]);
  close(Math.max(...xs) - Math.min(...xs), 20, 0.01);
  const line = [
    [0, 0],
    [10, 0],
    [20, 0],
  ];
  assert.throws(
    () => layout(design([item({ points: line })])),
    /Invalid object outline/,
  );
});

// Cubic centimeters PrusaSlicer 2 extrudes with two walls, five top and three
// bottom layers of 0.2 mm, and 15% infill.
for (const [name, data, sliced] of [
  [
    "box",
    {
      ...box,
      type: "box",
      box: {
        width: 2,
        depth: 1,
        bodyMM: 42,
        wall: 1.2,
        floor: 1.2,
        stackable: true,
        label: null,
      },
    },
    20.8,
  ],
  [
    "solid plate",
    {
      ...plate,
      style: "solid",
      tabs: false,
      plate: { width: 4, depth: 3, left: 0, right: 0, back: 0, front: 0 },
    },
    50,
  ],
])
  test(
    "filament estimate for a " + name + " is close to a real slicer",
    async () => {
      const [mm3] = await run("estimate", data);
      close(mm3 / 1000, sliced, sliced * 0.06);
    },
  );
test("filament estimate covers every piece and hollow infill", async () => {
  const pieces = await run("estimate", plate);
  assert.equal(pieces.length, platePlan(plate).pieces.length);
  assert(pieces.every((mm3) => mm3 > 0));
  // A deep tray is mostly infill, so it takes far less than its volume.
  const data = { ...refs.flushFalse.data, type: "cutout" };
  const [body] = parts(cutPlan(data).pieces[0].spec, true).map(solid);
  const [mm3] = await run("estimate", data);
  assert(mm3 > 0.15 * body.volume() && mm3 < 0.8 * body.volume());
  body.delete();
});
