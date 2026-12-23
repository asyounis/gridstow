import init from "geos-wasm";
import { geojsonToGeosGeom, geosGeomToGeojson } from "geos-wasm/helpers";
import { feetHeight, largest, lipHeight, smallest } from "./grid.js";
import { num, pitchOf, range, colors, single } from "./plan.js";
import { magnetHole } from "./magnets.js";
import { scoped, lettering } from "./solids.js";
import { arrange, bounds, place, translate, rotate } from "./packing.js";
const g = await init();
const handles = [];
function keep(p) {
  if (!p) throw Error("Invalid object outline. Try a clearer photo.");
  handles.push(p);
  return p;
}
const geometry = (type, coordinates) =>
  keep(geojsonToGeosGeom({ type, coordinates }, g));
const polygon = (points) => geometry("Polygon", [[...points, points[0]]]);
const coords = (p) => geosGeomToGeojson(p, g).coordinates;
const exterior = (p) => coords(p)[0].slice(0, -1);
const rect = (a, b, c, d) => [
  [a, b],
  [c, b],
  [c, d],
  [a, d],
];
function alignment(points) {
  const [a, b] = exterior(
    keep(g.GEOSMinimumRotatedRectangle(geometry("MultiPoint", points))),
  );
  const degrees = (Math.atan2(b[1] - a[1], b[0] - a[0]) * 180) / Math.PI;
  return ((225 - degrees) % 90) - 45;
}
function object(item) {
  const { points, finger, angle } = item;
  if (points.length < 3 || points.length > 4096)
    throw Error("Use an outline with 3–4096 points.");
  for (const [x, y] of points) {
    num(x, -3000, 3000);
    num(y, -3000, 3000);
  }
  num(angle, -36000, 36000);
  let outline = polygon(points);
  if (!g.GEOSisValid(outline)) outline = keep(g.GEOSBuffer(outline, 0, 6));
  if (g.GEOSGeomTypeId(outline) !== 3 || g.GEOSisEmpty(outline))
    throw Error("Invalid object outline. Try a clearer photo.");
  const ring = exterior(outline);
  const area =
    ring.reduce((a, [x, y], i) => {
      const [u, v] = ring[(i + 1) % ring.length];
      return a + x * v - y * u;
    }, 0) / 2;
  if (Math.abs(area) < 1)
    throw Error("Invalid object outline. Try a clearer photo.");
  const cavity = keep(g.GEOSBuffer(outline, num(item.gap, 0, 10), 6));
  const parts = [{ points: exterior(cavity), z: num(item.depth, 0.2, 160) }];
  if (item.grid) {
    const { columns, rows } = item.grid,
      wall = num(item.grid.wall, 0.8, 50);
    for (const n of [columns, rows])
      if (!Number.isInteger(num(n, 1, 20)))
        throw Error("Use whole numbers of holes.");
    // The wall is what remains between holes after clearance.
    const [{ points, z }] = parts,
      [a, b, c, d] = bounds(points);
    const center = (i, count, pitch) => (i - (count - 1) / 2) * pitch;
    return range(columns).flatMap((i) =>
      range(rows).map((j) => ({
        points: rotate(
          translate(
            points,
            center(i, columns, c - a + wall),
            center(j, rows, d - b + wall),
          ),
          angle,
        ),
        z,
      })),
    );
  }
  if (finger !== "off") {
    const radius = num(item.diameter, 4, 80) / 2;
    let centers;
    if (finger === "auto") {
      const [a, b, c, d] = bounds(parts[0].points);
      const line = geometry(
        "LineString",
        c - a > d - b
          ? [
              [0, b - 1],
              [0, d + 1],
            ]
          : [
              [a - 1, 0],
              [c + 1, 0],
            ],
      );
      const cross = keep(g.GEOSIntersection(cavity, line));
      if (g.GEOSisEmpty(cross))
        throw Error("Place a manual finger recess on the cutout.");
      const [x, y, X, Y] = bounds(
        g.GEOSGeomTypeId(cross) === 5 ? coords(cross).flat() : coords(cross),
      );
      centers = [
        [x, y],
        [X, Y],
      ];
    } else centers = [[num(item.fx, -3000, 3000), num(item.fy, -3000, 3000)]];
    for (const center of centers) {
      const circle = keep(g.GEOSBuffer(geometry("Point", center), radius, 16));
      if (!g.GEOSIntersects(cavity, circle))
        throw Error("Move the finger recess so it touches the cutout.");
      parts.push({
        points: exterior(circle),
        z: num(item.fingerDepth, 0.2, 160),
      });
    }
  }
  if (item.relief)
    parts[0].contour = { relief: item.relief, gap: item.gap, angle };
  return parts.map((part) => ({
    ...part,
    points: rotate(part.points, angle),
  }));
}
function findSpace(box, w, h, m, obstacles) {
  const [a, b, c, d] = bounds(box);
  const xs = range(41)
    .map((i) => m - a + ((w - 2 * m - c + a) * i) / 40)
    .sort((x, y) => Math.abs(x - w / 2) - Math.abs(y - w / 2));
  let first;
  for (let j = 0; j < 49; j++) {
    const y = m - b + ((h - 2 * m - d + b) * j) / 48;
    for (const x of xs) {
      const candidate = polygon(rect(x + a, y + b, x + c, y + d));
      const hit = obstacles.some((p) =>
        g.GEOSDistanceWithin(p, candidate, 0.5),
      );
      g.GEOSGeom_destroy(handles.pop());
      if (hit) continue;
      first ??= [x, y];
      if (y + b >= m + 2 && y + d <= h - m - 2) return [x, y];
    }
  }
  return first ?? [w / 2, h / 2];
}
function labels(list, result) {
  if (list.length > 32) throw Error("Use up to 32 labels.");
  const { widthMM: w, depthMM: h, lip, cuts } = result,
    m = lip ? 3.6 : 1.6;
  const obstacles = cuts.map(([points]) => polygon(points));
  return list.map((label) => {
    const text = label.text.trim(),
      style = label.style ?? "flush";
    if (!text || text.length > 40 || /\p{C}/u.test(text))
      throw Error("Enter 1–40 printable characters per label.");
    if (!["flush", "engraved", "extruded"].includes(style))
      throw Error("Choose Flush, Engraved or Extruded for each label.");
    const size = num(label.size, 2, 40),
      angle = num(label.angle, -360, 360);
    const glyph = lettering(text, { size }),
      {
        min: [a, b],
        max: [c, d],
      } = glyph.bounds();
    const box = rotate(rect(a, b, c, d), -angle);
    const [x, y] =
      label.x == null
        ? findSpace(box, w, h, m, obstacles)
        : [num(label.x, -2000, 2000), h - num(label.y, -2000, 2000)];
    const points = translate(box, x, y),
      p = polygon(points);
    const bad =
      points.some(([u, v]) => Math.min(u, v, w - u, h - v) < m - 1e-6) ||
      obstacles.some((o) => g.GEOSDistanceWithin(o, p, 0.35 - 1e-9));
    if (bad)
      result.error ||=
        "Move or shrink the red label to clear the rim, cutouts and other labels.";
    obstacles.push(p);
    const paths = glyph
      .toPolygons()
      .map((path) => path.map(([x, y]) => [x, -y]));
    result.labels.push({
      x,
      y: h - y,
      width: c - a,
      height: d - b,
      paths,
      style,
      bad,
    });
    return { x, y, angle, text, size, style };
  });
}
// Labels already on the tray, measured from its top left like the cutouts.
function labelBounds({ text, size, angle, x, y }) {
  const {
    min: [a, b],
    max: [c, d],
  } = lettering(text.trim(), { size: num(size, 2, 40) }).bounds();
  return bounds(translate(rotate(rect(a, -d, c, -b), angle), x, y));
}
// Use the project's height, or grow in whole 7 mm units to fit the pockets.
function automatic(minimum, baseMM) {
  const base = baseMM == null ? 14 : num(baseMM, 14, 168);
  return minimum <= base + 1e-8 ? base : 7 * Math.ceil(minimum / 7);
}
function calculate(config, pack, sheet) {
  const items = config.items.map((o) => ({ ...o }));
  if (!items.length || items.length > 64) throw Error("Use 1–64 objects.");
  if (items.reduce((n, i) => n + i.points.length, 0) > 16384)
    throw Error(
      "Too many outline points. Use fewer objects or a clearer photo.",
    );
  if (
    items.reduce(
      (n, { grid }) => n + (grid ? grid.columns * grid.rows : 0),
      0,
    ) > 800
  )
    throw Error("Use up to 800 grid holes in one tray.");
  const insert = config.insert,
    lip = config.lip && !insert;
  const inset = insert ? num(config.wall, 0.8, 3) + num(config.fit, 0, 5) : 0;
  const gap = num(config.spacing, 0.5, 20),
    marginMM = Math.max(gap, lip ? lipHeight : 2),
    edge = 0.25 + inset + marginMM;
  const shapes = items.map(object);
  const pitch = pitchOf(config),
    // The grid that the positions were made for, until the tray is refitted.
    was = pack ? null : config.wasPitch;
  function footprint(points, frame, size = pitch, from) {
    const [a, b, c, d] = bounds(points);
    const cells = (span, key) =>
      Math.max(
        Math.ceil((span + 2 * edge - 1e-7) / size),
        frame ? num(frame[key], 1, 12) : 1,
      );
    const cols = cells(c - a, "cols"),
      rows = cells(d - b, "rows");
    const w = size * cols - 0.5 - 2 * inset,
      h = size * rows - 0.5 - 2 * inset;
    // Move everything as little as possible, from the middle of the old tray.
    const shift = (length, min, max, old = length) =>
      frame || from
        ? Math.max(
            marginMM - min,
            Math.min((length - old) / 2, length - marginMM - max),
          )
        : (length - min - max) / 2;
    return {
      cols,
      rows,
      w,
      h,
      dx: shift(w, a, c, from?.w),
      dy: shift(h, b, d, from?.h),
    };
  }
  let frame = pack ? null : config.frame;
  if (pack?.keep) {
    // Leave the first items where they are and only place the ones after them.
    const { keep } = pack;
    const kept = shapes.slice(0, keep).flatMap((parts, i) => {
      const outlines = parts.map((p) =>
        translate(p.points, items[i].x, items[i].y),
      );
      // Nothing goes between the holes of a grid.
      return items[i].grid ? [rect(...bounds(outlines.flat()))] : outlines;
    });
    const tray = footprint(kept.flat(), config.frame);
    for (const item of items.slice(0, keep)) {
      item.x += tray.dx;
      item.y += tray.dy;
    }
    const obstacles = [
      ...kept.map((points) => bounds(translate(points, tray.dx, tray.dy))),
      ...(config.labels ?? [])
        .filter((label) => label.x != null && label.text.trim())
        .map(labelBounds),
    ];
    const added = shapes
      .slice(keep)
      .map((parts) => bounds(parts.flatMap((p) => p.points)));
    const sizes = added.map(([a, b, c, d]) => [c - a, d - b]);
    const found = place(obstacles, sizes, gap, tray, (cols, rows) => [
      marginMM,
      marginMM,
      pitch * cols - 0.5 - 2 * inset - marginMM,
      pitch * rows - 0.5 - 2 * inset - marginMM,
    ]);
    added.forEach(([a, b], i) => {
      // Without room, show the new item over the middle as a conflict.
      const [x, y] =
        found?.positions[i] ??
        [tray.w, tray.h].map((n, axis) =>
          Math.max(marginMM, (n - sizes[i][axis]) / 2),
        );
      items[keep + i].x = x - a;
      items[keep + i].y = y - b;
    });
    const { cols, rows } = found ?? tray;
    frame = { cols: Math.min(12, cols), rows: Math.min(12, rows) };
  } else if (pack) {
    const positions = arrange(
      shapes,
      gap,
      edge,
      pack === true ? alignment : null,
      pitch,
    );
    positions.forEach(({ x, y, t }, i) => {
      const item = items[i];
      item.angle = (((item.angle + t) % 360) + 360) % 360;
      shapes[i] = object(item);
      const [a, b] = bounds(shapes[i].flatMap((p) => p.points));
      item.x = x - a;
      item.y = y - b;
    });
  }
  const placed = shapes.map((parts, i) =>
    parts.map(({ points, z, contour }) => {
      const { x, y } = items[i],
        path = translate(points, num(x, -10000, 10000), num(y, -10000, 10000));
      return {
        points: path,
        z,
        contour: contour && { ...contour, x, y },
        p: polygon(path),
      };
    }),
  );
  const all = placed.flat();
  const outline = all.flatMap((p) => p.points);
  let list = config.labels ?? [];
  // Labels keep their place beside the pockets when the grid changes.
  if (was)
    for (const label of list)
      if (label.x != null && label.text.trim()) {
        const [a, b, c, d] = labelBounds(label);
        outline.push([a, b], [c, d]);
      }
  const { cols, rows, w, h, dx, dy } = footprint(
    outline,
    frame,
    pitch,
    was &&
      footprint(
        all.flatMap((p) => p.points),
        frame,
        num(was, smallest, largest),
      ),
  );
  if (was)
    list = list.map((label) =>
      label.x == null ? label : { ...label, x: label.x + dx, y: label.y + dy },
    );
  const bad = new Set();
  placed.forEach((parts, i) => {
    for (let j = 0; j < i; j++)
      if (
        parts.some((p) =>
          placed[j].some((q) => g.GEOSDistanceWithin(p.p, q.p, gap - 1e-6)),
        )
      ) {
        bad.add(i);
        bad.add(j);
      }
  });
  const deepest = Math.max(
    ...all.map((p) => p.z),
    config.labels?.some((l) => l.style === "engraved") ? 0.6 : 0,
  );
  const minimum =
    deepest + num(config.floor, 0.8, 10) + (insert ? 0 : feetHeight);
  const height =
    config.bodyMM == null
      ? insert
        ? minimum
        : automatic(minimum, config.baseMM)
      : num(config.bodyMM, insert ? 1 : 14, 168);
  let error = "";
  if (height + 1e-8 < minimum)
    error = `Set overall height to at least ${Math.ceil((minimum + (lip ? lipHeight : 0)) * 1000 - 1e-7) / 1000} mm to keep the minimum floor, or enable automatic height.`;
  if (bad.size)
    error = "Cutouts too close. Move the red objects apart or auto arrange.";
  if (Math.max(cols, rows) > 12 || height > 168)
    error = "Design exceeds 12 × 12 cells or 168 mm height.";
  const result = {
    marginMM,
    widthMM: w,
    depthMM: h,
    cols,
    rows,
    height,
    lip,
    radius: Math.max(0.5, 3.75 - inset),
    error,
    bad: [...bad].sort((a, b) => a - b),
    positions: items.map((o) => ({ x: o.x + dx, y: o.y + dy, angle: o.angle })),
    paths: shapes.map((parts) => parts.map((p) => p.points)),
    cuts: all.map(({ points, z, contour }) => [
      points.map(([x, y]) => [x + dx, h - y - dy]),
      z,
      ...(contour
        ? [{ ...contour, x: contour.x + dx, y: h - contour.y - dy }]
        : []),
    ]),
    labels: [],
  };
  result.specs = sheet ? [] : labels(list, result);
  return result;
}
function compute(config, pack, sheet) {
  try {
    return scoped(() => calculate(config, pack, sheet));
  } finally {
    while (handles.length) g.GEOSGeom_destroy(handles.pop());
  }
}
export function layout(config, pack = false) {
  const { cuts, specs, ...result } = compute(config, pack, false);
  return result;
}
export function cutPlan(data) {
  const c = data.cutout,
    sheet = "fitSheetMM" in data;
  const r = compute(c, false, sheet);
  if (r.error) throw Error(r.error);
  const height = sheet ? num(data.fitSheetMM, 0.1, 2) : r.height;
  const stack = !sheet && r.lip;
  const result = single(data, {
    kind: "cutout",
    block: !sheet && !c.insert,
    w: r.widthMM,
    h: r.depthMM,
    pitch: pitchOf(c),
    nx: r.cols,
    ny: r.rows,
    height,
    stack,
    // Inserts have no feet, and the fit sheet only checks outlines.
    magnets: sheet || c.insert ? null : magnetHole(c.magnets),
    radius: r.radius,
    cuts: sheet ? r.cuts.map(([points]) => [points, height + 1]) : r.cuts,
    labels: r.specs,
    colors:
      !sheet && (c.bodyColor || r.specs.length)
        ? colors(c, height + (stack ? lipHeight : 0))
        : null,
  });
  if (sheet) result.fitSheetMM = height;
  return result;
}
