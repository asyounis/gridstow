import { test } from "node:test";
import assert from "node:assert/strict";
import {
  readProject,
  readCollection,
  readFile,
} from "../src/static/projectFormat.js";

const colors = ["#FFFFFF", "#000000"];
const invalid = /Invalid or unsupported Grid Stow project/;
const print = { bedX: "256", tabs: true };
const shared = {
  bodyColor: "#FFFFFF",
  textColor: "#000000",
  bandColor: "#000000",
  bandMM: 0,
  wall: 1.2,
  floor: 1.2,
};
const plate = () => ({
  version: 1,
  name: "Plate",
  type: "Baseplate",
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
const box = () => ({
  version: 1,
  name: "Box",
  type: "Box",
  unit: "U",
  print,
  design: {
    ...shared,
    width: 3,
    depth: 2,
    halfCells: false,
    bodyMM: 42,
    stackable: true,
    label: null,
    labelMode: "blank",
    columns: 3,
    rows: 2,
    scoop: true,
    diagonal: true,
    slots: 4,
    angle: 60,
    lean: "left",
    notchSides: ["front", "right"],
    notchWidth: 40,
    notchDepth: 12,
  },
});
const cutout = () => ({
  version: 1,
  name: "Cutout",
  type: "Cutout",
  unit: "in",
  print,
  design: {
    ...shared,
    insert: false,
    lip: true,
    fit: 0.3,
    spacing: 2,
    bodyMM: 30,
    frame: { cols: 3, rows: 2 },
    items: [
      {
        points: [
          [0, 0],
          [10, 0],
          [0, 10],
        ],
        name: "Pliers",
        finger: "auto",
        x: 1,
        y: 2,
        depth: 10,
        gap: 0.5,
        angle: 45,
        diameter: 20,
        fingerDepth: 8,
        fx: 0,
        fy: 0,
      },
    ],
    labels: [
      { text: "A", size: 5, angle: 0, style: "flush" },
      { text: "B", size: 5, angle: 90, style: "engraved", x: 4, y: 6 },
    ],
  },
});
const rejects = (make, change) => {
  const part = make();
  change(part);
  assert.throws(
    () => readProject(part, colors),
    invalid,
    `accepted after ${change}`,
  );
};

test("every part type survives saving and loading", () => {
  const file = {
    version: 2,
    name: "Drawer",
    parts: [
      { ...plate(), id: "a" },
      { ...box(), id: "b" },
      { ...cutout(), id: "c" },
    ],
    arrangements: [],
  };
  assert.deepEqual(
    readCollection(JSON.parse(JSON.stringify(file)), colors),
    file,
  );
});
test("version 1 files open as a project with one part", () => {
  const project = readCollection(box(), colors);
  const [{ id }] = project.parts;
  assert.ok(id);
  assert.deepEqual(project, {
    version: 2,
    name: "Box",
    parts: [{ ...box(), id }],
    arrangements: [],
  });
});
test("unreadable project files are refused", () => {
  const good = { version: 2, name: "Drawer", parts: [], arrangements: [] };
  assert.deepEqual(readCollection(good, colors), good);
  for (const data of [
    null,
    undefined,
    [],
    "text",
    {},
    { ...good, version: 3 },
    { ...good, name: " " },
    { ...good, name: 5 },
    { ...good, name: "x".repeat(81) },
    { ...good, parts: null },
    { ...good, parts: [null] },
    { ...good, arrangements: {} },
    { ...good, arrangements: [null] },
    { ...good, parts: [box(), { ...box(), version: 2 }] },
  ])
    assert.throws(() => readCollection(data, colors), invalid);
});
test("unknown fields are dropped from imported parts", () => {
  const part = cutout();
  part.extra = part.design.extra = "<script>";
  part.design.items[0].markup = "<script>";
  part.design.labels[0].markup = "<script>";
  part.design.frame.markup = "<script>";
  assert.deepEqual(readProject(part, colors), cutout());
});
test("common and baseplate fields are validated", () => {
  for (const change of [
    (p) => (p.name = ""),
    (p) => (p.name = "x".repeat(81)),
    (p) => (p.type = "Lid"),
    (p) => (p.unit = "U"),
    (p) => delete p.print,
    (p) => delete p.design,
    (p) => (p.design.dimensions = [210]),
    (p) => (p.design.dimensions = [41, 42]),
    (p) => (p.design.dimensions = [42, 547]),
    (p) => (p.design.dimensions = ["210", 168]),
    (p) => (p.design.custom = 1),
    (p) => (p.design.alignX = 3),
    (p) => (p.design.style = "heavy"),
    (p) => (p.design.color = "red"),
  ])
    rejects(plate, change);
});
test("box fields are validated", () => {
  for (const change of [
    (p) => (p.design.width = 0),
    (p) => (p.design.width = 2.5),
    (p) => (p.design.depth = 13),
    (p) => (p.design.bodyMM = 13),
    (p) => (p.design.bodyMM = 169),
    (p) => (p.design.stackable = "yes"),
    (p) => (p.design.label = 5),
    (p) => (p.design.label = "x".repeat(1025)),
    (p) => (p.design.labelMode = "neon"),
    (p) => (p.design.columns = 0),
    (p) => (p.design.rows = 1.5),
    (p) => (p.design.scoop = "yes"),
    (p) => (p.design.diagonal = 1),
    (p) => (p.design.slots = 1),
    (p) => (p.design.slots = 2.5),
    (p) => (p.design.angle = 80),
    (p) => (p.design.lean = "up"),
    (p) => (p.design.notchSides = "front"),
    (p) => (p.design.notchSides = ["top"]),
    (p) => (p.design.notchWidth = 5),
    (p) => (p.design.notchDepth = 500),
    (p) => (p.design.wall = NaN),
    (p) => (p.design.bandColor = "#123456"),
  ])
    rejects(box, change);
});
test("boxes saved before dividers existed open with one compartment", () => {
  const old = box();
  for (const key of ["columns", "rows", "scoop"]) delete old.design[key];
  const { columns, rows, scoop } = readProject(old, colors).design;
  assert.deepEqual(
    { columns, rows, scoop },
    { columns: 1, rows: 1, scoop: false },
  );
});
test("boxes saved before finger cutouts existed keep whole walls", () => {
  const old = box();
  for (const key of ["notchSides", "notchWidth", "notchDepth"])
    delete old.design[key];
  const { notchSides, notchWidth, notchDepth } = readProject(
    old,
    colors,
  ).design;
  assert.deepEqual([notchSides, notchWidth, notchDepth], [[], 25, 20]);
});
test("boxes saved before diagonal dividers existed keep straight ones", () => {
  const old = box();
  for (const key of ["diagonal", "slots", "angle", "lean"])
    delete old.design[key];
  const { columns, diagonal, slots, angle, lean } = readProject(
    old,
    colors,
  ).design;
  assert.deepEqual(
    { columns, diagonal, slots, angle, lean },
    { columns: 3, diagonal: false, slots: 3, angle: 45, lean: "right" },
  );
});
test("cutout objects and labels are validated", () => {
  for (const change of [
    (p) => (p.design.items = {}),
    (p) => (p.design.items = Array(65).fill(p.design.items[0])),
    (p) => (p.design.labels = Array(33).fill(p.design.labels[0])),
    (p) => p.design.items[0].points.pop(),
    (p) => (p.design.items[0].points[0] = [1, 2, 3]),
    (p) => (p.design.items[0].points[0] = ["<svg>", 0]),
    (p) => (p.design.items[0].x = "1"),
    (p) => delete p.design.items[0].depth,
    (p) => (p.design.items[0].finger = "both"),
    (p) => (p.design.frame.cols = 13),
    (p) => (p.design.labels[0].style = "neon"),
    (p) => (p.design.labels[1].y = null),
  ])
    rejects(cutout, change);
});
test("automatic height, frame and label position stay unset", () => {
  const part = cutout();
  delete part.design.bodyMM;
  part.design.frame = null;
  const { design } = readProject(part, colors);
  assert.ok(!("bodyMM" in design) && !("frame" in design));
  assert.ok(!("x" in design.labels[0]));
});

test("save files load, and unusable files say what is wrong", () => {
  const project = {
    version: 2,
    name: "Drawer",
    parts: [
      { ...plate(), id: "a" },
      { ...box(), id: "b" },
    ],
  };
  const read = (data) => readFile(JSON.stringify(data), colors);
  assert.deepEqual(read(project), readCollection(project, colors));
  assert.equal(read(plate()).parts.length, 1);
  assert.deepEqual(read({ ...project, parts: [] }).parts, []);
  for (const text of ["", "hello", "null", "[]", "{}", '{"version":1}'])
    assert.throws(() => readFile(text, colors), /isn't a Grid Stow save file/);
  assert.throws(() => read({ ...project, version: 3 }), /newer version/);
  assert.throws(() => read({ ...project, parts: [null] }), /damaged/);
  assert.throws(
    () => read({ ...project, parts: [{ ...box(), design: {} }] }),
    /damaged/,
  );
});
test("designs at the size limits can be reopened", () => {
  const part = cutout();
  part.name = "x".repeat(80);
  part.design.items = Array(64).fill(part.design.items[0]);
  part.design.labels = Array(32).fill(part.design.labels[1]);
  assert.deepEqual(readProject(part, colors), part);
  const large = plate();
  large.design.dimensions = [42, 545.999];
  assert.deepEqual(readProject(large, colors), large);
  large.design.dimensions = [42, 546];
  assert.throws(() => readProject(large, colors), invalid);
  const open = box();
  open.design.notchSides = ["front", "back", "left", "right"];
  const { notchSides } = readProject(open, colors).design;
  assert.deepEqual([...notchSides].sort(), ["back", "front", "left", "right"]);
  for (const [height, pitch] of [
    [14, 30],
    [168, 60],
  ]) {
    const part = { ...box(), id: "a" };
    Object.assign(part.design, { bodyMM: height, pitch });
    const settings = { magnets: null, height, pitch };
    const project = { version: 2, name: "Limits", settings, parts: [part] };
    const copy = readCollection(project, colors);
    assert.deepEqual(copy.settings, settings);
    assert.equal(copy.parts[0].design.pitch, pitch);
    assert.equal(copy.parts[0].design.bodyMM, height);
  }
  const item = { part: "a", x: 11, y: 11, turn: 3 };
  const file = {
    version: 2,
    name: "x".repeat(80),
    parts: [{ ...plate(), id: "a" }],
    arrangements: [
      { name: "x".repeat(80), plate: "a", items: Array(500).fill(item) },
    ],
  };
  assert.deepEqual(readCollection(file, colors), file);
  file.arrangements[0].items.push(item);
  assert.throws(() => readCollection(file, colors), invalid);
});
test("damaged part ids are refused", () => {
  for (const id of ["", 5, {}, "x".repeat(65)])
    assert.throws(
      () =>
        readCollection(
          { version: 2, name: "Drawer", parts: [{ ...plate(), id }] },
          colors,
        ),
      invalid,
    );
});
