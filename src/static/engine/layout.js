import init from "geos-wasm";
import { geojsonToGeosGeom, geosGeomToGeojson } from "geos-wasm/helpers";
import { num, range, colors, single } from "./plan.js";
import { scoped, lettering } from "./solids.js";
import { arrange, bounds, translate, rotate } from "./packing.js";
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
function calculate(config, pack, sheet) {
  const items = config.items.map((o) => ({ ...o }));
  if (!items.length || items.length > 64) throw Error("Use 1–64 objects.");
  if (items.reduce((n, i) => n + i.points.length, 0) > 16384)
    throw Error(
      "Too many outline points. Use fewer objects or a clearer photo.",
    );
  const insert = config.insert,
    lip = config.lip && !insert;
  const inset = insert ? num(config.wall, 0.8, 3) + num(config.fit, 0, 5) : 0;
  const gap = num(config.spacing, 0.5, 20),
    marginMM = Math.max(gap, lip ? 3.8 : 2),
    edge = 0.25 + inset + marginMM;
  const shapes = items.map(object);
  if (pack) {
    const positions = arrange(
      shapes,
      gap,
      edge,
      pack === "fixed" ? null : alignment,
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
  const all = placed.flat(),
    [a, b, c, d] = bounds(all.flatMap((p) => p.points));
  const frame = !pack && config.frame;
  const cells = (span, key) =>
    Math.max(
      Math.ceil((span + 2 * edge - 1e-7) / 42),
      frame ? num(frame[key], 1, 12) : 1,
    );
  const cols = cells(c - a, "cols"),
    rows = cells(d - b, "rows");
  const w = 42 * cols - 0.5 - 2 * inset,
    h = 42 * rows - 0.5 - 2 * inset;
  const shift = (length, min, max) =>
    frame
      ? Math.max(marginMM - min, Math.min(0, length - marginMM - max))
      : (length - min - max) / 2;
  const dx = shift(w, a, c),
    dy = shift(h, b, d);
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
  const minimum = deepest + num(config.floor, 0.8, 10) + (insert ? 0 : 4.75);
  const height =
    config.bodyMM == null
      ? insert
        ? minimum
        : Math.max(14, 7 * Math.ceil(minimum / 7))
      : num(config.bodyMM, insert ? 1 : 14, 168);
  let error = "";
  if (height + 1e-8 < minimum)
    error = `Set overall height to at least ${Math.ceil((minimum + (lip ? 3.8 : 0)) * 1000 - 1e-7) / 1000} mm to keep the minimum floor, or enable automatic height.`;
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
  result.specs = sheet ? [] : labels(config.labels ?? [], result);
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
    nx: r.cols,
    ny: r.rows,
    height,
    stack,
    radius: r.radius,
    cuts: sheet ? r.cuts.map(([points]) => [points, height + 1]) : r.cuts,
    labels: r.specs,
    colors:
      !sheet && (c.bodyColor || r.specs.length)
        ? colors(c, height + (stack ? 3.8 : 0))
        : null,
  });
  if (sheet) result.fitSheetMM = height;
  return result;
}
