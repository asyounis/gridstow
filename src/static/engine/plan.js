// Checks a design and works out what to print: how a baseplate splits into
// pieces that fit the printer, and the exact numbers for each box, riser and
// lid. Anything that can't be printed throws an error whose text is shown to
// the user.
//
// A plan lists `pieces`, each with a `spec`. The spec has everything solids.js
// needs to build the piece, and nothing else, so equal specs can share one
// shape.
import { pictures } from "./labelPictures.js";
import { largest, lipHeight, smallest, standard } from "./grid.js";
import { cover, fitsHalf, magnetHole } from "./magnets.js";
import { fits, outerSize, wallsOf } from "./walls.js";
import { changesBox, latchHeight, lidOf } from "./lid.js";
import { notchesOf } from "./notch.js";
import { tiltPlan } from "./tilt.js";

export function num(n, min, max) {
  if (!Number.isFinite(n) || n < min || n > max)
    throw Error(`Enter a value between ${min} and ${max}.`);
  return n;
}
// Designs without a grid size use the standard one.
export const pitchOf = ({ pitch = standard }) => num(pitch, smallest, largest);
export const range = (n) => Array.from({ length: n }, (_, i) => i);
// Compare lists by their first number that differs.
export const compare = (a, b) => {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
};

// Explore all seam combinations (at most 11 seams). Prefer fewer pieces.
function partition(count, first, last, capacity, data, limit) {
  const { tabs, strategy } = data,
    pitch = pitchOf(data.plate);
  let best;
  function search(remaining, spans, cost) {
    if (best && spans.length >= best.length) return;
    for (let n = Math.min(remaining, limit); n > 0; n--) {
      const width =
        n * pitch +
        (spans.length ? 0 : first) +
        (n === remaining ? last : tabs ? 3 : 0);
      if (width > capacity + 1e-8) continue;
      const next = [...spans, n],
        sum = cost + width ** 2;
      if (n !== remaining) {
        search(remaining - n, next, sum);
        continue;
      }
      const score = [
        next.length,
        ...(strategy === "balanced"
          ? [sum, ...next]
          : (strategy === "first" ? next : next.slice().reverse()).map(
              (x) => -x,
            )),
      ];
      if (!best || compare(score, best.score) < 0)
        best = { score, spans: next, length: next.length };
    }
  }
  search(count, [], 0);
  return best?.spans;
}
// Plan for the bed as it is and turned a quarter. The turned plan is used only
// if it needs fewer pieces.
function bedOptions(data, fit) {
  const bed = [num(data.bedX, 1, 2000), num(data.bedY, 1, 2000)],
    margin = num(data.margin, 0, 100);
  let best;
  for (const rotated of data.rotate ? [false, true] : [false]) {
    const [w, h] = rotated ? [bed[1], bed[0]] : bed;
    const option = fit(w - 2 * margin, h - 2 * margin, rotated);
    if (option && (!best || option.pieces.length < best.pieces.length))
      best = { ...option, rotated, bed };
  }
  return best;
}
// A plan with one piece, for parts that are never split.
export function single(data, spec) {
  const { w, h } = spec;
  const result = bedOptions(data, (x, y, rotate) =>
    w <= x && h <= y
      ? {
          columns: 1,
          rows: 1,
          pieces: [
            {
              x: 0,
              y: 0,
              row: 0,
              col: 0,
              size: rotate ? [h, w] : [w, h],
              height: h,
              spec,
            },
          ],
        }
      : null,
  );
  if (!result)
    throw Error(
      "This part needs a larger bed. Reduce its footprint or margin to print in one piece.",
    );
  return result;
}
// What every baseplate piece shares.
function common(data) {
  const style = data.style ?? (data.solid ? "solid" : "lightweight");
  if (!["solid", "lightweight", "ultralight"].includes(style))
    throw Error("Unknown baseplate style.");
  return {
    style,
    gap: num(data.clearance, 0.05, 0.5),
    magnets: magnetHole(data.magnets),
  };
}
// Split a baseplate. Columns and rows are split separately, so all seams run
// straight through the whole plate.
export function platePlan(data) {
  const { width, depth, left, right, back, front } = data.plate;
  const pitch = pitchOf(data.plate);
  for (const v of [left, right, back, front]) num(v, 0, pitch);
  for (const v of [data.maxX, data.maxY])
    if (!Number.isInteger(num(v, 1, 12))) throw Error("Use whole cells.");
  for (const v of [width, depth])
    if (!Number.isInteger(2 * num(v, 1, 12.5)))
      throw Error("Use whole or half cells.");
  const walls = wallsOf(data);
  if (walls) return trayPlan(data, walls);
  // A half cell at the end stays on the last piece, like the padding.
  function split(cells, first, last, bed, limit) {
    const whole = Math.floor(cells),
      rest = cells - whole;
    const end = last + rest * pitch;
    const spans = partition(whole, first, end, bed, data, limit);
    if (spans) spans[spans.length - 1] += rest;
    return spans;
  }
  const result = bedOptions(data, (wBed, hBed, rotate) => {
    const xs = split(width, left, right, wBed, data.maxX);
    const ys = split(depth, back, front, hBed, data.maxY);
    if (!xs || !ys) return;
    const columns = xs.length,
      rows = ys.length,
      tabs = !!data.tabs && columns * rows > 1;
    const pieces = [];
    let y = 0;
    ys.forEach((ny, row) => {
      let x = 0;
      const b = row ? 0 : back,
        south = row < rows - 1,
        h = pitch * ny + b + (south ? 0 : front);
      xs.forEach((nx, col) => {
        const l = col ? 0 : left,
          east = col < columns - 1,
          w = pitch * nx + l + (east ? 0 : right);
        const spec = {
          pitch,
          nx,
          ny,
          l,
          b,
          w,
          h,
          tabs,
          east,
          south,
          west: col > 0,
          north: row > 0,
          ...common(data),
        };
        const size = [w + (tabs && east ? 3 : 0), h + (tabs && south ? 3 : 0)];
        pieces.push({
          height: h,
          spec,
          x,
          y,
          row,
          col,
          size: rotate ? size.reverse() : size,
        });
        x += w;
      });
      y += h;
    });
    return { columns, rows, pieces };
  });
  if (!result)
    throw Error(
      "No whole-cell split fits. Increase the bed size, reduce the margin or turn off dovetails.",
    );
  return result;
}
// A loaded tray would come apart at a dovetail, so it prints in one piece.
function trayPlan(data, walls) {
  const { width: nx, depth: ny, left, right, back, front } = data.plate;
  const pitch = pitchOf(data.plate),
    w = nx * pitch + left + right,
    h = ny * pitch + back + front;
  if (!fits(walls.handles, w, h))
    throw Error(
      "This side is too short for a handle. Choose another side or none.",
    );
  const [widthMM, depthMM] = outerSize(w, h, walls);
  const spec = {
    pitch,
    nx,
    ny,
    l: left,
    b: back,
    w,
    h,
    tabs: false,
    ...common(data),
    walls,
  };
  const plan = bedOptions(data, (x, y, rotated) => {
    if (widthMM > x || depthMM > y) return;
    const size = rotated ? [depthMM, widthMM] : [widthMM, depthMM];
    const piece = { x: 0, y: 0, row: 0, col: 0, size, height: depthMM, spec };
    return { columns: 1, rows: 1, pieces: [piece] };
  });
  if (!plan)
    throw Error(
      `A tray prints in one piece, and this one is ${widthMM} × ${depthMM} mm. Use fewer cells or a larger bed.`,
    );
  return { ...plan, widthMM, depthMM };
}
// Two single cells that join with a dovetail, for testing the clearance.
export function sample(data) {
  const pitch = pitchOf(data.plate ?? {});
  const spec = {
    pitch,
    nx: 1,
    ny: 1,
    l: 0,
    b: 0,
    w: pitch,
    h: pitch,
    tabs: true,
    ...common(data),
  };
  return [
    { ...spec, east: true },
    { ...spec, west: true },
  ];
}
// The filament colors of a part, and how much of its top is in the band color.
// `top` is the part's full height.
export function colors(c, top) {
  const result = { bandMM: num(c.bandMM ?? 0, 0, +(top - 0.2).toFixed(3)) };
  if (result.bandMM && result.bandMM < 0.2)
    throw Error("The top band must be at least 0.2 mm high.");
  for (const key of ["bodyColor", "textColor", "bandColor"]) {
    const hex = c[key] ?? c.bodyColor ?? "#40af93";
    if (!/^#[a-f0-9]{6}$/i.test(hex))
      throw Error("Choose a valid filament color.");
    result[key] = hex.toUpperCase();
  }
  return result;
}
// Inner size of each compartment. Dividers are as thick as the walls.
export function compartment(box) {
  const { width, depth, wall, columns = 1, rows = 1 } = box,
    pitch = pitchOf(box);
  return [
    [width, columns],
    [depth, rows],
  ].map(([cells, n]) => (cells * pitch - 0.5 - (n + 1) * wall) / n);
}
// Width of each slot between parallel diagonal dividers, measured square to
// them. `angle` is in degrees from the front wall.
export function slotWidth({ w, h, wall, slots, angle }) {
  const a = (angle * Math.PI) / 180;
  const across = (w - 2 * wall) * Math.sin(a) + (h - 2 * wall) * Math.cos(a);
  return (across - (slots - 1) * wall) / slots;
}
export const boxSlot = (box) =>
  slotWidth({
    ...box,
    w: box.width * pitchOf(box) - 0.5,
    h: box.depth * pitchOf(box) - 0.5,
  });
// Check dividers that run diagonally through a box.
function diagonals(c, shelf) {
  const slots = num(c.slots, 2, 12),
    angle = num(c.angle, 15, 75),
    wall = num(c.wall, 0.8, 3);
  if (!Number.isInteger(slots))
    throw Error("Compartments must be a whole number.");
  if (!["left", "right"].includes(c.lean))
    throw Error("Dividers must lean left or right.");
  const width = boxSlot(c);
  if (width < 10)
    throw Error(
      "Compartments must be at least 10 mm wide. Use fewer dividers or a larger box.",
    );
  // The back corner compartment is a triangle. This is its length along the
  // side wall, and the shelf reaches 15 mm in from the back of the box.
  const corner = width / Math.cos((angle * Math.PI) / 180);
  if (shelf && corner + wall - 15 < 15)
    throw Error(
      "The label shelf would cover the back corner. Use fewer compartments, a larger box or no shelf.",
    );
  return { slots, angle, lean: c.lean };
}
// A holder with a sloped top is solid and as large as its holes need.
function slopedPlan(data) {
  const c = data.box,
    pitch = pitchOf(c);
  const size = tiltPlan(c.tilt, pitch);
  if (size.width > 12 || size.depth > 12 || size.bodyMM > 168)
    throw Error("This holder is too large. Use fewer or smaller holes.");
  return single(data, {
    kind: "box",
    pitch,
    foot: 1,
    nx: size.width,
    ny: size.depth,
    w: size.width * pitch - 0.5,
    h: size.depth * pitch - 0.5,
    height: size.bodyMM,
    stack: false,
    label: null,
    tilt: size,
    magnets: magnetHole(c.magnets),
    colors: c.bodyColor ? colors(c, size.bodyMM) : null,
  });
}
// Check a box and turn it into a plan, with its lid as a second piece.
export function boxPlan(data) {
  if (data.box.tilt) return slopedPlan(data);
  const c = data.box,
    pitch = pitchOf(c),
    foot = c.halfCells ? 0.5 : 1,
    nx = num(c.width, foot, 12),
    ny = num(c.depth, foot, 12);
  if (!Number.isInteger(nx / foot) || !Number.isInteger(ny / foot))
    throw Error(
      c.halfCells
        ? "Width and depth must be in steps of half a cell."
        : "Width and depth must be whole grid units.",
    );
  const height =
    c.bodyMM === undefined ? num(c.height, 2, 24) * 7 : num(c.bodyMM, 14, 168);
  const mode = c.labelMode ?? "engrave",
    stack = !!c.stackable;
  if (!["engrave", "raised", "blank"].includes(mode))
    throw Error("Unknown label style.");
  if (
    c.label != null &&
    (typeof c.label !== "string" ||
      c.label.length > 40 ||
      /\p{C}/u.test(c.label))
  )
    throw Error("Use up to 40 printable characters.");
  const label = c.label == null ? null : mode === "blank" ? "" : c.label.trim();
  // A blank shelf stays blank, for a sticker.
  const picture = (label != null && mode !== "blank" && c.picture) || null;
  if (picture && !Object.hasOwn(pictures, picture))
    throw Error("Choose a picture from the list.");
  const diagonal = c.diagonal ? diagonals(c, label != null) : null;
  // The columns and rows wait unused while the dividers are diagonal.
  const straight = diagonal ? { ...c, columns: 1, rows: 1 } : c;
  const columns = num(straight.columns ?? 1, 1, 12),
    rows = num(straight.rows ?? 1, 1, 12);
  const texts = label?.split("|").length ?? 1;
  if (columns > 1 && texts > 1 && texts !== columns)
    throw Error(`Use one label per column: ${columns} texts separated by |.`);
  if (!Number.isInteger(columns) || !Number.isInteger(rows))
    throw Error("Columns and rows must be whole numbers.");
  const [across, along] = compartment(straight);
  if ((columns > 1 && across < 10) || (rows > 1 && along < 10))
    throw Error(
      "Compartments must be at least 10 mm wide. Use fewer dividers or a larger box.",
    );
  // The shelf reaches 15 mm in from the back of the box.
  if (label != null && rows > 1 && along + num(c.wall, 0.8, 3) - 15 < 10)
    throw Error(
      "The label shelf would cover the back row. Use fewer rows, a deeper box or no shelf.",
    );
  if (label != null && ny < 1 && along + num(c.wall, 0.8, 3) - 15 < 8)
    throw Error(
      "The label shelf would nearly close this box. Use a deeper box or no shelf.",
    );
  const magnets = magnetHole(c.magnets);
  // The hole starts 8 mm from the cell edge and must stay inside the foot.
  if (magnets && foot < 1 && !fitsHalf(magnets, pitch))
    throw Error("Half-size feet on this grid are too small for these magnets.");
  const lid = lidOf(c);
  if (lid?.type === "snap" && stack && c.wall > 2)
    throw Error("A snap-on lid needs walls up to 2 mm on a box with a lip.");
  if (lid?.type === "latch" && height < latchHeight)
    throw Error(`A latch needs a box at least ${latchHeight} mm (3 U) high.`);
  const plan = single(data, {
    kind: "box",
    ...(lid && changesBox(lid) ? { lid } : {}),
    pitch,
    foot,
    nx,
    ny,
    w: nx * pitch - 0.5,
    h: ny * pitch - 0.5,
    height,
    wall: num(c.wall, 0.8, 3),
    floor: num(c.floor, 0.8, 3),
    stack,
    label,
    picture,
    mode,
    columns,
    rows,
    diagonal,
    scoop: !!c.scoop,
    notches: notchesOf(c),
    magnets,
    colors: c.bodyColor ? colors(c, height + (stack ? lipHeight : 0)) : null,
  });
  return lid ? withLid(plan, lid) : plan;
}
// The lid prints beside its box, as a second piece of the same footprint.
function withLid(plan, lid) {
  const [piece] = plan.pieces,
    { spec: box } = piece,
    { w, h } = box;
  const spec = {
    kind: "lid",
    w,
    h,
    lid,
    // Most lids have to clear whatever else reaches the rim.
    box:
      lid.seated && lid.type !== "snap"
        ? null
        : { ...box, lid: undefined, magnets: null, notches: [], colors: null },
    colors: box.colors && { ...box.colors, bandMM: 0 },
  };
  return {
    ...plan,
    columns: 2,
    widthMM: 2 * w,
    lid,
    pieces: [
      { ...piece, name: "Box" },
      { ...piece, name: "Lid", x: w, col: 1, spec },
    ],
  };
}
// Risers can be as low as one height unit. Magnets in the feet and under the
// bin on top need a closed layer between them.
export const lowest = 7;
// Check a riser, a hollow frame that lifts a bin.
export function riserPlan(data) {
  const c = data.riser,
    pitch = pitchOf(c),
    nx = num(c.width, 1, 12),
    ny = num(c.depth, 1, 12),
    height = num(c.bodyMM, lowest, 168),
    magnets = magnetHole(c.magnets);
  if (!Number.isInteger(nx) || !Number.isInteger(ny))
    throw Error("Width and depth must be whole grid units.");
  const least = magnets ? +(2 * magnets.depth + cover).toFixed(3) : 0;
  if (height < least)
    throw Error(
      `These magnet holes need a riser at least ${least} mm high. Raise it, or use thinner magnets.`,
    );
  return single(data, {
    kind: "riser",
    pitch,
    nx,
    ny,
    w: nx * pitch - 0.5,
    h: ny * pitch - 0.5,
    height,
    wall: num(c.wall, 0.8, 3),
    magnets,
    colors: c.bodyColor ? colors(c, height + lipHeight) : null,
  });
}
