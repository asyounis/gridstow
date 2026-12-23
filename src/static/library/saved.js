// The user's own parts, free of any storage or DOM. An entry is a part with an
// id and the time it last changed. A deleted part leaves only those two behind,
// so that other copies of the library learn about the deletion.
import { readProject } from "../projectFormat.js";
import { freeName } from "./catalog.js";

export const extension = ".gridstowlib";
export const libraryName = "My library";

function damaged() {
  throw Error("This library file is damaged and can't be opened.");
}
// What the part takes up. Empty cutouts have no size.
function readSize(size) {
  if (size === undefined) return {};
  const { cells, units } = size ?? {};
  const counts = Array.isArray(cells) && cells.length === 2;
  if (
    !counts ||
    !cells.every((n) => Number.isInteger(n * 2) && n > 0 && n <= 100)
  )
    damaged();
  if (units !== undefined && !(Number.isFinite(units) && units >= 0)) damaged();
  return { size: { cells: [...cells], ...(units == null ? {} : { units }) } };
}
// The latest time a Date can hold. Anything later could never be replaced by a
// newer change.
const latest = 8.64e15;
const clock = (n) => Number.isFinite(n) && n >= 0 && n < latest;

function readEntry(data, colors) {
  const { id, modified, deleted } = data ?? {};
  if (typeof id !== "string" || !id || id.length > 64 || !clock(modified))
    damaged();
  if (deleted) return { id, modified, deleted: true };
  return {
    id,
    modified,
    part: readProject(data.part, colors),
    ...readSize(data.size),
  };
}
// Rebuild every entry from known fields, like projects.
export function readLibrary(data, colors) {
  if (!Number.isInteger(data?.library) || !Array.isArray(data.entries))
    throw Error(
      `That isn't a Grid Stow library. Choose a file ending in ${extension}.`,
    );
  if (data.library > 1)
    throw Error(
      "This library was saved by a newer version of Grid Stow. Reload the page and try again.",
    );
  let entries;
  try {
    entries = data.entries.map((entry) => readEntry(entry, colors));
  } catch {
    damaged();
  }
  if (new Set(entries.map(({ id }) => id)).size !== entries.length) damaged();
  return entries;
}
export function readLibraryFile(text, colors) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    // Reported by readLibrary, together with JSON files from other apps.
  }
  return readLibrary(data, colors);
}
export const libraryFile = (entries) => ({
  library: 1,
  name: libraryName,
  entries,
});

export const kept = (entries) => entries.filter((entry) => !entry.deleted);

// Always later than the change it replaces, even if a clock was wrong.
export const after = (entry) =>
  Math.max((entry?.modified ?? 0) + 1, Date.now());

// Combine two copies of the library. The latest change to each part wins.
export function merge(ours, theirs) {
  const result = new Map(ours.map((entry) => [entry.id, entry]));
  for (const entry of theirs)
    if (!(result.get(entry.id)?.modified >= entry.modified))
      result.set(entry.id, entry);
  return [...result.values()];
}
// Whether every entry of `entries` is in `other` in the same version.
export function covers(other, entries) {
  const versions = new Map(other.map(({ id, modified }) => [id, modified]));
  return entries.every(({ id, modified }) => versions.get(id) === modified);
}

// Two parts are the same if only their names differ.
const content = ({ part: { type, design, unit, print } }) =>
  JSON.stringify([type, design, unit, print]);

// What to store for a part of a project. `replaces` is set when the library
// already has another part with this name.
export function saving(entries, part, colors) {
  const next = {
    part: readProject(JSON.parse(JSON.stringify(part)), colors),
  };
  const old = kept(entries).find(
    (entry) => entry.part.name.toLowerCase() === part.name.toLowerCase(),
  );
  if (old && content(old) === content(next)) return { same: true };
  return {
    replaces: old,
    entry: {
      id: old?.id ?? crypto.randomUUID(),
      modified: after(old),
      ...next,
    },
  };
}

// The parts of an imported file that the library doesn't have yet. Nothing in
// the library is replaced. Deleted parts in the file are ignored, and parts
// deleted here come back.
export function importing(entries, imported) {
  const used = new Map(entries.map((entry) => [entry.id, entry]));
  const library = kept(entries);
  const names = library.map(({ part }) => ({ name: part.name }));
  // The same design under another name is another part, unless it was renamed
  // here or came from an earlier import as "Name 2".
  const have = (entry) =>
    library.some(({ id, part }) => {
      const { name } = entry.part;
      const number = part.name.startsWith(name + " ")
        ? part.name.slice(name.length + 1)
        : "";
      return (
        (id === entry.id || part.name === name || /^\d+$/.test(number)) &&
        content({ part }) === content(entry)
      );
    });
  const added = [];
  let known = 0;
  for (const entry of kept(imported)) {
    if (have(entry)) {
      known++;
      continue;
    }
    const old = used.get(entry.id);
    const name = freeName(entry.part.name.slice(0, 76), names);
    names.push({ name });
    added.push({
      ...entry,
      id: old && !old.deleted ? crypto.randomUUID() : entry.id,
      modified: after(old),
      part: { ...entry.part, name },
    });
  }
  return { added, known };
}
