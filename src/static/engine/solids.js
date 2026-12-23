// Builds every 3D shape as a watertight solid with Manifold: baseplates, boxes,
// lids, risers, cutout trays and the fit test.
//
// All sizes are millimeters. A solid starts at x = 0, y = 0, with x to the
// right, y to the back and z up from the bed. plan.js has already checked the
// numbers, so the specs that arrive here can be built as they are.
//
// Most shapes are stacks of rounded rectangles. `ring` draws one at a height,
// and `loft` joins rings into a solid. The number pairs and triples below are
// those cross sections: how far each ring is inset or how wide it is, its
// corner radius and its height.
import init from "manifold-3d";
import font from "three/examples/fonts/helvetiker_bold.typeface.json" with { type: "json" };
import {
  arm,
  fitsHalf,
  holeOffset,
  holesAlong,
  ledge,
  openingArms,
  plateBase,
} from "./magnets.js";
import { pictures, pictureWidth } from "./labelPictures.js";
import { hinge, plug } from "./lid.js";
import { notch, scoopRadius } from "./notch.js";
import { slotWidth, range } from "./plan.js";
import { feetHeight, lipHeight, standard } from "./grid.js";
import { floorMesh } from "./relief.js";
import { trayHandles, margins, section as wallSection } from "./walls.js";
const wasm = await init();
wasm.setup();
const { Manifold: M, CrossSection, Mesh } = wasm;

// Manifold handles live outside JS garbage collection. All construction runs
// synchronously inside one scope. Only copied arrays leave it.
const handles = [];
export function scoped(fn) {
  const start = handles.length;
  try {
    return fn();
  } finally {
    while (handles.length > start) handles.pop().delete();
  }
}
function keep(handle) {
  handles.push(handle);
  return handle;
}
// The smallest solid without dents around a set of points. Between two flat
// outlines it makes a straight-sided or tapered block.
const hull = (points) => keep(M.hull(points));
const union = (parts) => keep(M.union(parts));
const subtract = (base, tools) =>
  tools.length ? keep(M.difference([base, ...tools])) : base;
const move = (s, ...xyz) => keep(s.translate(xyz));
const extrude = (s, h) => keep(s.extrude(h));
const section = (paths) => keep(new CrossSection(paths, "NonZero"));
// Join each ring to the next one. A hull has no dents, so a shape that narrows
// and widens again needs one hull per step.
const loft = (rings) =>
  union(rings.slice(1).map((ring, i) => hull([...rings[i], ...ring])));
// A rounded rectangle w × h at height z, as points around its center. `square`
// turns off the rounding per corner: back right, back left, front left, front
// right.
function ring(w, h, r, z, cx = 0, cy = 0, square = []) {
  return [
    [1, 1],
    [-1, 1],
    [-1, -1],
    [1, -1],
  ].flatMap(([x, y], i) => {
    const radius = square[i] ? 0 : r;
    return range(radius ? 9 : 1).map((j) => {
      const a = ((i + j / 8) * Math.PI) / 2;
      return [
        cx + x * (w / 2 - radius) + radius * Math.cos(a),
        cy + y * (h / 2 - radius) + radius * Math.sin(a),
        z,
      ];
    });
  });
}
// One cell's four magnet holes, centered on the cell.
function magnetHoles({ diameter }, bottom, top, pitch) {
  const offset = holeOffset(pitch);
  const hole = keep(
    M.cylinder(top - bottom, diameter / 2, diameter / 2, 48, false),
  );
  return union(
    [-offset, offset].flatMap((x) =>
      [-offset, offset].map((y) => move(hole, x, y, bottom)),
    ),
  );
}
// The dovetail that locks two baseplate pieces together, pointing right from
// the edge of a piece. It gets wider toward its end, so pieces can only be
// lifted apart. `gap` makes the matching slot: larger all around, open below
// and a little taller, with a wider bottom edge for the first layer, which
// prints slightly too wide. Without a gap it is the tab itself.
function joint(gap) {
  // The sides slant 1 mm per 2 mm, so moving the slanted edge out by `offset`
  // widens the neck by offset × √(1 + 0.5²).
  function profile(offset, z) {
    const neck = 3.5 + offset * Math.hypot(1, 0.5),
      end = 3 + offset;
    return [
      [-0.5, -1],
      [end, -1],
      [end, 1],
      [-0.5, 1],
    ].map(([x, sign]) => [x, sign * (neck + x / 2), z]);
  }
  if (!gap) return hull([...profile(0, 0), ...profile(0, 2)]);
  return union([
    hull([...profile(gap, -1), ...profile(gap, 2.4)]),
    hull([...profile(gap + 0.25, 0), ...profile(gap, 0.25)]),
  ]);
}
// One printed piece of a baseplate: a slab with a socket cut out for every
// cell. `l` and `b` are the padding on the left and back, and east, west, north
// and south say which sides join another piece.
function plate({
  pitch = standard,
  nx,
  ny,
  w,
  h,
  l,
  b,
  east,
  west,
  north,
  south,
  tabs,
  gap,
  style,
  magnets,
  walls,
}) {
  const solid = style === "solid",
    base = plateBase(style, magnets, tabs);
  // Corners stay square where another piece continues.
  const outline = ring(w, h, 4, 0, w / 2, h / 2, [
    east || north,
    west || north,
    west || south,
    east || south,
  ]).map(([x, y]) => [x, y]);
  const blocks = [
    extrude(section([outline]), base + (style === "ultralight" ? 2.2 : 5)),
  ];
  const top = base + ledge;
  // A hole through the floor of a cell, to save plastic.
  const opening = ([a, b], [c, d]) => {
    const w = b - a,
      h = d - c,
      r = Math.min(2, w / 2, h / 2),
      center = [(a + b) / 2, -(c + d) / 2];
    return hull([
      ...ring(w, h, r, -1, ...center),
      ...ring(w, h, r, base + 1, ...center),
    ]);
  };
  // Everything cut from one cell, from its back left corner. The profile is the
  // same for every size. Only the straight sides change.
  //
  // The socket mirrors a foot: a 45° slope, a straight part and another 45°
  // slope. Each ring is [how much smaller than the cell, corner radius, height].
  function cell(across, along) {
    const tools = [
      loft(
        [
          [5.7, 1.15, 0.35],
          [4.3, 1.85, 1.05],
          [4.3, 1.85, 2.85],
          [0.2, 3.9, 5],
          [0.2, 3.9, 6],
        ].map(([s, r, z]) =>
          ring(across - s, along - s, r, z + base, across / 2, -along / 2),
        ),
      ),
    ];
    const half = Math.min(across, along) < pitch;
    const holes = magnets && (!half || fitsHalf(magnets, pitch));
    if (holes) {
      const radius = magnets.diameter / 2,
        bottom = top - magnets.depth;
      const hole = keep(
        M.cylinder(top + 1 - bottom, radius, radius, 48, false),
      );
      for (const x of holesAlong(across, pitch))
        for (const y of holesAlong(along, pitch))
          tools.push(move(hole, x, -y, bottom));
    }
    if (!solid && holes)
      tools.push(
        ...openingArms(magnets, across, along, pitch).map((arm) =>
          opening(...arm),
        ),
      );
    else if (!solid) tools.push(opening([5, across - 5], [5, along - 5]));
    return union(tools);
  }
  // Where each cell starts, and its size. The last one can be a half cell.
  const sizes = (n) =>
    range(Math.ceil(n)).map((i) => [i * pitch, pitch * Math.min(1, n - i)]);
  const columns = sizes(nx),
    rows = sizes(ny);
  // Cells of one size are identical, so cut each size once and move copies.
  const cells = new Map();
  const cuts = columns.flatMap(([x, across]) =>
    rows.map(([y, along]) => {
      const key = across + "," + along;
      if (!cells.has(key)) cells.set(key, cell(across, along));
      return move(cells.get(key), l + x, h - b - y, 0);
    }),
  );
  const xs = columns.map(([x, across]) => l + x + across / 2),
    ys = rows.map(([y, along]) => h - b - y - along / 2);
  if (tabs) {
    const male = joint(0),
      female = joint(gap);
    for (const y of ys) {
      if (east) blocks.push(move(male, w, y, 0));
      if (west) cuts.push(move(female, 0, y, 0));
    }
    for (const x of xs) {
      if (south) blocks.push(move(keep(male.rotate([0, 0, -90])), x, 0, 0));
      if (north) cuts.push(move(keep(female.rotate([0, 0, -90])), x, h, 0));
    }
  }
  const body = subtract(union(blocks), cuts);
  if (!walls) return body;
  // Start at zero like every other part.
  const [x, y] = margins(walls);
  return move(union([body, ...trayWalls(walls, w, h, base)]), x, y, 0);
}
// Walls and handles around a plate that has its corner at zero.
function trayWalls(walls, w, h, base) {
  const outline = ([margin]) =>
    section([
      ring(w + 2 * margin, h + 2 * margin, 4 + margin, 0, w / 2, h / 2).map(
        ([x, y]) => [x, y],
      ),
    ]);
  const profile = wallSection(walls, -base);
  const [, [, rim], inside, outside] = profile;
  // The lower part overlaps the plate a little, so the two become one.
  const lower = keep(outline(outside).subtract(outline([-0.05])));
  const upper = keep(outline(outside).subtract(outline(inside)));
  const added = [
    extrude(lower, base + rim),
    move(extrude(upper, inside[1] - rim + 0.1), 0, 0, base + rim - 0.1),
  ];
  const place = (points) =>
    hull(points.map(([x, y, z]) => [x + w / 2, y + h / 2, z + base]));
  for (const { body, hole } of trayHandles(walls, w, h))
    added.push(subtract(union(body.map(place)), hole.map(place)));
  return added;
}

