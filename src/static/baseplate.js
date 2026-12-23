// The baseplate's grid and its picture on screen.
//
// The preview is drawn here from simple faces instead of asking the worker for
// the real solid, so it follows every keystroke. It only has to look right:
// seams, dovetails and the exact printed shape come from engine/solids.js. The
// two must be changed together.
//
// Previews use three.js directions: x to the right, y up and z toward the
// front, with the plate centered on zero. Zero height is the underside of the
// sockets.
import * as T from "three";
import { ConvexGeometry } from "three/addons/geometries/ConvexGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { cellsIn, standard } from "./engine/grid.js";
import {
  fitsHalf,
  holesAlong,
  ledge,
  magnetHole,
  openingArms,
  plateBase,
} from "./engine/magnets.js";
import { fits, section, trayHandles } from "./engine/walls.js";

// The standard grid. Designs for another one carry their own `pitch`.
export const pitch = standard;

// Split the remainder in thousandths of a millimeter to avoid floating point noise.
// Alignment 0 anchors the grid at the start, 1 centers it, 2 anchors at the end.
function axis(mm, alignment, pitch, halfCells) {
  const cells = cellsIn(mm, pitch, halfCells);
  const extra = Math.max(0, Math.round((mm - cells * pitch) * 1000));
  return {
    cells,
    start: (extra * alignment) / 2000,
    end: (extra * (2 - alignment)) / 2000,
  };
}

// Width and depth can end in half a cell. It is always on the right or front, so
// grid lines are whole numbers of cells from the left and back.
export function layout(
  widthMM,
  depthMM,
  alignX,
  alignY,
  pitch = standard,
  halfCells = false,
) {
  const x = axis(widthMM, alignX, pitch, halfCells);
  const y = axis(depthMM, alignY, pitch, halfCells);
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
  const { halfCells } = design;
  const size = custom
    ? dimensions
    : dimensions.map((mm) => cellsIn(mm, pitch, halfCells) * pitch);
  return layout(...size, alignX, alignY, pitch, halfCells);
}

// The outline around two crossing arms. Arms that end together make a T or an L.
function cross([across, along = across]) {
  const [[x0, x3], [y1, y2]] = across,
    [[x1, x2], [y0, y3]] = along;
  const corners = [
    [x1, y0],
    [x2, y0],
    [x2, y1],
    [x3, y1],
    [x3, y2],
    [x2, y2],
    [x2, y3],
    [x1, y3],
    [x1, y2],
    [x0, y2],
    [x0, y1],
    [x1, y1],
  ].filter(([x, y], i, all) => {
    const [u, v] = all.at(i - 1);
    return x !== u || y !== v;
  });
  return corners.filter(([x, y], i) => {
    const [a, b] = corners.at(i - 1),
      [c, d] = corners[(i + 1) % corners.length];
    return (x - a) * (d - y) !== (y - b) * (c - x);
  });
}
// Round the outer corners of a path that turns only at right angles.
function rounded(path, radius) {
  return path.flatMap(([x, y], i) => {
    const [a, b] = path.at(i - 1),
      [c, d] = path[(i + 1) % path.length];
    const before = Math.hypot(x - a, y - b),
      after = Math.hypot(c - x, d - y);
    // u and v are the directions into and out of the corner. Turning the other
    // way means an inner corner, which stays sharp.
    const [ux, uy] = [(x - a) / before, (y - b) / before],
      [vx, vy] = [(c - x) / after, (d - y) / after];
    if (ux * vy - uy * vx < 0) return [[x, y]];
    const r = Math.min(radius, before / 2, after / 2);
    return Array.from({ length: 9 }, (_, k) => {
      const t = (k * Math.PI) / 16;
      const back = r * (1 - Math.sin(t)),
        on = r * (1 - Math.cos(t));
      return [x - ux * back + vx * on, y - uy * back + vy * on];
    });
  });
}

