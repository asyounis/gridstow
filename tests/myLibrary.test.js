import { test } from "node:test";
import assert from "node:assert/strict";
import { pla } from "../src/static/colors.js";
import { defaultBox } from "../src/static/defaults.js";
import {
  covers,
  importing,
  kept,
  libraryFile,
  merge,
  readLibrary,
  readLibraryFile,
  saving,
} from "../src/static/library/saved.js";
import {
  filters,
  items,
  search,
  summary,
  valuesOf,
} from "../src/static/library/catalog.js";

const colors = Object.values(pla);
const box = (name, change = {}) => ({
  version: 1,
  type: "Box",
  name,
  unit: "U",
  print: { bedX: "256" },
  design: { ...defaultBox, ...change },
});
const save = (entries, part) => saving(entries, part, colors);
const add = (entries, part) => [...entries, save(entries, part).entry];
const names = (entries) => kept(entries).map(({ part }) => part.name);
const gone = ({ id, modified }) => ({
  id,
  modified: modified + 1,
  deleted: true,
});

test("a saved part survives a file with its own magnets, height and size", () => {
  const magnets = { size: "6x2" };
  const part = box("Bolts", {
    magnets,
    ownMagnets: true,
    ownHeight: false,
    freeMM: 35,
  });
  const { entry } = save([], { ...part, id: "project part" });
  assert.notEqual(entry.id, "project part");
  assert.equal(entry.part.id, undefined);
  entry.size = { cells: [3, 1.5], units: 6 };
  const [read] = readLibraryFile(JSON.stringify(libraryFile([entry])), colors);
  assert.deepEqual(read, entry);
  assert.deepEqual(read.part.design.magnets, magnets);
  assert.equal(read.part.design.ownHeight, false);
  assert.equal(read.part.design.freeMM, 35);
});
test("saving again skips an unchanged part and replaces a changed one", () => {
  const entries = add([], box("Bolts"));
  assert.deepEqual(save(entries, box("Bolts")), { same: true });
  const { replaces, entry } = save(entries, box("bolts", { width: 5 }));
  assert.equal(replaces, entries[0]);
  assert.equal(entry.id, entries[0].id);
  assert(entry.modified > entries[0].modified);
  assert.equal(save(entries, box("Nuts")).replaces, undefined);
  // A deleted part no longer holds its name.
  assert.equal(save([gone(entries[0])], box("Bolts")).replaces, undefined);
});
test("two copies combine, and the latest change to a part wins", () => {
  const [a, b, c] = ["A", "B", "C"].map((name) => add([], box(name))[0]);
  const renamed = {
    ...a,
    modified: a.modified + 5,
    part: { ...a.part, name: "A2" },
  };
  const here = [a, gone(b)],
    there = [renamed, b, c];
  for (const merged of [merge(here, there), merge(there, here)])
    assert.deepEqual(names(merged).sort(), ["A2", "C"]);
  const merged = merge(here, there);
  assert(!covers(there, merged));
  assert(covers(merged, there) === false);
  assert(covers(merged, merge(merged, there)));
});
test("importing adds only new parts and never replaces one", () => {
  const file = add(add([], box("Bolts")), box("Nuts"));
  assert.deepEqual(names(importing([], file).added), ["Bolts", "Nuts"]);
  assert.deepEqual(importing(file, file), { added: [], known: 2 });
  // The same part changed here since the file was made: keep both.
  const { entry } = save(file, box("Bolts", { width: 6 }));
  const mine = merge(file, [entry]);
  const { added, known } = importing(mine, file);
  assert.equal(known, 1);
  assert.deepEqual(names(added), ["Bolts 2"]);
  assert(!mine.some(({ id }) => id === added[0].id));
  // A second import finds that copy.
  assert.equal(importing([...mine, ...added], file).added.length, 0);
});
test("importing brings back a part that was deleted", () => {
  const file = add([], box("Bolts"));
  const mine = [gone(file[0])];
  const { added } = importing(mine, file);
  assert.deepEqual(names(merge(mine, added)), ["Bolts"]);
  assert.deepEqual(importing([], mine).added, []);
});
test("other, newer and damaged files are refused with a reason", () => {
  const refuse = (text, reason) =>
    assert.throws(() => readLibraryFile(text, colors), reason);
  refuse("nonsense", /isn't a Grid Stow library/);
  refuse('{"version":2,"name":"A","parts":[]}', /isn't a Grid Stow library/);
  refuse('{"library":2,"entries":[]}', /newer version/);
  const [entry] = add([], box("Bolts"));
  for (const bad of [
    { ...entry, id: "" },
    { ...entry, modified: "today" },
    { ...entry, modified: 1e300 },
    { ...entry, size: { cells: [1] } },
    { ...entry, size: { cells: [0, 1] } },
    { ...entry, size: { cells: [1, 101] } },
    { ...entry, size: { cells: [1, 1.3] } },
    { ...entry, size: { cells: [1, 1], units: -1 } },
    { ...entry, size: { cells: [1, 1], units: "<b>" } },
    { ...entry, part: { ...entry.part, type: "Lamp" } },
    { ...entry, part: undefined },
    null,
  ])
    assert.throws(
      () => readLibrary(libraryFile([bad]), colors),
      /damaged/,
      JSON.stringify(bad),
    );
  assert.throws(() => readLibrary(libraryFile([entry, entry]), colors));
});
test("saved parts can be searched and filtered, even without a size", () => {
  const item = (name, size) => ({ ...box(name), ...size, detail: "Box" });
  const wide = item("Zebra box", { cells: [11, 1], units: 3.5 });
  const unknown = item("Zebra tray");
  const list = [wide, unknown, ...items];
  const width = filters.find(({ id }) => id === "width");
  assert(valuesOf(width, list).includes(11));
  assert(valuesOf(width, list).every(Number.isFinite));
  assert.deepEqual([...search(list, "zebra").keys()], [wide, unknown]);
  assert.deepEqual(
    [...search(list, "zebra", { width: new Set([11]) }).keys()],
    [wide],
  );
  assert.equal(summary(wide), "11 × 1 cells · 3.5 U · Box");
  assert.equal(summary(unknown), "Box");
});