// Turn text into a flat shape, centered on zero. `size` sets the height in
// millimeters. Without it, the text is as large as `available` width allows.
// The font stores each letter as commands: m starts an outline, l is a straight
// line, and q is a curve with one control point, drawn here in six straight
// steps.
export function lettering(text, { size, available }) {
  let x = 0;
  const paths = [];
  for (const letter of text) {
    const glyph = Object.hasOwn(font.glyphs, letter) && font.glyphs[letter];
    if (!glyph) throw Error("Unsupported label character: " + letter);
    const tokens = glyph.o?.trim().split(/\s+/) ?? [];
    let i = 0;
    const point = () => [x + Number(tokens[i++]), Number(tokens[i++])];
    while (i < tokens.length) {
      const op = tokens[i++],
        end = point();
      if (op === "m") paths.push([end]);
      else if (op === "l") paths.at(-1).push(end);
      else if (op === "q") {
        const start = paths.at(-1).at(-1),
          ctrl = point();
        for (let j = 1; j <= 6; j++) {
          const t = j / 6;
          paths
            .at(-1)
            .push(
              end.map(
                (e, k) =>
                  (1 - t) ** 2 * start[k] +
                  2 * t * (1 - t) * ctrl[k] +
                  t * t * e,
              ),
            );
        }
      } else throw Error("Unsupported glyph.");
    }
    x += glyph.ha;
  }
  if (!paths.length) throw Error("Use visible label characters.");
  const letters = section(paths.map((p) => p.reverse()));
  if (letters.isEmpty()) throw Error("Choose a different label.");
  const {
    min: [a, b],
    max: [c, d],
  } = letters.bounds();
  const scale = size
    ? size / (d - b)
    : Math.min(0.006, available / (c - a), 8 / (d - b));
  if (!size && scale < 0.003)
    throw Error("Shorten the label or use a wider box for legible text.");
  return keep(move(letters, -(a + c) / 2, -(b + d) / 2).scale([scale, scale]));
}

// Text on a box's label shelf, with an optional picture to its left.
function shelfLabel(text, picture, w) {
  if (!picture) return lettering(text, { available: w - 10 });
  const gap = text ? 1.5 : 0,
    wide = pictureWidth(picture);
  const drawing = keep(CrossSection.evenOdd(pictures[picture].paths));
  if (!text) return move(drawing, -wide / 2, 0);
  const letters = lettering(text, { available: w - 6 - wide - gap });
  const { min, max } = letters.bounds();
  const across = max[0] - min[0];
  const left = -(across + gap + wide) / 2;
  return keep(
    move(drawing, left, 0).add(move(letters, left + wide + gap - min[0], 0)),
  );
}