// The part of a cell that holds the magnets, as triangles around its center:
// the ledge with its holes, the opening of a frame and the bottom below it.
function magnetCell(hole, floor, solid, pitch, width, depth) {
  const triangles = [];
  // A rounded rectangle, going around its four corners. w and h are half its
  // size.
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
  const outline = ring(width / 2 - 2.85, depth / 2 - 2.85, 1.15);
  const circles = holesAlong(width, pitch).flatMap((x) =>
    holesAlong(depth, pitch).map((z) =>
      Array.from({ length: 32 }, (_, i) => {
        const a = (i * Math.PI) / 16;
        return new T.Vector2(
          x - width / 2 + (hole.diameter / 2) * Math.cos(a),
          z - depth / 2 + (hole.diameter / 2) * Math.sin(a),
        );
      }),
    ),
  );
  const openings = [];
  const arms = solid ? [] : openingArms(hole, width, depth, pitch);
  if (arms.length)
    openings.push(
      rounded(cross(arms), 2).map(
        ([x, z]) => new T.Vector2(x - width / 2, z - depth / 2),
      ),
    );
  plane(outline, [...openings, ...circles], ledge, true, 0.84);
  plane(outline, openings, floor, false, 0.7);
  for (const path of openings) wall(path, ledge, floor, 0.64);
  for (const path of circles) {
    wall(path, ledge, ledge - hole.depth, 0.5);
    plane(path, [], ledge - hole.depth, true, 0.43);
  }
  return triangles;
}

// Walls and handles around a plate, for previews. Null for a plain plate.
export function trayWalls(plate, { style, magnets, walls }) {
  if (!walls) return null;
  const { pitch = standard } = plate;
  const w = plate.width * pitch + plate.left + plate.right,
    h = plate.depth * pitch + plate.back + plate.front;
  const positions = [],
    shades = [];
  const shade = (count, value) => {
    for (let i = 0; i < count * 3; i++) shades.push(value);
  };
  const ring = ([margin, y]) =>
    [0, 1, 2, 3].flatMap((corner) =>
      Array.from({ length: 9 }, (_, i) => {
        const a = ((corner + i / 8) * Math.PI) / 2,
          r = 4 + margin;
        return [
          [1, -1, -1, 1][corner] * (w / 2 - 4) + r * Math.cos(a),
          y,
          [1, 1, -1, -1][corner] * (h / 2 - 4) + r * Math.sin(a),
        ];
      }),
    );
  // Join each outline of the wall's cross section to the next. The shades set
  // the faces apart.
  const profile = section(walls, -plateBase(style, magnetHole(magnets)));
  const rings = profile.map(ring);
  rings.slice(1).forEach((next, k) => {
    const last = rings[k];
    last.forEach((p, i) => {
      const j = (i + 1) % last.length;
      positions.push(
        ...p,
        ...last[j],
        ...next[j],
        ...p,
        ...next[j],
        ...next[i],
      );
    });
    shade(last.length * 6, [1, 0.8, 1, 0.86, 0.7][k]);
  });
  // The panel explains when a side is too short for a handle.
  if (fits(walls.handles, w, h))
    for (const { frame } of trayHandles(walls, w, h))
      for (const points of frame) {
        const piece = new ConvexGeometry(
          points.map(([x, y, z]) => new T.Vector3(x, z, y)),
        );
        const { array, count } = piece.getAttribute("position");
        positions.push(...array);
        shade(count, 0.92);
        piece.dispose();
      }
  return colored(positions, shades);
}
// A shape from loose triangles, each corner with its own gray. The gray is
// multiplied with the filament color.
function colored(positions, shades) {
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(positions, 3));
  geo.setAttribute("color", new T.Float32BufferAttribute(shades, 3));
  geo.computeVertexNormals();
  return geo;
}
// A baseplate design as one shape, with its walls.
export function plateModel(plate, design) {
  const floor = baseplate(plate, design.style, design.magnets),
    walls = trayWalls(plate, design);
  if (!walls) return floor;
  const model = mergeGeometries([floor, walls]);
  floor.dispose();
  walls.dispose();
  return model;
}

