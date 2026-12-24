import { test } from "node:test";
import assert from "node:assert/strict";
import { deflateRawSync, inflateRawSync } from "node:zlib";
import { SphereGeometry } from "three";
import { layout } from "../src/static/engine/layout.js";
import { sampleRelief } from "../src/static/engine/relief.js";
import { pla } from "../src/static/colors.js";
import { items as library } from "../src/static/library/catalog.js";
import { readFile } from "../src/static/projectFormat.js";
import { circle, resize, shapes } from "../src/static/shapes.js";
import {
  isShared,
  longLength,
  maxLength,
  readHash,
  sharedLayout,
  sharedPart,
  sharedProject,
  isSharedProject,
  writeHash,
} from "../src/static/share.js";

const colors = Object.values(pla);
const damaged = /incomplete or damaged/;
const print = { bedX: "256", tabs: true };
const settings = { magnets: null, height: 42 };
const part = (item, id) => ({
  version: 1,
  id,
  type: item.type,
  name: item.name,
  unit: "mm",
  design: structuredClone(item.design),
  print,
});
const box = (name, id) => ({
  ...part(
    library.find((i) => i.type === "Box"),
    id,
  ),
  name,
});
const plate = (id) => ({
  version: 1,
  id,
  type: "Baseplate",
  name: "Drawer",
  unit: "mm",
  print,
  design: {
    dimensions: [210, 168.5],
    custom: true,
    alignX: 0,
    alignY: 2,
    style: "lightweight",
    color: "#FFFFFF",
  },
});
const base = library.find((i) => i.type === "Cutout").design;
const pocket = (points, more) => ({
  points,
  name: "Tool",
  finger: "off",
  x: 40,
  y: 40,
  depth: 10,
  gap: 0.5,
  angle: 0,
  diameter: 20,
  fingerDepth: 8,
  fx: 0,
  fy: 0,
  ...more,
});
const cutout = (items) =>
  part({
    type: "Cutout",
    name: "Tray",
    design: { ...base, items, labels: [] },
  });
// A wavy outline like a traced one, in thousandths of a millimeter.
const traced = (n, seed = 0) =>
  Array.from({ length: n }, (_, i) => {
    const t = (2 * Math.PI * i) / n;
    const r = 25 + 6 * Math.sin(3 * t + seed) + Math.sin(17 * t + seed * i);
    return [r * Math.cos(t), 1.5 * r * Math.sin(t)].map(
      (v) => +v.toFixed(3) + 0,
    );
  });
const open = async (shared) => readHash(await writeHash(shared), colors);
const pack = (data, version = 1) =>
  `#share=${version}.` +
  deflateRawSync(
    typeof data === "string" ? data : JSON.stringify(data),
  ).toString("base64url");
const unpack = (hash) =>
  JSON.parse(
    inflateRawSync(Buffer.from(hash.split(".")[1], "base64url")).toString(),
  );

test("a shared box opens as a project holding only that box", async () => {
  const mine = box("Büchse ✓", "secret-id");
  const shared = await open(sharedPart(mine, settings));
  const { id, ...copy } = shared.parts[0];
  assert.notEqual(id, "secret-id");
  delete mine.id;
  // Older library boxes may lack fields that reading fills in.
  const { parts } = readFile(JSON.stringify(sharedPart(mine)), colors);
  assert.deepEqual(copy.design, parts[0].design);
  assert.deepEqual(
    { ...shared, parts: [] },
    { version: 2, name: "Büchse ✓", settings, parts: [], arrangements: [] },
  );
});

test("a part on another grid size keeps it", async () => {
  const mine = box("Wide");
  mine.design.pitch = 50;
  const wide = { ...settings, pitch: 50 };
  const shared = await open(sharedPart(mine, wide));
  assert.equal(shared.settings.pitch, 50);
  assert.equal(shared.parts[0].design.pitch, 50);
});

test("a shared layout brings its parts and nothing else", async () => {
  const parts = [plate("p"), box("Used", "u"), box("Private", "x")];
  const items = [
    { part: "u", x: 0, y: 1, turn: 1 },
    { part: "u", x: 2, y: 0, turn: 0 },
  ];
  const mine = { name: "Top drawer", plate: "p", items };
  const hash = await writeHash(sharedLayout(mine, parts, settings));
  assert.doesNotMatch(JSON.stringify(unpack(hash)), /Private/);
  const shared = await readHash(hash, colors);
  assert.equal(shared.name, "Top drawer");
  assert.deepEqual(
    shared.parts.map((p) => p.name),
    ["Drawer", "Used"],
  );
  const [drawer, used] = shared.parts;
  assert.deepEqual(shared.arrangements, [
    {
      name: "Top drawer",
      plate: drawer.id,
      items: items.map((i) => ({ ...i, part: used.id })),
    },
  ]);
  // The project it came from is left alone.
  assert.equal(items[0].part, "u");
  assert.equal(parts[1].id, "u");
  const empty = { name: "Empty", plate: null, items: [] };
  assert.deepEqual((await open(sharedLayout(empty, parts))).parts, []);
});

