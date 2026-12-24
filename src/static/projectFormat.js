// Reads projects and parts from storage, files and share links. All of these
// can hold anything, so nothing is used as it comes. Every value is checked and
// copied into a new object, and fields that aren't listed here are dropped.
//
// A value out of range rejects the whole file. The editors must therefore never
// save something this file would refuse. Saved fields can't be renamed either,
// and new ones need a default for older files.
import { magnetHole, measures } from "./engine/magnets.js";
import { pictures } from "./engine/labelPictures.js";
import { largest, longest, maxItems, smallest } from "./engine/grid.js";
import { lowest, pitchOf } from "./engine/plan.js";
import { gaps, lidTypes } from "./engine/lid.js";
import { notch } from "./engine/notch.js";
import { tilt } from "./engine/tilt.js";
import { handleSides, limits as wallLimits } from "./engine/walls.js";
import { shapes } from "./shapes.js";
import { maxNodes } from "./engine/relief.js";

// Trays with deep pockets used to be saved up to one unit too tall, along with
// their band. Those open at the tallest size allowed.
const tooTall = 175;

function readMagnets(m, check) {
  let values;
  try {
    values = measures(m);
    magnetHole(m);
  } catch {
    check(false);
  }
  const { size } = m;
  return size === "other" ? { size, ...values } : { size };
}

// Printer fields hold what was typed or ticked in the form. Drop anything else.
const readPrint = (print) =>
  Object.fromEntries(
    Object.entries(print).filter(
      ([, value]) =>
        typeof value === "boolean" ||
        (typeof value === "string" && value.length <= 64),
    ),
  );

