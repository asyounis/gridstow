// Groups of objects in a cutout tray. Objects in a group share a number in
// `group`, and `chosen` is a list of selected positions in `items`.
import { size } from "./shapes.js";

const sorted = (list) => [...new Set(list)].sort((a, b) => a - b);

// The object and everything grouped with it.
export function groupOf(items, index) {
  const id = items[index]?.group;
  if (id == null) return [index];
  return items.flatMap((item, i) => (item.group === id ? [i] : []));
}
// Whether the selection is exactly one group.
export const isGroup = (items, chosen) =>
  chosen.length > 1 && groupOf(items, chosen[0]).join() === chosen.join();
// Add an object and its group to the selection, or take them out. Something
// always stays selected.
export function toggle(items, chosen, index) {
  const unit = groupOf(items, index);
  if (!unit.every((i) => chosen.includes(i)))
    return sorted([...chosen, ...unit]);
  const rest = chosen.filter((i) => !unit.includes(i));
  return rest.length ? rest : chosen;
}
function unused(items) {
  let id = 1;
  while (items.some(({ group }) => group === id)) id++;
  return id;
}
// A group needs at least two objects.
export function tidy(items) {
  for (const [i, item] of items.entries())
    if (item.group != null && groupOf(items, i).length < 2) delete item.group;
}
export function group(items, chosen) {
  const id = unused(items);
  for (const i of chosen) items[i].group = id;
  tidy(items);
}
export function ungroup(items, chosen) {
  for (const i of chosen) delete items[i].group;
  tidy(items);
}
// Copies of the selection. Whole groups become new groups of their own.
export function duplicate(items, chosen) {
  const ids = new Map();
  const all = [...items];
  return chosen.map((i) => {
    const { group: old, ...copy } = items[i];
    // Names have the same limit as in the editor.
    copy.name = copy.name.slice(0, 55) + " copy";
    if (old != null && groupOf(items, i).every((j) => chosen.includes(j))) {
      if (!ids.has(old)) ids.set(old, unused(all));
      copy.group = ids.get(old);
    }
    all.push(copy);
    return copy;
  });
}
// The point that a selection turns around: the average of the objects' centers,
// where large ones count more. Turning the selection doesn't move it.
export function middle(items, chosen) {
  let x = 0,
    y = 0,
    total = 0;
  for (const i of chosen) {
    const { points, grid } = items[i];
    const [w, h] = size(points);
    const area = w * h * (grid ? grid.columns * grid.rows : 1);
    x += items[i].x * area;
    y += items[i].y * area;
    total += area;
  }
  return { x: x / total, y: y / total };
}
// Bring a waiting arrangement in line after objects were deleted. Its counts
// say how many objects have a place, and its sets which others stay together.
export function without(pending, removed) {
  if (!pending) return pending;
  const before = (n) => removed.filter((i) => i < n).length;
  const next = { ...pending };
  for (const key of ["keep", "joined"])
    if (key in next) next[key] -= before(next[key]);
  if (next.sets)
    next.sets = next.sets.map((set) =>
      set.filter((i) => !removed.includes(i)).map((i) => i - before(i)),
    );
  return next;
}