test("every library part fits in a short link and keeps its layout", async () => {
  for (const item of library) {
    const shared = sharedPart(part(item));
    const hash = await writeHash(shared);
    assert(hash.length < longLength, item.name + " takes " + hash.length);
    const [copy] = (await readHash(hash, colors)).parts;
    if (item.type !== "Cutout") continue;
    copy.design.items.forEach(({ points }, i) =>
      points.forEach((p, j) =>
        p.forEach((n, axis) =>
          assert(Math.abs(n - item.design.items[i].points[j][axis]) < 1e-8),
        ),
      ),
    );
  }
  const packed = library.find((i) => i.design.items?.length > 5);
  const [copy] = (await open(sharedPart(part(packed)))).parts;
  const before = layout(packed.design),
    after = layout(copy.design);
  assert.equal(after.error, before.error);
  assert.deepEqual(after.bad, before.bad);
});

test("groups survive a link", async () => {
  const items = [0, 1, 2].map((i) => ({ ...pocket(traced(20, i)), x: 30 * i }));
  items[0].group = items[2].group = 1;
  const [copy] = (await open(sharedPart(cutout(items)))).parts;
  assert.deepEqual(
    copy.design.items.map((item) => item.group),
    [1, undefined, 1],
  );
});

test("traced and resized outlines survive, also packed tightly", async () => {
  const items = [traced(200), traced(150, 1), traced(120, 2)].map((p) =>
    pocket(p),
  );
  resize(items[1], 37.123, 0);
  const design = { ...base, items, labels: [] };
  const { positions, cols, rows } = layout(design, true);
  positions.forEach((at, i) => Object.assign(items[i], at));
  design.frame = { cols, rows };
  assert.equal(layout(design).error, "");
  const [copy] = (
    await open(sharedPart(part({ type: "Cutout", name: "T", design })))
  ).parts;
  assert.equal(layout(copy.design).error, "");
  assert.deepEqual(copy.design.items[0], items[0]);
  copy.design.items[1].points.flat().forEach((n, i) => {
    assert(Math.abs(n - items[1].points.flat()[i]) < 1e-8);
  });
});

test("every hand-drawn shape is drawn again from its size", async () => {
  for (const shape of Object.keys(shapes)) {
    const points =
      shape === "circle" ? circle(17.3) : shapes[shape].outline(17.3, 41.9);
    const shared = sharedPart(cutout([pocket(points, { shape })]));
    const [item] = unpack(await writeHash(shared)).parts[0].design.items;
    assert(item.points.sides, shape);
    const [copy] = (await open(shared)).parts[0].design.items;
    assert.equal(copy.points.length, points.length);
    copy.points
      .flat()
      .forEach((n, i) => assert(Math.abs(n - points.flat()[i]) < 1e-8));
  }
});

test("a contoured pocket keeps its shape to 0.01 mm and never rises", async () => {
  const ball = new SphereGeometry(20, 32, 16).toNonIndexed();
  ball.translate(0, 0, 20);
  const relief = sampleRelief(ball.attributes.position.array, [40, 40, 40]);
  const shared = sharedPart(cutout([pocket(traced(60), { relief })]));
  const [copy] = (await open(shared)).parts[0].design.items;
  assert.deepEqual({ ...copy.relief, data: "" }, { ...relief, data: "" });
  const heights = ({ data }) =>
    new Uint16Array(new Uint8Array(Buffer.from(data, "base64")).buffer);
  const was = heights(relief),
    is = heights(copy.relief);
  assert(was.includes(65535));
  was.forEach((v, i) => {
    if (v === 65535) return assert.equal(is[i], 65535);
    const lower = ((v - is[i]) / 65534) * 40;
    assert(lower >= 0 && lower <= 0.01);
  });
});

