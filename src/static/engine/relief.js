// Contoured pocket floors, which follow the underside of an imported 3D object.

// A relief is a height map of an object's underside, seen from above in the same
// y-down millimeters as its outline. Heights run from 0 at the lowest point to
// `height`, packed as base64 little-endian uint16. `empty` marks open space.
const empty = 65535,
  steps = 65534;
export const maxNodes = 200_000;
const maxSide = 400;

// Heights as text, so they can be saved inside a project.
function pack(values) {
  const bytes = new Uint8Array(values.length * 2),
    view = new DataView(bytes.buffer);
  values.forEach((v, i) => view.setUint16(2 * i, v, true));
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192)
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
function unpack({ data, cols, rows, height }) {
  const text = atob(data);
  if (text.length !== cols * rows * 2) throw Error("Invalid object contour.");
  return Float32Array.from({ length: cols * rows }, (_, i) => {
    const v = text.charCodeAt(2 * i) + 256 * text.charCodeAt(2 * i + 1);
    return v === empty ? Infinity : (v / steps) * height;
  });
}

// Sample the lowest surface over a grid. `positions` holds triangles, Z up,
// centered on the origin in X and Y with the lowest point at Z = 0.
export function sampleRelief(positions, [w, h, height]) {
  const cell = Math.max(0.3, Math.max(w, h) / (maxSide - 4));
  const cols = Math.ceil(w / cell) + 3,
    rows = Math.ceil(h / cell) + 3;
  const x = (-(cols - 1) * cell) / 2,
    y = (-(rows - 1) * cell) / 2;
  const low = new Float32Array(cols * rows).fill(Infinity);
  const put = (i, j, z) => {
    const k = j * cols + i;
    if (z < low[k]) low[k] = z;
  };
  for (let t = 0; t < positions.length; t += 9) {
    const p = [];
    for (let k = 0; k < 9; k += 3) {
      const u = (positions[t + k] - x) / cell,
        v = (-positions[t + k + 1] - y) / cell,
        z = positions[t + k + 2];
      p.push([u, v, z]);
      // Low points are always vertices. Snap them so thin pins aren't missed.
      put(Math.round(u), Math.round(v), z);
    }
    // Go through the grid nodes under the triangle. `s` and `r` say how far a
    // node is along two of its sides, which gives the height there. Together
    // they must stay within 0 to 1, or the node is outside.
    const [[a, b, c], [d, e, f], [g, m, n]] = p;
    const area = (d - a) * (m - b) - (e - b) * (g - a);
    if (Math.abs(area) < 1e-9) continue;
    const last = Math.floor(Math.max(b, e, m)),
      right = Math.floor(Math.max(a, d, g));
    for (let j = Math.ceil(Math.min(b, e, m)); j <= last; j++)
      for (let i = Math.ceil(Math.min(a, d, g)); i <= right; i++) {
        const s = ((i - a) * (m - b) - (j - b) * (g - a)) / area,
          r = ((d - a) * (j - b) - (e - b) * (i - a)) / area;
        if (s < -1e-6 || r < -1e-6 || s + r > 1 + 1e-6) continue;
        put(i, j, c + s * (f - c) + r * (n - c));
      }
  }
  // Round down so the pocket never sits above the object.
  const data = pack(
    Array.from(low, (z) =>
      z === Infinity
        ? empty
        : Math.max(0, Math.min(steps, Math.floor((z / height) * steps))),
    ),
  );
  return { cols, rows, cell, x, y, height, data };
}

// Minimum (sign 1) or maximum (sign -1) within a disc around each node.
function filter(values, cols, rows, radius, sign) {
  const out = new Float32Array(values.length).fill(Infinity),
    windows = new Map(),
    reach = Math.floor(radius);
  // A disc is a stack of rows of different widths. Find the lowest value along
  // a row once per width, and then combine the rows.
  function rowMinimum(half) {
    if (!windows.has(half)) {
      const row = new Float32Array(values.length);
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          let best = Infinity;
          const end = Math.min(cols - 1, i + half);
          for (let k = Math.max(0, i - half); k <= end; k++)
            best = Math.min(best, sign * values[j * cols + k]);
          row[j * cols + i] = best;
        }
      windows.set(half, row);
    }
    return windows.get(half);
  }
  for (let dy = -reach; dy <= reach; dy++) {
    const row = rowMinimum(Math.floor(Math.sqrt(radius ** 2 - dy ** 2)));
    for (let j = Math.max(0, -dy); j < Math.min(rows, rows - dy); j++)
      for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        out[k] = Math.min(out[k], row[k + dy * cols]);
      }
  }
  return sign > 0 ? out : out.map((v) => -v);
}
// Extend the nearest floor into through-holes and past the outline, so holes
// don't leave posts and the outline alone defines the pocket walls.
function fill(values, cols, rows) {
  let front = [];
  values.forEach((v, k) => v < Infinity && front.push(k));
  if (!front.length) throw Error("Invalid object contour.");
  while (front.length) {
    const next = new Map();
    for (const k of front) {
      const i = k % cols,
        j = (k - i) / cols;
      for (const [u, v] of [
        [i - 1, j],
        [i + 1, j],
        [i, j - 1],
        [i, j + 1],
      ]) {
        const n = v * cols + u;
        if (u < 0 || v < 0 || u >= cols || v >= rows || values[n] < Infinity)
          continue;
        next.set(n, Math.min(next.get(n) ?? Infinity, values[k]));
      }
    }
    for (const [k, v] of next) values[k] = v;
    front = [...next.keys()];
  }
}

