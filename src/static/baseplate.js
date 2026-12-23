import * as T from "three";
import { cellsIn, standard } from "./engine/grid.js";
import {
  arm,
  holeOffset,
  ledge,
  magnetHole,
  plateBase,
} from "./engine/magnets.js";

// The standard grid. Designs for another one carry their own `pitch`.
export const pitch = standard;

// Split the remainder in thousandths of a millimeter to avoid floating point noise.
// Alignment 0 anchors the grid at the start, 1 centers it, 2 anchors at the end.
function axis(mm, alignment, pitch) {
  const cells = cellsIn(mm, pitch);
  const extra = Math.max(0, Math.round((mm - cells * pitch) * 1000));
  return {
    cells,
    start: (extra * alignment) / 2000,
    end: (extra * (2 - alignment)) / 2000,
  };
}

export function layout(widthMM, depthMM, alignX, alignY, pitch = standard) {
  const x = axis(widthMM, alignX, pitch);
  const y = axis(depthMM, alignY, pitch);
  return {
    pitch,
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
export function plateLayout(design) {
  const { dimensions, custom, alignX, alignY, pitch = standard } = design;
  const size = custom
    ? dimensions
    : dimensions.map((mm) => cellsIn(mm, pitch) * pitch);
  return layout(...size, alignX, alignY, pitch);
}

// The part of a cell that holds the magnets, as triangles around its center:
// the ledge with its holes, the opening of a frame and the bottom below it.
function magnetCell(hole, floor, solid, pitch) {
  const offset = holeOffset(pitch),
    seat = pitch / 2 - 2.85,
    open = pitch / 2 - 5;
  const triangles = [];
  const ring = (w, h, r) =>
    [0, 1, 2, 3].flatMap((corner) =>
      Array.from({ length: 9 }, (_, i) => {
        const a = ((corner + i / 8) * Math.PI) / 2;
        return new T.Vector2(
          [1, -1, -1, 1][corner] * (w - r) + r * Math.cos(a),
          [1, 1, -1, -1][corner] * (h - r) + r * Math.sin(a),
        );
      }),
    );
  function plane(outline, holes, y, up, shade) {
    const points = [outline, ...holes].flat();
    for (const face of T.ShapeUtils.triangulateShape(outline, holes)) {
      const [a, b, c] = face.map((i) => [points[i].x, y, points[i].y]);
      triangles.push([up ? [a, c, b] : [a, b, c], shade]);
    }
  }
  function wall(path, top, bottom, shade) {
    path.forEach((p, i) => {
      const q = path[(i + 1) % path.length];
      const [a, b, c, d] = [
        [p.x, top, p.y],
        [q.x, top, q.y],
        [q.x, bottom, q.y],
        [p.x, bottom, p.y],
      ];
      triangles.push([[a, c, b], shade], [[a, d, c], shade]);
    });
  }
  const outline = ring(seat, seat, 1.15);
  const circles = [-offset, offset].flatMap((x) =>
    [-offset, offset].map((z) =>
      Array.from({ length: 32 }, (_, i) => {
        const a = (i * Math.PI) / 16;
        return new T.Vector2(
          x + (hole.diameter / 2) * Math.cos(a),
          z + (hole.diameter / 2) * Math.sin(a),
        );
      }),
    ),
  );
  const openings = [];
  if (!solid) {
    // Trace the cross clockwise from the outer corners of each arm.
    const n = arm(hole, pitch),
      r = Math.min(2, n);
    const long = ring(open, n, r),
      tall = ring(n, open, r);
    const corner = (x, z) => new T.Vector2(x * n, z * n);
    openings.push([
      ...long.slice(27),
      ...long.slice(0, 9),
      corner(1, 1),
      ...tall.slice(0, 18),
      corner(-1, 1),
      ...long.slice(9, 27),
      corner(-1, -1),
      ...tall.slice(18),
      corner(1, -1),
    ]);
  }
  plane(outline, [...openings, ...circles], ledge, true, 0.84);
  plane(outline, openings, floor, false, 0.7);
  for (const path of openings) wall(path, ledge, floor, 0.64);
  for (const path of circles) {
    wall(path, ledge, ledge - hole.depth, 0.5);
    plane(path, [], ledge - hole.depth, true, 0.43);
  }
  return triangles;
}

// Visual cross section only. Join successive rounded squares with quads.
export function baseplate(plate, style, magnets) {
  const { width, depth, left, right, back, front, pitch = standard } = plate;
  const half = pitch / 2;
  const solid = style === "solid";
  const shallow = style === "ultralight";
  const rim = shallow ? 2.2 : 5;
  const hole = magnetHole(magnets),
    floor = -plateBase(style, hole),
    cell = hole && magnetCell(hole, floor, solid, pitch);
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
      function ring(size, y, radius) {
        const points = [];
        for (let corner = 0; corner < 4; corner++) {
          const sx = [1, -1, -1, 1][corner],
            sz = [1, 1, -1, -1][corner];
          const edgeX = x === (sx > 0 ? width - 1 : 0),
            edgeZ = z === (sz > 0 ? depth - 1 : 0);
          // Extend only the perimeter. The socket profiles keep their pitch.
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
      const outer = ring(half, rim),
        bottom = ring(half, floor);
      let last = outer;
      function band(next, shade) {
        last.forEach((p, i) => {
          const j = (i + 1) % last.length;
          face(p, next[i], next[j], last[j], shade);
        });
        last = next;
      }
      if (shallow) {
        band(ring(half - 2.15, rim, 1.85), 1);
      } else {
        band(ring(half - 0.1, rim, 3.9), 1);
        band(ring(half - 2.15, 2.85, 1.85), 0.88);
      }
      band(ring(half - 2.15, 1.05, 1.85), 0.65);
      band(ring(half - 2.85, 0.35, 1.15), 0.86);
      if (cell) {
        for (const [points, shade] of cell) {
          for (const [px, y, pz] of points) {
            positions.push(cx + px, y, cz + pz);
            shades.push(shade, shade, shade);
          }
        }
        last = ring(half - 2.85, floor, 1.15);
      } else if (!solid) {
        band(ring(half - 5, 0.35, 2), 0.84);
        band(ring(half - 5, 0, 2), 0.64);
      } else {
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
