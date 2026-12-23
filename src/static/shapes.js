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
export function size(points) {
  return [0, 1].map((axis) => {
    const values = points.map((p) => p[axis]);
    return Math.max(...values) - Math.min(...values);
  });
}
// Rectangles have independent sides. Circles and traced outlines keep their
// proportions. The finger recess stays at the same relative position.
export function resize(item, width, length) {
  const [w, l] = size(item.points);
  const x = width / w,
    y = item.shape === "rectangle" ? length / l : x;
  item.points = item.points.map(([u, v]) => [u * x, v * y]);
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