// Rebuild from known fields. Imported JSON must never supply markup to the SVG editor.
export function readProject(data, colors) {
  function check(ok) {
    if (!ok) throw Error("Invalid or unsupported Grid Stow project.");
  }
  function number(n, min = -100000, max = 100000) {
    check(Number.isFinite(n) && n >= min && n <= max);
    return n;
  }
  function choice(value, values) {
    check(values.includes(value));
    return value;
  }
  const bool = (v) => choice(v, [true, false]);
  const text = (v) => {
    check(typeof v === "string" && v.length <= 1024);
    return v;
  };
  const point = (p) => {
    check(Array.isArray(p) && p.length === 2);
    return p.map((v) => number(v));
  };
  const holes = (n) => {
    check(Number.isInteger(n));
    return number(n, 1, 20);
  };
  const cell = (n) => {
    check(Number.isInteger(n));
    return number(n, 1, 12);
  };
  // Null means no magnets. Files saved before magnets existed have no entry.
  function magnets(m) {
    if (m === undefined) return {};
    if (m === null) return { magnets: null };
    return { magnets: readMagnets(m, check) };
  }
  const notchSides = (list) => {
    check(Array.isArray(list) && list.length <= 4);
    return notch.sides.filter((side) =>
      list.map((name) => choice(name, notch.sides)).includes(side),
    );
  };
  const lid = ({ type, gap }) => ({
    type: choice(type, Object.keys(lidTypes)),
    gap: number(gap, gaps.min, gaps.max),
  });
  const sloped = ({ depth, rows }) => {
    const list = (value, most) => {
      check(Array.isArray(value) && value.length && value.length <= most);
      return value;
    };
    return {
      depth: number(depth, tilt.depth.min, tilt.depth.max),
      rows: list(rows, tilt.rows).map((row) =>
        list(row, tilt.holes).map((hole) => ({
          shape: choice(hole.shape, tilt.shapes),
          width: number(hole.width, tilt.width.min, tilt.width.max),
          ...(hole.text === undefined
            ? {}
            : { text: text(hole.text).slice(0, tilt.text) }),
        })),
      ),
    };
  };
  // Null means a plain plate. Files saved before trays existed have no entry.
  function walls(value) {
    if (value === undefined) return {};
    if (value === null) return { walls: null };
    const { height, thickness, handles } = value;
    return {
      walls: {
        height: number(height, ...wallLimits.height),
        thickness: number(thickness, ...wallLimits.thickness),
        handles: choice(handles, handleSides),
      },
    };
  }
  // Whether the part keeps its own value instead of the project's.
  const own = (key) => (d[key] === undefined ? {} : { [key]: bool(d[key]) });
  check(data?.version === 1 && data.design && data.print);
  const { type, name, design: d, print } = data;
  check(text(name).trim() && name.length <= 80);
  choice(type, ["Baseplate", "Box", "Riser", "Cutout"]);
  const unit = choice(data.unit, [
    "mm",
    "cm",
    "m",
    "in",
    "ft",
    ...(type === "Baseplate" ? [] : ["U"]),
  ]);
  const project = { version: 1, name, type, unit, print: readPrint(print) };
  const pitch =
    d.pitch === undefined ? {} : { pitch: number(d.pitch, smallest, largest) };
  if (type === "Baseplate") {
    const dimensions = point(d.dimensions);
    dimensions.forEach((n) =>
      number(n, pitchOf(pitch), longest(pitchOf(pitch))),
    );
    project.design = {
      dimensions,
      custom: bool(d.custom),
      // Plates saved before half cells existed have no entry.
      ...(bool(d.halfCells ?? false) ? { halfCells: true } : {}),
      alignX: choice(d.alignX, [0, 1, 2]),
      alignY: choice(d.alignY, [0, 1, 2]),
      style: choice(d.style, ["solid", "lightweight", "ultralight"]),
      color: choice(d.color, colors),
      ...walls(d.walls),
      ...magnets(d.magnets),
      ...own("ownMagnets"),
      ...pitch,
    };
    return project;
  }
  if (type === "Riser") {
    project.design = {
      width: cell(d.width),
      depth: cell(d.depth),
      bodyMM: number(d.bodyMM, lowest, 168),
      binMM: number(d.binMM, 14, 168),
      wall: number(d.wall, 0.8, 3),
      bodyColor: choice(d.bodyColor, colors),
      ...magnets(d.magnets),
      ...own("ownMagnets"),
      ...own("ownHeight"),
      ...(d.freeMM == null ? {} : { freeMM: number(d.freeMM, lowest, 168) }),
      ...pitch,
    };
    return project;
  }
  const design = (project.design = {
    bodyColor: choice(d.bodyColor, colors),
    textColor: choice(d.textColor, colors),
    bandColor: choice(d.bandColor, colors),
    bandMM:
      type === "Box"
        ? number(d.bandMM, 0, 172)
        : Math.min(172, number(d.bandMM, 0, tooTall + 4)),
    wall: number(d.wall, 0, 10),
    floor: number(d.floor, 0, 168),
    ...magnets(d.magnets),
    ...own("ownMagnets"),
    ...pitch,
  });
  if (type === "Box") {
    // Boxes saved before half sizes existed have no entry.
    const halfCells = bool(d.halfCells ?? false);
    const size = (n) => {
      if (!halfCells) return cell(n);
      check(Number.isInteger(n * 2));
      return number(n, 0.5, 12);
    };
    Object.assign(design, {
      width: size(d.width),
      depth: size(d.depth),
      halfCells,
      bodyMM: number(d.bodyMM, 14, 168),
      ...own("ownHeight"),
      ...(d.freeMM == null ? {} : { freeMM: number(d.freeMM, 14, 168) }),
      stackable: bool(d.stackable),
      label: d.label === null ? null : text(d.label),
      // Boxes saved before label pictures existed have no entry.
      ...(d.picture === undefined
        ? {}
        : { picture: choice(d.picture, [null, ...Object.keys(pictures)]) }),
      labelMode: choice(d.labelMode, ["blank", "engrave", "raised"]),
      // Boxes saved before dividers existed have one plain compartment.
      columns: cell(d.columns ?? 1),
      rows: cell(d.rows ?? 1),
      scoop: bool(d.scoop ?? false),
      // Boxes saved before lids existed have no entry.
      ...(d.lid === undefined
        ? {}
        : { lid: d.lid === null ? null : lid(d.lid) }),
      // Boxes saved before diagonal dividers existed have straight ones.
      diagonal: bool(d.diagonal ?? false),
      slots: number(cell(d.slots ?? 3), 2),
      angle: number(d.angle ?? 45, 15, 75),
      lean: choice(d.lean ?? "right", ["left", "right"]),
      // Boxes saved before finger cutouts existed have whole walls.
      notchSides: notchSides(d.notchSides ?? []),
      notchWidth: number(d.notchWidth ?? 25, notch.width.min, notch.width.max),
      notchDepth: number(d.notchDepth ?? 20, notch.depth.min, notch.depth.max),
      ...(d.tilt == null ? {} : { tilt: sloped(d.tilt) }),
    });
    return project;
  }
  check(
    Array.isArray(d.items) &&
      d.items.length <= 64 &&
      Array.isArray(d.labels) &&
      d.labels.length <= 32,
  );
  Object.assign(design, {
    insert: bool(d.insert),
    lip: bool(d.lip),
    fit: number(d.fit),
    spacing: number(d.spacing),
  });
  if (d.bodyMM != null)
    design.bodyMM = Math.min(168, number(d.bodyMM, 1, tooTall));
  if (d.wasPitch != null)
    design.wasPitch = number(d.wasPitch, smallest, largest);
  if (d.baseMM != null) design.baseMM = number(d.baseMM, 14, 168);
  if (d.frame)
    design.frame = { cols: cell(d.frame.cols), rows: cell(d.frame.rows) };
  function relief(r) {
    check(Number.isInteger(r.cols) && Number.isInteger(r.rows));
    const nodes = number(r.cols, 2, 1000) * number(r.rows, 2, 1000);
    check(
      nodes <= maxNodes &&
        typeof r.data === "string" &&
        r.data.length === 4 * Math.ceil((2 * nodes) / 3) &&
        /^[A-Za-z0-9+/]+={0,2}$/.test(r.data),
    );
    return {
      cols: r.cols,
      rows: r.rows,
      // Resizing a tiny object scales its map far beyond the size sampled.
      cell: number(r.cell, 0.001, 1000),
      x: number(r.x),
      y: number(r.y),
      height: number(r.height, 0, 1e6),
      data: r.data,
    };
  }
  const groupNumber = (n) => {
    check(Number.isInteger(n));
    return number(n, 1, 64);
  };
  design.items = d.items.map((o) => {
    check(Array.isArray(o.points) && o.points.length >= 3);
    return {
      points: o.points.map(point),
      name: text(o.name),
      ...(o.relief ? { relief: relief(o.relief) } : {}),
      ...(o.shape == null
        ? {}
        : { shape: choice(o.shape, Object.keys(shapes)) }),
      ...(o.grid == null
        ? {}
        : {
            grid: {
              columns: holes(o.grid.columns),
              rows: holes(o.grid.rows),
              wall: number(o.grid.wall, 0.8, 50),
            },
          }),
      ...(o.group == null ? {} : { group: groupNumber(o.group) }),
      finger: choice(o.finger, ["off", "manual", "auto"]),
      ...Object.fromEntries(
        [
          "x",
          "y",
          "depth",
          "gap",
          "angle",
          "diameter",
          "fingerDepth",
          "fx",
          "fy",
        ].map((k) => [k, number(o[k])]),
      ),
    };
  });
  design.labels = d.labels.map((l) => ({
    text: text(l.text),
    size: number(l.size),
    angle: number(l.angle),
    style: choice(l.style, ["flush", "engraved", "extruded"]),
    ...(l.x == null ? {} : { x: number(l.x), y: number(l.y) }),
  }));
  return project;
}