// "M3x8 | M3x12" puts one text above each column. Narrow columns have no room
// for the picture.
function shelfLabels(text, picture, w, columns) {
  if (columns < 2 || !text.includes("|")) return shelfLabel(text, picture, w);
  const wide = w / columns;
  const placed = text.split("|").flatMap((part, i) => {
    const words = part.trim(),
      drawn = wide >= 36 ? picture : null;
    if (!words && !drawn) return [];
    // The dividers need less room than the outer walls.
    const label = shelfLabel(words, drawn, drawn ? wide : wide + 5);
    return [move(label, wide * (i + 0.5) - w / 2, 0)];
  });
  if (!placed.length) throw Error("Use visible label characters.");
  return placed.reduce((all, label) => keep(all.add(label)));
}

// Dividers and scooped fronts, added inside the walls of an open box.
function compartments(spec, outer) {
  const { w, h, height, stack, wall, floor, label, mode } = spec;
  const { columns, rows, diagonal, scoop } = spec;
  const bottom = feetHeight + floor,
    base = feetHeight + floor / 2;
  // Stay below a label shelf, so dividers never cross its text, and below the
  // feet of a box stacked on top.
  const top =
    height -
    (label != null ? (mode === "raised" ? 1.4 : 0.8) : stack ? 0.8 : 0);
  const wide = (w - (columns + 1) * wall) / columns,
    deep = (h - (rows + 1) * wall) / rows;
  const slab = (x, y, dx, dy) =>
    move(keep(M.cube([dx, dy, top - base])), x, y, base);
  const added = [
    ...range(columns - 1).map((i) =>
      slab((i + 1) * (wide + wall), wall / 2, wall, h - wall),
    ),
    ...range(rows - 1).map((j) =>
      slab(wall / 2, (j + 1) * (deep + wall), w - wall, wall),
    ),
  ];
  if (diagonal) {
    const { slots, lean } = diagonal;
    // Draw the dividers straight around the center of the box, then turn them
    // together.
    const step = slotWidth({ w, h, wall, ...diagonal }) + wall,
      length = w + h;
    const turn = lean === "right" ? diagonal.angle : -diagonal.angle;
    // End halfway into the walls, including the rounded corners.
    const inside = extrude(
      section([
        ring(w - wall, h - wall, 3.75 - wall / 2, 0, w / 2, h / 2).map(
          ([x, y]) => [x, y],
        ),
      ]),
      height,
    );
    const slabs = range(slots - 1).map((i) =>
      move(
        keep(
          move(
            keep(M.cube([length, wall, top - base])),
            -length / 2,
            (i + 1 - slots / 2) * step - wall / 2,
            base,
          ).rotate([0, 0, turn]),
        ),
        w / 2,
        h / 2,
        0,
      ),
    );
    added.push(keep(union(slabs).intersect(inside)));
  }
  if (scoop)
    for (const j of range(rows)) {
      const start = j * (deep + wall);
      // Thicken the front wall to the lip, so parts don't catch underneath it.
      const lip = !j && stack,
        front = lip ? Math.max(wall, 2.6) : start + wall;
      const r = scoopRadius(deep, top - bottom);
      // A quarter circle from the floor up the front wall, seen from the side.
      const curve = range(25).map((i) => {
        const a = (i / 24) * (Math.PI / 2);
        return [front + r - r * Math.sin(a), bottom + r - r * Math.cos(a)];
      });
      const end = lip ? height - 0.4 : bottom + r;
      const profile = section([
        [
          [start + wall / 2, base],
          [front + r, base],
          ...curve,
          ...(lip ? [[front, end]] : []),
          [start + wall / 2, end],
        ],
      ]);
      // Turn the profile's x, y and extrusion into y, z and x.
      const ramp = move(
        keep(extrude(profile, w - wall).rotate([90, 0, 90])),
        wall / 2,
        0,
        0,
      );
      added.push(keep(ramp.intersect(outer)));
    }
  return added;
}
// Cut the slope, its holes and its labels into a solid block. Everything is
// drawn flat and then turned.
function sloped({ w, h, tilt }, block, colored) {
  const { front, slope, holes, letters, deep } = tilt;
  const turn = (s) =>
    move(keep(s.rotate([(slope * 180) / Math.PI, 0, 0])), 0, 0, front);
  const flat = move(keep(M.cube([w + 2, 3 * h, 3 * h])), -1, -h, 0);
  const texts = holes.filter((o) => o.text);
  const glyphs = (bottom, tall) =>
    texts.map(({ text, x, label }) =>
      move(extrude(lettering(text, { size: letters }), tall), x, label, bottom),
    );
  const pockets = holes.map(({ points, x, v }) =>
    move(extrude(section([points]), deep + 1), x, v, -deep),
  );
  const body = subtract(block, [
    turn(union([flat, ...pockets, ...glyphs(-0.6, 1)])),
  ]);
  if (!colored || !texts.length) return [body];
  const [text, rest] = body.split(turn(union(glyphs(-1.2, 0.6)))).map(keep);
  return [rest, text];
}
// The feet under a box or riser, with their magnet holes.
function feet({ pitch = standard, foot: step = 1, nx, ny, magnets }) {
  // Half-size feet fit anywhere in a socket that starts or ends at their edge.
  const across = pitch * step;
  // Each ring is [how much smaller than the cell, corner radius, height]. The
  // standard Gridfinity foot: 0.8 mm at 45°, 1.8 mm straight, 2.15 mm at 45°.
  let foot = loft(
    [
      [across - 6.4, 0.8, 0],
      [across - 4.8, 1.6, 0.8],
      [across - 4.8, 1.6, 2.6],
      [across - 0.5, 3.75, feetHeight],
    ].map(([s, r, z]) => ring(s, s, r, z)),
  );
  const holes = magnets && magnetHoles(magnets, -1, magnets.depth, pitch);
  if (holes && step === 1) foot = subtract(foot, [holes]);
  const all = range(nx / step).flatMap((i) =>
    range(ny / step).map((j) =>
      move(foot, across * (i + 0.5) - 0.25, across * (j + 0.5) - 0.25, 0),
    ),
  );
  // Half-size feet hold one magnet each. The holes repeat by whole cells from
  // the back left corner, so they face the socket's when that corner is on a line.
  if (!holes || step === 1) return all;
  return [
    subtract(
      union(all),
      range(Math.ceil(nx)).flatMap((i) =>
        range(Math.ceil(ny)).map((j) =>
          move(
            holes,
            pitch * (i + 0.5) - 0.25,
            pitch * (ny - j - 0.5) - 0.25,
            0,
          ),
        ),
      ),
    ),
  ];
}
// A box, or with `solid` the block that cutout trays are carved from. With
// `colored`, the label is returned as a separate second solid, so it can print
// in its own color.
function box(spec, solid = false, colored = false) {
  const { w, h, height, stack, wall, floor, label, mode } = spec;
  const top = height + (stack ? lipHeight : 0);
  const level = (inset, z) =>
    ring(w - 2 * inset, h - 2 * inset, 3.75 - inset, z, w / 2, h / 2);
  const outer = hull([...level(0, feetHeight), ...level(0, top)]);
  // The inside, from the floor up. Under a stacking lip it narrows to 2.6 mm
  // from the outside at 45°, which prints without supports.
  const profile = solid ? [] : [[wall, feetHeight + floor]];
  if (stack) {
    if (!solid)
      profile.push(
        [wall, height - Math.abs(2.6 - wall) - 0.4],
        [2.6, height - 0.4],
      );
    profile.push(...lipRings(height), [0.6, top + 1]);
  } else if (!solid) profile.push([wall, top + 1]);
  if (spec.tilt)
    return sloped(spec, box({ ...spec, tilt: null }, true)[0], colored);
  let shell = profile.length
    ? subtract(outer, [loft(profile.map((p) => level(...p)))])
    : outer;
  let insert;
  if (
    !solid &&
    (spec.columns > 1 || spec.rows > 1 || spec.diagonal || spec.scoop)
  )
    shell = union([shell, ...compartments(spec, outer)]);
  if (label != null) {
    const raised = mode === "raised",
      z = height - (raised ? 1.4 : 0.8);
    // A shelf along the back wall, 15 mm deep. Its underside slopes down to the
    // wall so it prints without supports.
    const shelf = hull(
      [1, w - 1].flatMap((x) =>
        [
          [0.5, z],
          [15, z],
          [15, z - 1.5],
          [0.5, z - 16],
        ].map(([d, k]) => [x, h - d, k]),
      ),
    );
    const clip = move(keep(M.cube([w, h, z - feetHeight])), 0, 0, feetHeight);
    shell = union([shell, keep(keep(shelf.intersect(clip)).intersect(outer))]);
    if (label || spec.picture) {
      const glyphs = shelfLabels(label, spec.picture, w, spec.columns);
      const text = move(
        extrude(glyphs, 1),
        w / 2,
        h - 9,
        z - (raised ? 0.4 : 0.6),
      );
      shell = raised ? union([shell, text]) : subtract(shell, [text]);
      if (colored)
        insert = move(
          extrude(glyphs, 0.6),
          w / 2,
          h - 9,
          height - (raised ? 1.4 : 2),
        );
    }
  }
  let body = union([shell, ...feet(spec)]);
  if (spec.lid) body = fitLid(body, spec, outer);
  if (spec.notches?.length)
    body = subtract(
      body,
      spec.notches.map((n) => fingerNotch(n, w, h, top)),
    );
  if (!insert) return [body];
  const [text, rest] = body.split(insert).map(keep);
  return [rest, text];
}
// The space inside one cell of a riser, from below the feet to the shelf that
// holds the bin on top. It widens in between, and slopes back in at 45° so it
// prints without supports. `sides` are the walls' distances from the center.
function riserWell({ pitch, height, wall, magnets }, sides) {
  const wide = pitch - 10;
  const through = (w, h) => {
    const r = Math.min(2, w / 2, h / 2);
    return hull([...ring(w, h, r, -1), ...ring(w, h, r, height + 1)]);
  };
  const reach = magnets && arm(magnets, pitch);
  const opening = magnets
    ? union([through(wide, 2 * reach), through(2 * reach, wide)])
    : through(wide, wide);
  const { left, right, front, back } = sides;
  // A 1.2 mm floor over the feet and a 1 mm shelf under the bin.
  const low = feetHeight + 1.2,
    shelf = height - 1,
    slope = Math.max(left, right, front, back) - wide / 2;
  if (shelf - slope <= low) return opening;
  const walls = (z) =>
    ring(
      left + right,
      front + back,
      3.75 - wall,
      z,
      (right - left) / 2,
      (back - front) / 2,
    );
  const tip = (z) => ring(wide, wide, 2, z);
  const well = loft([
    walls(low),
    walls(shelf - slope),
    tip(shelf),
    tip(height),
  ]);
  if (!magnets) return union([opening, well]);
  // Corners that hold the magnets, tapering into the walls below them.
  const bottom = height - magnets.depth - 0.8;
  const corners = [
    [right, back],
    [-left, back],
    [-left, -front],
    [right, -front],
  ].map(([x, y]) => {
    const a = Math.sign(x) * reach,
      b = Math.sign(y) * reach;
    const square = (z) => [
      [a, b, z],
      [x, b, z],
      [x, y, z],
      [a, y, z],
    ];
    const run = Math.max(Math.abs(x - a), Math.abs(y - b));
    return hull([
      ...square(height + 1),
      ...square(bottom),
      [x, y, bottom - run],
    ]);
  });
  return union([opening, subtract(well, corners)]);
}
// A frame with a box's feet, and a socket on top of every cell.
function riser(spec) {
  const { pitch, nx, ny, w, h, height, wall, magnets } = spec;
  const level = (z) => ring(w, h, 3.75, z, w / 2, h / 2);
  const outer = hull([...level(feetHeight), ...level(height + lipHeight)]);
  // The same profile as a stacking lip, around each cell.
  const tools = [
    loft(
      [
        [pitch - 5.7, 1.15, 0],
        [pitch - 4.3, 1.85, 0.7],
        [pitch - 4.3, 1.85, 2.5],
        [pitch - 1.7, 3.15, lipHeight],
        [pitch - 1.7, 3.15, 4.8],
      ].map(([s, r, z]) => ring(s, s, r, height + z)),
    ),
  ];
  if (magnets)
    tools.push(magnetHoles(magnets, height - magnets.depth, height + 1, pitch));
  const socket = union(tools);
  // Outer walls start 0.25 mm inside the grid. Neighboring cells share one.
  const outside = pitch / 2 - 0.25 - wall,
    shared = (pitch - wall) / 2;
  const wells = new Map();
  const cuts = range(nx).flatMap((i) =>
    range(ny).flatMap((j) => {
      const sides = {
        left: i ? shared : outside,
        right: i < nx - 1 ? shared : outside,
        front: j ? shared : outside,
        back: j < ny - 1 ? shared : outside,
      };
      const key = Object.values(sides).join();
      if (!wells.has(key)) wells.set(key, riserWell(spec, sides));
      const at = [pitch * (i + 0.5) - 0.25, pitch * (j + 0.5) - 0.25, 0];
      return [move(socket, ...at), move(wells.get(key), ...at)];
    }),
  );
  return subtract(union([outer, ...feet(spec)]), cuts);
}
// A rounded opening down from the rim, as a shape to cut out of one wall.
function fingerNotch({ side, at, width, depth, reach }, w, h, top) {
  const half = width / 2,
    { flare } = notch,
    round = Math.min(half, depth - flare, 10),
    low = top - depth;
  const arc = (x, z, r, from) =>
    range(13).map((i) => {
      const a = ((from + (i / 12) * 90) * Math.PI) / 180;
      return [x + r * Math.cos(a), z + r * Math.sin(a)];
    });
  // The right half from the bottom up, then the left half back down.
  const right = [
    ...arc(half - round, low + round, round, 270),
    ...arc(half + flare, top - flare, flare, 90).reverse(),
    [half + flare, top + 1],
  ];
  const outline = section([
    [...right, ...right.map(([x, z]) => [-x, z]).reverse()],
  ]);
  const tool = extrude(outline, reach + 1);
  if (side === "front" || side === "back")
    return move(
      keep(tool.rotate([90, 0, 0])),
      at,
      side === "front" ? reach : h + 1,
      0,
    );
  return move(
    keep(tool.rotate([90, 0, 90])),
    side === "left" ? -1 : w - reach,
    at,
    0,
  );
}
// The rings cut away above the floor of a box to leave a stacking lip.
const lipRings = (z) => [
  [2.6, z],
  [1.9, z + 0.7],
  [1.9, z + 2.5],
  [0.6, z + lipHeight],
];
// A box given by two opposite corners.
const brick = ([x, y, z], [u, v, w]) =>
  move(keep(M.cube([u - x, v - y, w - z])), x, y, z);
