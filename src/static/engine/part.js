// Turns an imported STL model into the outline and contour of a pocket.
import { sampleRelief } from "./relief.js";
import { silhouette } from "./solids.js";

// Turn oriented triangles into an outline and a map of the part's underside.
// `matrix` is a column-major 3 × 3 rotation that also scales units to mm.
export function tracePart({ positions, matrix: m }) {
  if (!positions.length || positions.length % 9)
    throw Error("This STL file has no usable shape.");
  const p = new Float32Array(positions.length),
    lo = [Infinity, Infinity, Infinity],
    hi = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < p.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const v =
        m[k] * positions[i] +
        m[k + 3] * positions[i + 1] +
        m[k + 6] * positions[i + 2];
      if (!Number.isFinite(v)) throw Error("This STL file has invalid points.");
      p[i + k] = v;
      lo[k] = Math.min(lo[k], v);
      hi[k] = Math.max(hi[k], v);
    }
  const size = hi.map((v, k) => v - lo[k]);
  if (Math.max(...size) > 500)
    throw Error("This part is over 500 mm. Check the file units.");
  if (Math.min(size[0], size[1]) < 0.5 || size[2] < 0.01)
    throw Error("This part is too small or flat. Check the file units.");
  // Center the part and put its lowest point at zero.
  const shift = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2, lo[2]];
  for (let i = 0; i < p.length; i++) p[i] -= shift[i % 3];
  return {
    size,
    // Outlines are y-down, like the drawing on screen.
    points: silhouette(p).map(([x, y]) => [x, -y]),
    relief: sampleRelief(p, size),
  };
}
