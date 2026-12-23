// Walls around a baseplate turn it into a tray for carrying boxes. They stand
// outside the grid, so the cells and any leftover space stay where they are.
import { ledge } from "./magnets.js";
import { num } from "./plan.js";

export const limits = { height: [14, 168], thickness: [1.6, 5] };
export const defaults = { height: 42, thickness: 2.4, handles: "sides" };
// "sides" puts a handle on the left and right walls, "ends" on the front and back.
export const handleSides = [null, "sides", "ends"];

const rim = 5;
// Extra room between the grid and the walls, so boxes lift out freely.
export const room = 0.75;
// Handles rise above the walls, so the boxes behind them don't block fingers.
const grip = {
  deep: 6,
  widest: 80,
  narrowest: 50,
  post: 10,
  opening: 28,
  bar: 12,
  // Openings narrow at 45° toward the top, which leaves a short bridge.
  corner: 13,
  soften: 1,
};
// How far the handle spreads where it meets the wall, for strength.
const flare = 6;
export const handleRise = grip.opening + grip.bar;

export function wallsOf({ walls, style }) {
  if (!walls) return null;
  const { height, thickness, handles = null } = walls;
  if (!handleSides.includes(handles)) throw Error("Unknown handles.");
  if (style === "ultralight")
    throw Error(
      "An Ultralight plate is too thin to carry. Choose Solid or Lightweight.",
    );
  return {
    height: num(height, ...limits.height),
    thickness: num(thickness, ...limits.thickness),
    handles,
  };
}

// How wide an opening fits in a wall this long. Zero means no room for a hand.
export function gripWidth(length) {
  // Keep off the rounded corners at both ends.
  const width = Math.min(grip.widest, length - 8 - 2 * grip.post);
  return width < grip.narrowest ? 0 : width;
}
export const fits = (handles, w, h) =>
  !handles || gripWidth(handles === "sides" ? h : w) > 0;

// Space the walls add on each side of the plate, across and along.
export function margins({ thickness, handles }) {
  const wall = room + thickness,
    handle = room + Math.max(thickness, grip.deep);
  return [
    handles === "sides" ? handle : wall,
    handles === "ends" ? handle : wall,
  ];
}
// Outer size of a plate, with its walls if it has any.
export function outerSize(w, h, walls) {
  if (!walls) return [w, h];
  const [x, y] = margins(walls);
  return [w + 2 * x, h + 2 * y].map((n) => +n.toFixed(3));
}
// Heights are measured from the underside of the sockets, and walls from where
// boxes stand. A wall is then level with a box of the same height.
const wallTop = ({ height }) => ledge + height;
export const trayTop = (walls) =>
  wallTop(walls) + (walls.handles ? handleRise : 0);

// The rounded rectangles that make up the walls, as [margin, height] from the
// edge of the plate, going around the cross section.
export const section = ({ thickness, ...walls }, floor) => {
  const top = wallTop(walls);
  return [
    [0, rim],
    [room, rim],
    [room, top],
    [room + thickness, top],
    [room + thickness, floor],
    [0, floor],
  ];
};

// Both handles as convex pieces, each a list of corners [x, y, z] with the
// plate centered on x and y. `body` minus `hole` is one handle. `frame` is the
// same handle in pieces that don't need cutting, for quick previews.
export function trayHandles(walls, w, h) {
  if (!walls.handles) return [];
  const sides = walls.handles === "sides",
    [length, across] = sides ? [h, w] : [w, h];
  const width = gripWidth(length);
  if (!width)
    throw Error(
      "This side is too short for a handle. Choose another side or none.",
    );
  const { post, opening, bar, corner, soften } = grip,
    { thickness } = walls;
  const top = wallTop(walls),
    deep = Math.max(thickness, grip.deep),
    half = width / 2,
    end = half + post,
    pad = deep - thickness;
  // Right half of each outline from the bottom up. `c` pulls the edges back.
  // From the wall straight up, then in at 45° to the top of the grip.
  const outer = (c) => [
    [end - c, top],
    [end - c, top + opening],
    [end - bar - c, top + opening + bar - c],
  ];
  const inner = (c) => [
    [half + c, top],
    [half + c, top + opening - corner],
    [half - corner + c, top + opening + c],
  ];
  const mirrored = (points) => points.map(([u, z]) => [-u, z]);
  // Softened edges at both faces, full size between them.
  const thick = (points) =>
    [
      [0, soften],
      [soften, 0],
      [deep - soften, 0],
      [deep, soften],
    ].flatMap(([v, c]) => points(c).map(([u, z]) => [u, v, z]));
  const both = (points) => (c) => [...points(c), ...mirrored(points(c))];
  // The grip is thicker than the wall. It grows outward at 45°.
  const foot = [-end, end].flatMap((u) => [
    [u, 0, top - pad - 0.1],
    [u, thickness, top - pad - 0.1],
  ]);
  const shoulder = Math.min(flare, (length - 8) / 2 - end);
  const shoulders =
    shoulder > 0.5
      ? [1, -1].map((side) =>
          [0, thickness].flatMap((v) => [
            [side * (end - 2), v, top - 0.1],
            [side * (end + shoulder), v, top - 0.1],
            [side * (end + shoulder), v, top],
            [side * (end - 2), v, top + shoulder + 2],
          ]),
        )
      : [];
  const piece = (from, to) =>
    thick((c) => [outer(c)[from], outer(c)[to], inner(c)[to], inner(c)[from]]);
  const flip = (points) => points.map(([u, v, z]) => [-u, v, z]);
  const ledgePiece = [
    ...foot,
    ...[-end, end].flatMap((u) => [
      [u, 0, top],
      [u, deep, top],
    ]),
  ];
  const middle = [-0.1, deep + 0.1].flatMap((v) =>
    both(inner)(0).map(([u, z]) => [u, v, z]),
  );
  const place = (sign) => (points) =>
    points.map(([u, v, z]) => {
      const out = sign * (across / 2 + room + v);
      return sides ? [out, u, z] : [u, out, z];
    });
  // Openings widen toward both faces.
  const bevels = [
    [-0.1, soften],
    [deep - soften, deep + 0.1],
  ].map(([from, to], i) => {
    const [narrow, wide] = i ? [from, to] : [to, from];
    return [
      ...both(inner)(0).map(([u, z]) => [u, narrow, z]),
      ...both(inner)(soften + 0.1).map(([u, z]) => [u, wide, z]),
    ];
  });
  return [-1, 1].map((sign) => {
    const at = place(sign);
    return {
      body: [[...foot, ...thick(both(outer))], ...shoulders].map(at),
      hole: [middle, ...bevels].map(at),
      frame: [
        ledgePiece,
        piece(0, 1),
        piece(1, 2),
        flip(piece(0, 1)),
        flip(piece(1, 2)),
        thick((c) => {
          const beam = [outer(c)[2], inner(c)[2]];
          return [...beam, ...mirrored(beam)];
        }),
        ...shoulders,
      ].map(at),
    };
  });
}