// Visual cross section only. Join successive rounded squares with quads.
export function baseplate(plate, style, magnets) {
  const { width, depth, left, right, back, front, pitch = standard } = plate;
  const solid = style === "solid";
  const shallow = style === "ultralight";
  const rim = shallow ? 2.2 : 5;
  const hole = magnetHole(magnets),
    floor = -plateBase(style, hole),
    models = new Map();
  // Half cells have fewer holes, or none when the magnets are too large.
  function magnetsIn(w, d) {
    if (!hole || (Math.min(w, d) < pitch && !fitsHalf(hole, pitch))) return;
    const key = w + "," + d;
    if (!models.has(key))
      models.set(key, magnetCell(hole, floor, solid, pitch, w, d));
    return models.get(key);
  }
  const columns = Math.ceil(width),
    rows = Math.ceil(depth);
  const positions = [],
    shades = [];
  function face(a, b, c, d, shade) {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    for (let k = 0; k < 6; k++) shades.push(shade, shade, shade);
  }
  for (let x = 0; x < columns; x++)
    for (let z = 0; z < rows; z++) {
      const w = pitch * Math.min(1, width - x),
        d = pitch * Math.min(1, depth - z);
      const cx = (x - width / 2) * pitch + (w + left - right) / 2,
        cz = (z - depth / 2) * pitch + (d + back - front) / 2;
      const cell = magnetsIn(w, d);
      function ring(inset, y, radius) {
        const sizeX = Math.max(0, w / 2 - inset),
          sizeZ = Math.max(0, d / 2 - inset);
        const points = [];
        for (let corner = 0; corner < 4; corner++) {
          const sx = [1, -1, -1, 1][corner],
            sz = [1, 1, -1, -1][corner];
          const edgeX = x === (sx > 0 ? columns - 1 : 0),
            edgeZ = z === (sz > 0 ? rows - 1 : 0);
          // Extend only the perimeter. The socket profiles keep their pitch.
          const padX = radius == null && edgeX ? (sx > 0 ? right : left) : 0;
          const padZ = radius == null && edgeZ ? (sz > 0 ? front : back) : 0;
          const r = radius ?? (edgeX && edgeZ ? 4 : 0);
          for (let i = 0; i <= 8; i++) {
            const a = ((corner + i / 8) * Math.PI) / 2;
            points.push([
              cx + sx * (sizeX + padX - r) + r * Math.cos(a),
              y,
              cz + sz * (sizeZ + padZ - r) + r * Math.sin(a),
            ]);
          }
        }
        return points;
      }
      // From the rim down into the socket, as [inset, height, corner radius].
      // These are the socket sizes of solids.js, measured from the edge of the
      // cell.
      const outer = ring(0, rim),
        bottom = ring(0, floor);
      let last = outer;
      function band(next, shade) {
        last.forEach((p, i) => {
          const j = (i + 1) % last.length;
          face(p, next[i], next[j], last[j], shade);
        });
        last = next;
      }
      if (shallow) {
        band(ring(2.15, rim, 1.85), 1);
      } else {
        band(ring(0.1, rim, 3.9), 1);
        band(ring(2.15, 2.85, 1.85), 0.88);
      }
      band(ring(2.15, 1.05, 1.85), 0.65);
      band(ring(2.85, 0.35, 1.15), 0.86);
      if (cell) {
        for (const [points, shade] of cell) {
          for (const [px, y, pz] of points) {
            positions.push(cx + px, y, cz + pz);
            shades.push(shade, shade, shade);
          }
        }
        last = ring(2.85, floor, 1.15);
      } else if (!solid) {
        band(ring(5, 0.35, 2), 0.84);
        band(ring(5, 0, 2), 0.64);
      } else {
        band(ring(pitch, 0.35, 0), 0.77);
        last = ring(pitch, floor, 0);
      }
      band(bottom, 0.7);
      // The outside of the plate. Edges between two cells need no face.
      bottom.forEach((p, i) => {
        const j = (i + 1) % bottom.length,
          q = bottom[j];
        if (
          (x > 0 && p[0] === q[0] && p[0] < cx) ||
          (z > 0 && p[2] === q[2] && p[2] < cz) ||
          (x < columns - 1 && p[0] === q[0] && p[0] > cx) ||
          (z < rows - 1 && p[2] === q[2] && p[2] > cz)
        )
          return;
        face(p, outer[i], outer[j], q, 0.82);
      });
    }
  return colored(positions, shades);
}