// A shape drawn from the side as [y, z], and a rod, both running along x.
const along = (profile, from, to) =>
  hull([from, to].flatMap((x) => profile.map(([y, z]) => [x, y, z])));
const rod = (y, z, radius, from, to) =>
  move(
    keep(
      keep(M.cylinder(to - from, radius, radius, 48, false)).rotate([0, 90, 0]),
    ),
    from,
    y,
    z,
  );

// Build a lid with its underside at zero, then turn flat ones over to print.
function lid(spec) {
  const { w, h, lid: shape, box: host } = spec;
  const { type, seated, base, rise, flip } = shape;
  const level = ([inset, z]) =>
    ring(
      w - 2 * inset,
      h - 2 * inset,
      Math.max(0.5, 3.75 - inset),
      z,
      w / 2,
      h / 2,
    );
  const stackUp = (rings) => loft(rings.map(level));
  const body =
    type === "hinged" || type === "latch"
      ? hingedLid(spec, stackUp)
      : seated
        ? seatedLid(spec, stackUp)
        : pluggedLid(host, shape, stackUp);
  const height = rise - base + (type === "stack" ? lipHeight : 0);
  return flip ? move(keep(body.rotate([180, 0, 0])), 0, h, height) : body;
}
// A lid that drops into the stacking lip of a box.
function seatedLid({ w, lid: { type, gap, rise }, box: host }, stackUp) {
  const stack = type === "stack";
  // The upper slope rests on the slope of the box's lip and centers the lid.
  // Everything below it keeps the gap.
  const outside = stackUp([
    [2.6 + gap, 0],
    [1.9 + gap, 0.7],
    [1.9 + gap, 2.5 - gap],
    [0, 4.4],
    [0, rise + (stack ? lipHeight : 0)],
  ]);
  const inside = lipHeight + gap;
  if (stack)
    return subtract(outside, [
      stackUp([
        [inside, 1.6],
        [inside, rise + 0.5],
      ]),
      stackUp([...lipRings(rise), [0.6, rise + 4.8]]),
    ]);
  const roof = rise - 1.6;
  const shell = subtract(outside, [
    stackUp([
      [inside, -1],
      [inside, roof],
    ]),
  ]);
  if (type !== "snap") return shell;
  // Springy fingers hook under the lip. They are free up to the roof.
  const face = 2.6 + gap,
    reach = 2.6 - 0.35;
  const slots = [],
    fingers = [];
  for (const { y, length, right } of snapSpots(host, gap, 3, face)) {
    const from = y - length / 2,
      to = y + length / 2;
    const side = (shape) => (right ? mirrored(shape, w) : shape);
    slots.push(
      side(
        union([
          brick([1, from - 0.8, -1], [inside + 0.1, to + 0.8, 3.4]),
          brick([face - 0.6, from - 0.8, -1], [inside + 0.1, to + 0.8, roof]),
        ]),
      ),
    );
    const across = (profile) =>
      hull([from, to].flatMap((v) => profile.map(([x, z]) => [x, v, z])));
    fingers.push(
      side(
        union([
          brick([face, from, -2.2], [face + 1, to, roof + 0.4]),
          // The catch follows the slope under the lip.
          across([
            [face + 0.1, gap - 0.4],
            [reach, -0.85],
            [reach, -1.05],
            [face + 0.1, -2.2],
          ]),
        ]),
      ),
    );
  }
  return union([subtract(shell, slots), ...fingers]);
}
// A lid for a box without a lip. It covers the rim, and a frame underneath
// plugs into the box to hold it in place.
function pluggedLid(host, { type, gap, base, rise }, stackUp) {
  const groove = Math.min(0.6, host.wall / 2);
  return union([
    stackUp([
      [groove, plug],
      [0, plug + groove],
      [0, plug + rise],
    ]),
    ...plugRims(host, gap, base),
    ...(type === "snap" ? snapRidges(host, gap, -base, 0) : []),
  ]);
}
// The open space near the rim of a box, seen from above.
function openings(spec, gap, depth) {
  const { w, h } = spec;
  const [body] = box(spec);
  const upper = keep(body.trimByPlane([0, 0, 1], spec.height - depth));
  const taken = keep(keep(upper.project()).offset(gap, "Round"));
  const outline = section([
    ring(w, h, 3.75, 0, w / 2, h / 2).map(([x, y]) => [x, y]),
  ]);
  // Drop slivers too thin to print.
  const free = keep(
    keep(keep(outline.subtract(taken)).offset(-0.8, "Round")).offset(
      0.8,
      "Round",
    ),
  );
  if (free.isEmpty()) throw Error("There is no room for a lid in this box.");
  return free;
}
// Rims that reach into every compartment, clear of its walls, dividers, scoop
// and label shelf.
function plugRims(spec, gap, base) {
  const free = openings(spec, gap, -base);
  const inset = (d) => keep(free.offset(-d, "Round"));
  const rim = (outer) => keep(outer.subtract(inset(1.6)));
  // The narrower tip guides the lid in.
  return [
    extrude(rim(inset(0.4)), 1),
    move(extrude(rim(free), plug - 0.4), 0, 0, 0.6),
  ];
}
// Move a shape from the left side of a box to the same spot on the right.
const mirrored = (shape, w) => move(keep(shape.mirror([1, 0, 0])), w, 0, 0);
// Stretches of the side walls with room for a snap.
function snapSpots(spec, gap, depth, face) {
  const { w, h } = spec;
  const open = openings(spec, gap, depth);
  return [false, true].flatMap((right) => {
    const x = right ? w - face - 1.2 : face;
    const strip = keep(keep(CrossSection.square([1.2, h])).translate([x, 0]));
    const blocked = keep(strip.subtract(open))
      .decompose()
      .map((part) => keep(part).bounds())
      .map(({ min, max }) => [min[1], max[1]])
      .sort((a, b) => a[0] - b[0]);
    return snapStretches(blocked, h).map((spot) => ({ ...spot, right }));
  });
}
// The free stretches of a side wall left between the blocked ones, as one or
// two spots for a snap.
function snapStretches(blocked, h) {
  const free = [];
  let from = 0;
  for (const [a, b] of [...blocked, [h, h]]) {
    if (a - from >= 6) free.push([from, a]);
    from = Math.max(from, b);
  }
  if (!free.length)
    throw Error(
      "There is no room for snaps on the sides. Use fewer compartments or another lid.",
    );
  // Hold long sides in two places.
  const [longest] = free.sort((a, b) => b[1] - b[0] - (a[1] - a[0]));
  const middle = (longest[0] + longest[1]) / 2,
    quarter = (longest[1] - longest[0]) / 4;
  const stretches =
    quarter > 15
      ? [
          [longest[0], middle],
          [middle, longest[1]],
        ]
      : free.slice(0, 2);
  return stretches.map(([a, b]) => ({
    y: (a + b) / 2,
    length: Math.min(12, b - a - 1.8),
  }));
}
// Ridges on the plug of a lid, or the slightly larger grooves they click into.
function snapRidges(spec, gap, rim, play) {
  const { w, wall } = spec;
  const deep = Math.min(0.4, wall - 0.5) + play,
    face = play ? wall : wall + gap,
    out = face - (wall - deep),
    z = rim - 2.2;
  return snapSpots(spec, gap, plug, wall + gap).map(({ y, length, right }) => {
    const half = length / 2 + 2 * play;
    const left = hull(
      [y - half, y + half].flatMap((v) => [
        [face + 0.2, v, z - out - 0.2],
        [wall - deep, v, z],
        [face + 0.2, v, z + out + 0.2],
      ]),
    );
    return right ? mirrored(left, w) : left;
  });
}
// Where the box holds the hinge, as [from, to] along the back.
function knuckles(w) {
  const edge = Math.min(w / 4, 14),
    half = Math.min(3, w / 8),
    count = Math.max(2, Math.round(w / 60));
  return range(count).map((i) => {
    const x = edge + ((w - 2 * edge) * i) / (count - 1);
    return [x - half, x + half];
  });
}
// The catch at the front of a latching lid. The lid and the box share these
// numbers, so the hook and the pocket it clicks into always match.
const latch = {
  // Distances from the front of the box, and heights below its rim.
  front: 0.2,
  back: 1.4,
  hook: 8,
  bite: 0.5,
  end: 10.5,
  pocket: 13,
  half: (w) => Math.min(8, w / 5),
};
// A lid that turns on a pin along the back of the box. The lid and the box have
// interlocking knuckles, and a piece of filament goes through both.
function hingedLid({ w, h, lid: { type, gap, rise }, box: host }, stackUp) {
  const { radius, pin, lift } = hinge;
  const axis = h - radius,
    z = radius + lift,
    play = gap + 0.1,
    side = Math.max(1.6, host.wall),
    roof = rise - 1.6;
  const outside = stackUp([
    [0, 0],
    [0, rise],
  ]);
  const front = subtract(outside, [
    brick([-1, axis, -1], [w + 1, h + 1, rise + 1]),
    brick([side, side, -1], [w - side, axis - radius, roof]),
  ]);
  // Behind the pin the lid is round, so it turns without touching the rim. A
  // narrow flat on top gives the first layers something to hold on to.
  const back = keep(
    union([
      rod(axis, z, radius, 0, w),
      brick([0, axis - 0.1, z], [w, axis + 1.2, rise]),
    ]).intersect(outside),
  );
  // Leave room for the box's own knuckles, and drill the hole for the pin.
  const tools = knuckles(w).map(([a, b]) =>
    brick([a - play, axis - radius - play, -1], [b + play, h + 1, rise + 1]),
  );
  tools.push(rod(axis, z, pin / 2, -1, w + 1));
  // Room for a fingernail.
  if (type === "hinged")
    tools.push(brick([w / 2 - 8, -1, -1], [w / 2 + 8, 0.8, 1]));
  const body = subtract(union([front, back]), tools);
  if (type === "hinged") return body;
  const { front: y, back: inner, hook, bite, end } = latch,
    from = w / 2 - latch.half(w),
    to = w / 2 + latch.half(w),
    out = gap + bite;
  return union([
    body,
    brick([from, y, -end], [to, inner, rise - 1]),
    along(
      [
        [inner - 0.1, out + 0.1 - hook],
        [inner + out, -hook],
        [inner + out, -hook - 0.3],
        [inner - 0.1, -hook - 0.45 - 1.5 * out],
      ],
      from,
      to,
    ),
  ]);
}
// Add what the box needs to hold its lid.
function fitLid(body, spec, outer) {
  const { w, h, height, wall, lid } = spec;
  if (lid.type === "snap")
    return subtract(
      body,
      snapRidges(
        { ...spec, lid: undefined, notches: [] },
        lid.gap,
        height,
        0.12,
      ),
    );
  const { radius, pin, lift } = hinge;
  const axis = h - radius,
    z = height + radius + lift;
  // Each knuckle grows out of the back wall at a slope that needs no support.
  const profile = [
    [h - wall, height - 4],
    [h, height - 4],
    ...range(48).map((i) => {
      const a = (i / 24) * Math.PI;
      return [axis + radius * Math.cos(a), z + radius * Math.sin(a)];
    }),
  ];
  const added = knuckles(w).map(([a, b]) => along(profile, a, b));
  const tools = [rod(axis, z, pin / 2, -1, w + 1)];
  if (lid.type === "latch") {
    const { back, hook, bite, pocket } = latch,
      half = latch.half(w) + lid.gap + 0.3,
      inner = back + lid.gap,
      thick = inner + 1.8;
    const rim = (d) => height - d;
    // Thicken the front wall behind the latch, so the pocket doesn't cut
    // through it. The bottom slopes back to the wall.
    const pad = along(
      [
        [0, rim(0)],
        [thick, rim(0)],
        [thick, rim(pocket + 1)],
        [0, rim(pocket + 1 + thick)],
      ],
      w / 2 - half - 1.6,
      w / 2 + half + 1.6,
    );
    const above = keep(pad.trimByPlane([0, 0, 1], 5));
    added.push(keep(above.intersect(outer)));
    const from = w / 2 - half,
      to = w / 2 + half;
    tools.push(
      brick([from, -1, rim(pocket)], [to, inner, height + 1]),
      along(
        [
          [inner - 0.1, rim(hook - bite - 0.3)],
          [inner + bite + 0.1, rim(hook - 0.1)],
          [inner + bite + 0.1, rim(hook + 0.5)],
          [inner - 0.1, rim(hook + 1.6)],
        ],
        from,
        to,
      ),
    );
  }
  return subtract(union([body, ...added]), tools);
}
// Outer outline of a triangle soup seen from above. Holes are closed and
// separate pieces joined, because each pocket has one continuous wall.
export function silhouette(p) {
  return scoped(() => {
    const triangles = [];
    for (let i = 0; i < p.length; i += 9) {
      const [a, b, c] = [0, 3, 6].map((k) => [p[i + k], p[i + k + 1]]);
      const area =
        (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
      if (Math.abs(area) > 1e-9)
        triangles.push(area > 0 ? [a, b, c] : [a, c, b]);
    }
    const area = (path) =>
      path.reduce((sum, [x, y], i) => {
        const [u, v] = path[(i + 1) % path.length];
        return sum + x * v - y * u;
      }, 0) / 2;
    const solid = (shape) =>
      section(shape.toPolygons().filter((path) => area(path) > 0));
    const shape = solid(section(triangles));
    // Grow and shrink the shape by more and more until its pieces touch. If
    // they are still apart, wrap everything in one hull.
    let joined = shape;
    for (const d of [0.05, 0.5, 2, 5, 15]) {
      if (joined.toPolygons().length === 1) break;
      joined = solid(keep(keep(shape.offset(d, "Round")).offset(-d, "Round")));
    }
    if (joined.toPolygons().length !== 1) joined = keep(shape.hull());
    // Drop points that barely matter, more of them if the outline is still
    // long.
    let outline = joined.toPolygons();
    for (let e = 0.02; e === 0.02 || outline[0]?.length > 1000; e *= 1.5)
      outline = keep(joined.simplify(e)).toPolygons();
    if (outline.length !== 1)
      throw Error("Unable to outline this part. Try another orientation.");
    return outline[0];
  });
}
// The pocket walls follow the outline and the floor follows the object.
function contoured(points, depth, contour) {
  const { v, f } = floorMesh(contour, depth);
  const above = keep(
    new M(new Mesh({ numProp: 3, vertProperties: v, triVerts: f })),
  );
  const walls = move(extrude(section([points]), depth + 3), 0, 0, -1);
  return keep(keep(above.simplify(0.02)).intersect(walls));
}
// A cutout tray: a solid block with feet and a lip like a box, or a flat
// insert, with the pockets and labels cut into the top.
function carve(spec) {
  const { block, w, h, height, radius, cuts, labels } = spec;
  const base = block
    ? box(spec, true)[0]
    : extrude(
        section([ring(w, h, radius, 0, w / 2, h / 2).map(([x, y]) => [x, y])]),
        height,
      );
  const tools = cuts.map(([points, z, contour]) =>
    move(
      contour
        ? contoured(points, z, contour)
        : extrude(section([points]), z + 1),
      0,
      0,
      height - z,
    ),
  );
  const letters = [];
  for (const { text, size, angle, x, y, style } of labels) {
    const glyph = keep(lettering(text, { size }).rotate(-angle));
    const bottom = height - { flush: 0.6, engraved: 1.2, extruded: 0 }[style];
    if (style !== "extruded")
      tools.push(move(extrude(glyph, height - bottom + 0.1), x, y, bottom));
    letters.push(move(extrude(glyph, 0.6), x, y, bottom));
  }
  return [subtract(base, tools), letters.length ? union(letters) : null];
}
// Copy a finished solid out of Manifold's memory as vertices and triangles.
function extract(s, name = "Body", color) {
  if (s.status() !== "NoError" || s.isEmpty())
    throw Error("Unable to generate " + name + ".");
  const mesh = s.getMesh();
  return {
    name,
    color,
    v: mesh.vertProperties.slice(),
    f: mesh.triVerts.slice(),
  };
}
// Build one piece from its spec. Colored parts come back as separate solids,
// one per filament. `fuse` joins them again for STL files, which have no
// colors.
export function generate(spec, fuse = false) {
  return scoped(() => {
    if (!spec.kind) return [extract(plate(spec))];
    const c = spec.colors;
    let [body, text] =
      spec.kind === "box"
        ? box(spec, false, c && !fuse)
        : spec.kind === "riser"
          ? [riser(spec)]
          : spec.kind === "lid"
            ? [lid(spec)]
            : carve(spec);
    if (!c || fuse) return [extract(text ? union([body, text]) : body)];
    const parts = [];
    if (c.bandMM && c.bodyColor !== c.bandColor) {
      const [upper, lower] = body
        .splitByPlane(
          [0, 0, 1],
          spec.height + (spec.stack ? lipHeight : 0) - c.bandMM,
        )
        .map(keep);
      parts.push(extract(upper, "Top band", c.bandColor));
      body = lower;
    }
    parts.unshift(extract(body, "Body", c.bodyColor));
    if (text) parts.push(extract(text, "Text", c.textColor));
    return parts;
  });
}
// Two small plates with a dovetail, side by side, to test the clearance.
export function fitPair([a, b]) {
  return scoped(() => [
    extract(union([plate(a), move(plate(b), a.w + 7, 0, 0)])),
  ]);
}

// Slicer defaults: two walls, a solid top and bottom, and 15% infill between.
const shell = { walls: 0.87, top: 1, bottom: 0.6, infill: 0.15 };
// Cubic millimeters of plastic in a print. Measure the inside of the part that
// a slicer would fill sparsely, and take away the part it leaves empty.
export function plastic({ v, f }) {
  return scoped(() => {
    const solid = keep(
      new M(new Mesh({ numProp: 3, vertProperties: v, triVerts: f })),
    );
    const low = solid.boundingBox().min[2],
      height = solid.boundingBox().max[2] - low;
    const count = Math.max(1, Math.ceil(height / 0.4)),
      step = height / count;
    const slices = range(count).map((i) =>
      keep(keep(solid.slice(low + (i + 0.5) * step)).simplify(0.01)),
    );
    const above = Math.ceil(shell.top / step - 0.01),
      below = Math.ceil(shell.bottom / step - 0.01);
    let sparse = 0;
    for (let i = below; i < count - above; i++) {
      const inside = keep(slices[i].offset(-shell.walls, "Miter"));
      if (inside.isEmpty()) continue;
      const covered = range(above + below + 1)
        .filter((j) => j !== below)
        .map((j) => slices[i - below + j]);
      sparse += keep(CrossSection.intersection([inside, ...covered])).area();
    }
    return solid.volume() - (1 - shell.infill) * sparse * step;
  });
}

// Small separate pieces for checking magnets, pockets and labels, laid out
// from front to back so they print together.
const testGap = 4,
  testEdge = 2,
  testText = 4;
const block = (w, h, z) =>
  extrude(section([ring(w, h, 2, 0, w / 2, h / 2).map(([x, y]) => [x, y])]), z);
const engraved = (text, x, y, z) =>
  move(extrude(lettering(text, { size: testText }), 1), x, y, z - 0.6);
// Holes open upward like a baseplate's in the back row, and downward like a
// foot's in the front row. The number between them is on both faces.
function magnetTest({ depth, holes }) {
  const widestHole = Math.max(...holes.map(([, across]) => across));
  const pitch = Math.max(10, widestHole + testEdge),
    w = holes.length * pitch + testEdge,
    h = 2 * widestHole + testText + 4 * testEdge,
    top = depth + 0.8;
  const front = testEdge + widestHole / 2;
  const cuts = holes.flatMap(([side, across], i) => {
    const x = testEdge / 2 + (i + 0.5) * pitch;
    const magnet = keep(
      M.cylinder(depth + 1, across / 2, across / 2, 48, false),
    );
    const below = keep(
      lettering(side.toFixed(1), { size: testText }).mirror([1, 0]),
    );
    return [
      move(magnet, x, front, -1),
      move(magnet, x, h - front, top - depth),
      engraved(side.toFixed(1), x, h / 2, top),
      move(extrude(below, 1), x, h / 2, -0.4),
    ];
  });
  return { h, solid: subtract(block(w, h, top), cuts) };
}
// One pocket shape at every clearance, on a block that is cut 5 mm deep.
function pocketTest({ points, steps }) {
  const shape = section([points]);
  const shapes = steps.map((gap) => keep(shape.offset(gap, "Round")));
  const { min, max } = shapes.at(-1).bounds();
  const deep = max[1] - min[1],
    pitch = Math.max(10, max[0] - min[0] + testEdge),
    w = steps.length * pitch + testEdge,
    h = deep + testText + 3 * testEdge;
  const cuts = shapes.flatMap((outline, i) => {
    const x = testEdge / 2 + (i + 0.5) * pitch;
    return [
      move(extrude(outline, 6), x, h - testEdge - deep / 2, 1),
      engraved(steps[i].toFixed(1), x, testEdge + testText / 2, 6),
    ];
  });
  return { h, solid: subtract(block(w, h, 6), cuts) };
}
// Both label styles at the size they get on a one-cell box.
function labelTest({ text, picture, w }) {
  const h = 26,
    top = 1.6,
    glyphs = shelfLabel(text, picture, w);
  const raised = move(extrude(glyphs, 1), w / 2, 19, top - 0.4),
    cut = move(extrude(glyphs, 1), w / 2, 7, top - 0.6);
  return { h, solid: subtract(union([block(w, h, top), raised]), [cut]) };
}
// The pieces the user asked for, in one file.
export function fitTest({ magnets, pocket, label }) {
  return scoped(() => {
    let y = 0;
    const pieces = [
      label && labelTest(label),
      pocket && pocketTest(pocket),
      magnets && magnetTest(magnets),
    ]
      .filter(Boolean)
      .map(({ h, solid }) => {
        const placed = move(solid, 0, y, 0);
        y += h + testGap;
        return placed;
      });
    return [extract(union(pieces), "fit test")];
  });
}
