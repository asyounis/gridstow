import { test } from "node:test";
import assert from "node:assert/strict";
import {
  duplicate,
  group,
  groupOf,
  isGroup,
  middle,
  tidy,
  toggle,
  ungroup,
  without,
} from "../src/static/groups.js";
import { carry, rectangle } from "../src/static/shapes.js";

const make = (...groups) =>
  groups.map((id, i) => ({
    name: "Shape " + i,
    x: 10 * i,
    y: 0,
    angle: 0,
    points: rectangle(10, 10),
    ...(id && { group: id }),
  }));
const ids = (items) => items.map((item) => item.group ?? 0);

test("an object is selected with its whole group", () => {
  const items = make(0, 1, 0, 1);
  assert.deepEqual(groupOf(items, 0), [0]);
  assert.deepEqual(groupOf(items, 3), [1, 3]);
  assert.equal(isGroup(items, [1, 3]), true);
  for (const chosen of [[1], [0], [0, 2], [1, 2, 3]])
    assert.equal(isGroup(items, chosen), false);
  assert.deepEqual(groupOf([], 0), [0]);
});
test("picking adds and removes objects and whole groups", () => {
  const items = make(0, 1, 0, 1);
  assert.deepEqual(toggle(items, [2], 0), [0, 2]);
  assert.deepEqual(toggle(items, [2], 3), [1, 2, 3]);
  assert.deepEqual(toggle(items, [1, 2, 3], 1), [2]);
  // One object of a group brings in the rest first.
  assert.deepEqual(toggle(items, [1], 1), [1, 3]);
  assert.deepEqual(toggle(items, [2], 2), [2]);
});
test("grouping takes objects out of their old groups", () => {
  const items = make(1, 1, 0, 0);
  group(items, [2, 3]);
  assert.deepEqual(ids(items), [1, 1, 2, 2]);
  group(items, [1, 2, 3]);
  // The object left behind is not a group of one.
  assert.deepEqual(ids(items), [0, 3, 3, 3]);
  ungroup(items, [1, 2, 3]);
  assert.deepEqual(ids(items), [0, 0, 0, 0]);
  const rest = make(1, 2, 2);
  tidy(rest);
  assert.deepEqual(ids(rest), [0, 2, 2]);
});
test("copies of groups are new groups", () => {
  const items = make(1, 1, 2, 2, 0);
  const copies = duplicate(items, [0, 1, 2, 3, 4]);
  assert.deepEqual(ids(copies), [3, 3, 4, 4, 0]);
  assert.equal(copies[0].name, "Shape 0 copy");
  assert.deepEqual(ids(items), [1, 1, 2, 2, 0]);
  // A copy of one object from a group stands alone.
  assert.deepEqual(ids(duplicate(items, [1])), [0]);
});
test("copies of copies keep a name that fits", () => {
  let [item] = make(0);
  for (let i = 0; i < 300; i++) [item] = duplicate([item], [0]);
  assert.equal(item.name.length, 60);
  assert(item.name.endsWith(" copy"));
});
test("turning a selection leaves its middle in place", () => {
  const items = make(0, 0, 0);
  items[2].points = rectangle(40, 20);
  const chosen = [0, 1, 2];
  const from = { ...middle(items, chosen), angle: 0 };
  // The large shape counts eight times.
  assert.ok(Math.abs(from.x - 17) < 1e-9);
  const turned = items.map((o) => ({
    ...o,
    ...carry(from, { ...from, angle: 75 }, o),
  }));
  const after = middle(turned, chosen);
  assert.ok(Math.hypot(after.x - from.x, after.y - from.y) < 1e-9);
  // Every hole of a grid counts.
  items[0].grid = { columns: 4, rows: 2, wall: 2 };
  assert.ok(Math.abs(middle(items, chosen).x - 170 / 17) < 1e-9);
});
test("a waiting arrangement follows deleted objects", () => {
  assert.equal(without(false, [0]), false);
  assert.deepEqual(without({ keep: 3, sets: [[3, 4, 6]] }, [1, 4]), {
    keep: 2,
    sets: [[2, 4]],
  });
  assert.deepEqual(without({ joined: 2 }, [2]), { joined: 2 });
});
