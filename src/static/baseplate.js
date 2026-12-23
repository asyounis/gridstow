import * as T from "three";

export const pitch = 42;

// Split the remainder in thousandths of a millimeter to avoid floating point noise.
// Alignment 0 anchors the grid at the start, 1 centers it, 2 anchors at the end.
function axis(mm, alignment) {
  const cells = Math.floor(mm / pitch);
  const extra = Math.round((mm - cells * pitch) * 1000);
  return {
    cells,
    start: (extra * alignment) / 2000,
    end: (extra * (2 - alignment)) / 2000,
  };
}

export function layout(widthMM, depthMM, alignX, alignY) {
  const x = axis(widthMM, alignX);
  const y = axis(depthMM, alignY);
  return {
    widthMM,
    depthMM,
    width: x.cells,
    depth: y.cells,
    left: x.start,
    right: x.end,
    back: y.start,
    front: y.end,
  };
}

// Whole-cell sizes ignore the leftover millimeters kept from Dimensions mode.
export function plateLayout({ dimensions, custom, alignX, alignY }) {
  const size = custom
    ? dimensions
    : dimensions.map((mm) => Math.floor(mm / pitch) * pitch);
  return layout(...size, alignX, alignY);
}

// Visual cross section only. Join successive rounded squares with quads.
export function baseplate(plate, style) {
  const solid = style === "solid";
  const shallow = style === "ultralight";
  const rim = shallow ? 2.2 : 5;
  const { width, depth, left, right, back, front } = plate;
  const positions = [],
    shades = [];
  function face(a, b, c, d, shade) {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let k = 0; k < 6; k++) shades.push(shade, shade, shade);
  }
  for (let x = 0; x < width; x++)
    for (let z = 0; z < depth; z++) {
      const cx = (x - (width - 1) / 2) * pitch + (left - right) / 2,
        cz = (z - (depth - 1) / 2) * pitch + (back - front) / 2;
      const floor = solid ? -1.65 : 0;
      function ring(size, y, radius) {
        const points = [];
        for (let corner = 0; corner < 4; corner++) {
          const sx = [1, -1, -1, 1][corner],
            sz = [1, 1, -1, -1][corner];
          const edgeX = x === (sx > 0 ? width - 1 : 0),
            edgeZ = z === (sz > 0 ? depth - 1 : 0);
          // Extend only the perimeter. The socket profiles keep their 42 mm pitch.
          const padX = radius == null && edgeX ? (sx > 0 ? right : left) : 0;
          const padZ = radius == null && edgeZ ? (sz > 0 ? front : back) : 0;
          const r = radius ?? (edgeX && edgeZ ? 4 : 0);
          for (let i = 0; i <= 8; i++) {
            const a = ((corner + i / 8) * Math.PI) / 2;
            points.push([
              cx + sx * (size + padX - r) + r * Math.cos(a),
              y,
              cz + sz * (size + padZ - r) + r * Math.sin(a),
            ]);
          }
        }
        return points;
      }
      const outer = ring(21, rim),
        bottom = ring(21, floor);
      let last = outer;
      function band(next, shade) {
        last.forEach((p, i) => {
          const j = (i + 1) % last.length;
          face(p, next[i], next[j], last[j], shade);
        });
        last = next;
      }
      if (shallow) {
        band(ring(18.85, rim, 1.85), 1);
      } else {
        band(ring(20.9, rim, 3.9), 1);
        band(ring(18.85, 2.85, 1.85), 0.88);
      }
      band(ring(18.85, 1.05, 1.85), 0.65);
      band(ring(18.15, 0.35, 1.15), 0.86);
      if (!solid) {
        band(ring(16, 0.35, 2), 0.84);
        band(ring(16, 0, 2), 0.64);
      }
      if (solid) {
        band(ring(0, 0.35, 0), 0.77);
        last = ring(0, floor, 0);
      }
      band(bottom, 0.7);
      bottom.forEach((p, i) => {
        const j = (i + 1) % bottom.length,
          q = bottom[j];
        if (
          (x > 0 && p[0] === q[0] && p[0] < cx) ||
          (z > 0 && p[2] === q[2] && p[2] < cz) ||
          (x < width - 1 && p[0] === q[0] && p[0] > cx) ||
          (z < depth - 1 && p[2] === q[2] && p[2] > cz)
        )
          return;
        face(p, outer[i], outer[j], q, 0.82);
      });
    }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(shades, 3));
  geo.computeVertexNormals();
  return geo;
}