// Thinnest upright feature left standing on the pocket floor.
const thinnest = 2;
// Work for one map, as nodes times the disc around each. Real objects stay far
// below this. A crafted file with tiny cells would run until the page gives up.
const maxWork = 5e10;
// The height of the pocket floor on a grid, with clearance around the object
// and without thin posts. Heights only ever go down, so the object always fits.
export function pocketFloor(relief, gap) {
  const { cell } = relief,
    pad = Math.ceil(gap / cell) + 2;
  const cols = relief.cols + 2 * pad,
    rows = relief.rows + 2 * pad;
  // Samples miss an object's edge by up to one cell, and interpolation reaches
  // another 1.42. Never let the floor rise into the object, even without clearance.
  const radius = Math.max(gap / cell + 1, 2.42),
    post = thinnest / 2 / cell;
  if (cols * rows * Math.max(radius, post) ** 2 > maxWork)
    throw Error("This object's contour is too detailed. Import it again.");
  const source = unpack(relief);
  let floor = new Float32Array(cols * rows).fill(Infinity);
  for (let j = 0; j < relief.rows; j++)
    floor.set(
      source.subarray(j * relief.cols, (j + 1) * relief.cols),
      (j + pad) * cols + pad,
    );
  floor = filter(floor, cols, rows, radius, 1);
  fill(floor, cols, rows);
  // Lowering and then raising by the same distance removes posts thinner than
  // that distance and leaves wider ones as they were.
  if (post >= 1) {
    floor = filter(floor, cols, rows, post, 1);
    floor = filter(floor, cols, rows, post, -1);
  }
  return {
    floor,
    cols,
    rows,
    cell,
    x: relief.x - pad * cell,
    y: relief.y - pad * cell,
  };
}

// Closed mesh of the space above the pocket floor. Z = 0 is the deepest point
// and Z = depth the top of the tray. The outline trims it to the pocket walls.
export function floorMesh({ relief, gap, angle, x, y }, depth) {
  const grid = pocketFloor(relief, gap),
    { floor, cols, rows, cell } = grid;
  const t = (angle * Math.PI) / 180,
    c = Math.cos(t),
    s = Math.sin(t);
  // The outer nodes in order around the grid. The walls of the mesh stand on
  // them.
  const border = [];
  for (let i = 0; i < cols - 1; i++) border.push(i);
  for (let j = 0; j < rows - 1; j++) border.push(j * cols + cols - 1);
  for (let i = cols - 1; i > 0; i--) border.push((rows - 1) * cols + i);
  for (let j = rows - 1; j > 0; j--) border.push(j * cols);
  const n = cols * rows,
    v = new Float32Array(3 * (n + border.length + 1)),
    f = new Uint32Array(3 * (2 * (cols - 1) * (rows - 1) + 3 * border.length));
  function vertex(index, i, j, z) {
    const u = grid.x + i * cell,
      w = grid.y + j * cell;
    // The layout is y-down and the tray is y-up.
    v.set([x + u * c - w * s, y - u * s - w * c, z], 3 * index);
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++)
      vertex(j * cols + i, i, j, Math.min(floor[j * cols + i], depth + 0.5));
  border.forEach((k, i) =>
    vertex(n + i, k % cols, Math.floor(k / cols), depth + 1),
  );
  const center = n + border.length;
  vertex(center, (cols - 1) / 2, (rows - 1) / 2, depth + 1);
  let at = 0;
  // Two triangles per grid square for the floor, two per border step for the
  // walls, and a fan of triangles from the center for the flat top. All of them
  // face out, or Manifold rejects the mesh.
  const face = (...abc) => {
    f.set(abc, at);
    at += 3;
  };
  for (let j = 0; j < rows - 1; j++)
    for (let i = 0; i < cols - 1; i++) {
      const k = j * cols + i;
      face(k, k + 1, k + cols + 1);
      face(k, k + cols + 1, k + cols);
    }
  border.forEach((a, i) => {
    const next = (i + 1) % border.length,
      b = border[next];
    face(b, a, n + i);
    face(b, n + i, n + next);
    face(center, n + next, n + i);
  });
  return { v, f };
}
