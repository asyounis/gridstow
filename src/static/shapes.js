// Hand-drawn outlines for parts that are hard to photograph. They are centered
// like traced outlines, so layout, clearance and finger recesses work the same.
export function rectangle(width, length) {
  const x = width / 2,
    y = length / 2;
  return [
    [-x, -y],
    [x, -y],
    [x, y],
    [-x, y],
  ];
}
export function circle(diameter, sides = 96) {
  return Array.from({ length: sides }, (_, i) => {
    const t = (2 * Math.PI * i) / sides;
    return [(diameter / 2) * Math.cos(t), (diameter / 2) * Math.sin(t)];
  });
}
// Width is measured across the flats, like bits and nuts.
export function hexagon(width) {
  const r = width / Math.sqrt(3);
  return Array.from({ length: 6 }, (_, i) => {
    const t = ((2 * i + 1) * Math.PI) / 6;
    return [r * Math.cos(t), r * Math.sin(t)];
  });
}
// A rectangle whose short ends are half circles.
export function slot(width, length, sides = 96) {
  if (width > length)
    return slot(length, width, sides).map(([x, y]) => [y, -x]);
  const y = (length - width) / 2,
    ends = circle(width, sides);
  // The points where the round ends meet the sides belong to both halves.
  return [
    ...ends.slice(0, sides / 2 + 1).map(([u, v]) => [u, v + y]),
    ...[...ends.slice(sides / 2), ends[0]].map(([u, v]) => [u, v - y]),
  ];
}
export const shapes = {
  rectangle: { name: "Rectangle", size: "Width (mm)", outline: rectangle },
  circle: { name: "Circle", size: "Diameter (mm)", outline: circle },
  hexagon: { name: "Hexagon", size: "Across flats (mm)", outline: hexagon },
  slot: { name: "Slot", size: "Width (mm)", outline: slot },
};
export const hasLength = (shape) => shape === "rectangle" || shape === "slot";
// Holes in a grid are small and numerous, so round ones use fewer points.
export function hole(shape, width, length) {
  if (shape === "circle") return circle(width, 48);
  if (shape === "slot") return slot(width, length, 48);
  return shapes[shape].outline(width, length);
}
// Where another object ends up when it moves and turns along with one that goes
// from one place to another.
export function carry(from, to, other) {
  const turn = to.angle - from.angle,
    t = (turn * Math.PI) / 180,
    x = other.x - from.x,
    y = other.y - from.y;
  return {
    x: to.x + x * Math.cos(t) - y * Math.sin(t),
    y: to.y + x * Math.sin(t) + y * Math.cos(t),
    angle: (((other.angle + turn) % 360) + 360) % 360,
  };
}
export function size(points) {
  return [0, 1].map((axis) => {
    const values = points.map((p) => p[axis]);
    return Math.max(...values) - Math.min(...values);
  });
}
// Rectangles and slots have independent sides. Other shapes and traced outlines keep their
// proportions. The finger recess stays at the same relative position.
export function resize(item, width, length) {
  const [w, l] = size(item.points);
  const x = width / w,
    y = hasLength(item.shape) ? length / l : x;
  // Stretching a slot would flatten its round ends, so draw it again.
  item.points =
    item.shape === "slot"
      ? slot(width, length, item.grid ? 48 : 96)
      : item.points.map(([u, v]) => [u * x, v * y]);
  // Keep contoured floors in proportion. Duplicates may share the old map.
  if (item.relief) {
    const r = item.relief;
    item.relief = {
      ...r,
      cell: r.cell * x,
      x: r.x * x,
      y: r.y * x,
      height: r.height * x,
    };
  }
  item.fx *= x;
  item.fy *= y;
}