function invalid() {
  throw Error("Invalid or unsupported Grid Stow project.");
}
const named = (name) =>
  typeof name === "string" && !!name.trim() && name.length <= 80;

// Projects saved before project settings existed have no entry.
function readSettings(data) {
  if (data === undefined) return {};
  const check = (ok) => ok || invalid();
  const { magnets, height, pitch } = data ?? {};
  check(
    height === null ||
      (Number.isFinite(height) && height >= 14 && height <= 168),
  );
  check(
    pitch === undefined ||
      (Number.isFinite(pitch) && pitch >= smallest && pitch <= largest),
  );
  return {
    settings: {
      magnets: magnets === null ? null : readMagnets(magnets, check),
      height,
      ...(pitch === undefined ? {} : { pitch }),
    },
  };
}

// Arrangements refer to parts by id. Files saved before ids existed get new ones.
function readParts(list, colors) {
  const ids = new Set();
  return list.map((data) => {
    const part = readProject(data, colors);
    const id = data.id ?? crypto.randomUUID();
    if (typeof id !== "string" || !id || id.length > 64 || ids.has(id))
      invalid();
    ids.add(id);
    return { ...part, id };
  });
}
function readArrangement(data, ids) {
  const { name, plate, items } = data ?? {};
  if (
    !named(name) ||
    (plate !== null && !ids.has(plate)) ||
    !Array.isArray(items) ||
    items.length > maxItems
  )
    invalid();
  const whole = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;
  const half = (n, max) => whole(n * 2, max * 2);
  return {
    name,
    plate,
    items: items.map((item) => {
      const { part, x, y, turn } = item ?? {};
      if (!ids.has(part) || !half(x, 12) || !half(y, 12) || !whole(turn, 3))
        invalid();
      return { part, x, y, turn };
    }),
  };
}

// Explain what is wrong with a chosen file instead of showing a parser error.
export function readFile(text, colors) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    // Reported below, together with JSON files from other apps.
  }
  if (!Number.isInteger(data?.version) || !(data.parts || data.design))
    throw Error(
      "That isn't a Grid Stow save file. Choose a file ending in .gridstow.",
    );
  if (data.version > 2)
    throw Error(
      "This file was saved by a newer version of Grid Stow. Reload the page and try again.",
    );
  try {
    return readCollection(data, colors);
  } catch {
    throw Error("This save file is damaged and can't be opened.");
  }
}

// Version 1 files contain a single part, including its printer settings.
export function readCollection(data, colors) {
  if (data?.version === 1) {
    const parts = readParts([data], colors);
    return { version: 2, name: parts[0].name, parts, arrangements: [] };
  }
  const { version, name, parts: list, arrangements = [] } = data ?? {};
  if (
    version !== 2 ||
    !named(name) ||
    !Array.isArray(list) ||
    !Array.isArray(arrangements)
  )
    invalid();
  const parts = readParts(list, colors);
  const ids = new Set(parts.map((part) => part.id));
  const settings = readSettings(data.settings);
  // Parts on different grids would never fit together.
  if (
    parts.some(
      ({ design }) => pitchOf(design) !== pitchOf(settings.settings ?? {}),
    )
  )
    invalid();
  return {
    version: 2,
    name,
    ...settings,
    parts,
    arrangements: arrangements.map((a) => readArrangement(a, ids)),
  };
}