test("a design that is too detailed gets no link", async () => {
  let seed = 1;
  const noise = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
  const points = Array.from({ length: 4000 }, () => [
    +(noise() * 90).toFixed(3),
    +(noise() * 90).toFixed(3),
  ]);
  const shared = sharedPart(
    cutout(
      Array(4)
        .fill()
        .map(() =>
          pocket(points.map(([x, y]) => [+(x + noise()).toFixed(3), y])),
        ),
    ),
  );
  assert.equal(await writeHash(shared), null);
  // The file offered instead opens like any other.
  assert.deepEqual(
    readFile(JSON.stringify(shared), colors).parts[0].design.items,
    shared.parts[0].design.items,
  );
});

test("only share links are recognized", () => {
  assert(isShared("#share=1.abc"));
  for (const hash of ["", "#", "#guide", "#shared"]) assert(!isShared(hash));
});

test("links survive added punctuation, and cut or damaged ones say so", async () => {
  const hash = await writeHash(sharedPart(box("Bin"), settings));
  assert.match(hash, /^#share=1\.[\w-]+$/);
  for (const end of [".", ")", ">", "%20", "\u2026"])
    assert.equal((await readHash(hash + end, colors)).name, "Bin");
  for (const text of [
    "#share=",
    "#share=1.",
    "#share=1",
    "#share=x.abc",
    "#share=0." + hash.split(".")[1],
    hash.slice(0, -4),
    hash.slice(0, 40),
    hash.replace(/.{8}$/, "AAAAAAAA").replace("1.", "1.zz"),
    "#share=1." + "A".repeat(2 * maxLength),
  ])
    await assert.rejects(readHash(text, colors), damaged, text.slice(0, 60));
  await assert.rejects(
    readHash(hash.replace("=1.", "=3."), colors),
    /newer version/,
  );
});

test("a small link can't unpack to a huge one", async () => {
  const bomb = pack(" ".repeat(20_000_000));
  assert(bomb.length < 2 * maxLength);
  await assert.rejects(readHash(bomb, colors), damaged);
});

test("untrusted links are checked and stripped like files", async () => {
  const good = async () =>
    unpack(await writeHash(sharedPart(cutout([pocket(traced(20))]), settings)));
  const relief = { cols: 2, rows: 2, cell: 1, x: 0, y: 0, height: 5 };
  const point = (points) => (d) => (d.parts[0].design.items[0].points = points);
  const contour = (more) => (d) =>
    (d.parts[0].design.items[0].relief = { ...relief, ...more });
  assert.equal((await readHash(pack(await good()), colors)).name, "Tray");
  for (const change of [
    (d) => (d.version = 1),
    (d) => (d.name = ""),
    (d) => (d.parts = []),
    (d) => (d.parts = null),
    (d) => d.parts.push(d.parts[0]),
    (d) => (d.parts[0].type = "Lid"),
    (d) => (d.parts[0].design.bodyColor = "red"),
    (d) => (d.settings.height = 1e9),
    (d) => (d.arrangements = [{}]),
    (d) => (d.arrangements = null),
    point(null),
    point([]),
    point([[0, 0]]),
    point({ scale: 1e3, steps: [1, 2] }),
    point({ scale: 1, steps: Array(6).fill(1) }),
    point({ scale: 1e3, steps: Array(7).fill(1) }),
    point({ scale: 1e3, steps: Array(6).fill("<svg>") }),
    point({ scale: 1e3, steps: Array(6).fill(1e12) }),
    point({ scale: 1e3, steps: Array(9000).fill(1) }),
    point({ count: 8, sides: [10, 10] }),
    (d) => {
      const [item] = d.parts[0].design.items;
      item.shape = "constructor";
      item.points = { count: 8, sides: [10, 10] };
    },
    (d) => {
      const [item] = d.parts[0].design.items;
      item.shape = "circle";
      item.points = { count: 1e9, sides: [10, 10] };
    },
    contour({ data: "" }),
    contour({ data: "????" }),
    contour({ data: "A".repeat(12), cols: 1e6, rows: 1e6 }),
    contour({ data: "A".repeat(12), height: "5" }),
  ]) {
    const data = await good();
    change(data);
    await assert.rejects(readHash(pack(data), colors), damaged, `${change}`);
  }
  const extra = await good();
  extra.markup = extra.parts[0].markup = "<script>";
  extra.parts[0].design.items[0].markup = "<script>";
  extra.parts[0].print = { tabs: true, bedX: { a: 1 }, margin: "9".repeat(99) };
  const shared = await readHash(pack(extra), colors);
  assert.doesNotMatch(JSON.stringify(shared), /script/);
  assert.deepEqual(shared.parts[0].print, { tabs: true });
});

// People keep links, so one made by an earlier release must open the same. If
// this fails, raise the version in share.js and keep reading the old one.
const oldLink =
  "#share=1.xVPBbuMgEP2V1dvrNLKdOGm5pVntLaoq7WGlKAdijx0kDBbgJlHkf1-Bm2xV9d45wPBg3rwZ4Io3dl5ZA1EQjOwYAi-6_hGcvIDgOQRlWg9xRSdbw8FDmEFrwpFVewwQi2Ik9NLFnd31P19OCJc-8m2GYIeAr_gHowIEug6E3ikTYqID138hUJRLjISavWpNxFXgbkrSW2VCEuVVzRHLV7M5xWFPqOwQiZ6W4z3lH2s1CI0yLTsI2KYB4QyxyAiXaaq5D0eIPCO0sofIZiVBmlYzRNxWsuMQo4vsxvRrCnkkNOd0qLmkyR9lqrxSrtKMkb6UXNAinz19EPz47YK9tuGz3EpGwjzL4rnAfdT-EJcZPZR5UVKR_Oi9w_lqvir331aMY624idorqz3EnODsaXIq1jq9zSliCrg95ZJQyyAhsG7Xm_XrIVsO87f1ZJv1abvBOO4JWh44Eu_2hIOtLxurbazrZ5Y9588rEAKfwwc0GggHaeo7-jvZO7rdJiHKeHYBopHaM0Gr_u6fZBI-K2L1IfZnTmi0jWQFwfeyUqZN_qeP2rh0C7du5Ldu5GMqRjonTcsdp_ve7cd_";
test("a link from an earlier release still opens the same", async () => {
  const { name, settings, parts } = await readHash(oldLink, colors);
  assert.equal(name, "Old tray");
  assert.deepEqual(settings, { magnets: null, height: 42 });
  const [round, slot, traced] = parts[0].design.items;
  assert.deepEqual(round.points, circle(17.3));
  assert.deepEqual(slot.points, shapes.slot.outline(12, 41.9));
  assert.deepEqual(traced.points, [
    [-10, -5.125],
    [10, -5],
    [0, 12.375],
  ]);
  const heights = new Uint8Array(Buffer.from(traced.relief.data, "base64"));
  assert.deepEqual(
    [...new Uint16Array(heights.buffer)],
    [0, 0, 131, 65535, 262, 49911, 65500, 0, 393],
  );
});

test("a whole project keeps every part, layout and setting", async () => {
  const mine = {
    version: 2,
    name: "Workshop",
    settings,
    parts: [plate("p"), box("Used", "u"), box("Spare", "x")],
    arrangements: [
      { name: "Top", plate: "p", items: [{ part: "u", x: 0, y: 1, turn: 1 }] },
      { name: "Later", plate: null, items: [] },
    ],
  };
  const before = structuredClone(mine);
  const hash = await writeHash(sharedProject(mine), true);
  assert(isShared(hash) && isSharedProject(hash));
  const copy = await readHash(hash, colors);
  assert.deepEqual(mine, before);
  assert.deepEqual(
    copy.parts.map((p) => p.name),
    ["Drawer", "Used", "Spare"],
  );
  const [p, u] = copy.parts.map(({ id }) => id);
  assert.deepEqual(copy.arrangements, [
    { name: "Top", plate: p, items: [{ part: u, x: 0, y: 1, turn: 1 }] },
    { name: "Later", plate: null, items: [] },
  ]);
  assert.equal(copy.settings.height, settings.height);
  // The file offered for large projects opens too.
  const file = readFile(JSON.stringify(sharedProject(mine)), colors);
  assert.equal(file.parts.length, 3);
  const empty = { name: "Empty", parts: [], arrangements: [] };
  const link = await writeHash(sharedProject(empty), true);
  assert.deepEqual((await readHash(link, colors)).parts, []);
});

test("a project shared as a part or layout is refused", async () => {
  const two = { name: "Two", parts: [box("A", "a"), box("B", "b")] };
  const hash = await writeHash(
    sharedProject({ ...two, arrangements: [] }),
    true,
  );
  assert(!isSharedProject(await writeHash(sharedPart(box("A")))));
  await assert.rejects(readHash(hash.replace("=2.", "=1."), colors), damaged);
});

test("a project with more parts than a link can open gets no link", async () => {
  const parts = Array.from({ length: 502 }, (_, i) => box("Bin", "b" + i));
  const link = (list) =>
    writeHash(
      sharedProject({ name: "Many", parts: list, arrangements: [] }),
      true,
    );
  assert.equal(await link(parts), null);
  const most = await link(parts.slice(1));
  assert.equal((await readHash(most, colors)).parts.length, 501);
});
