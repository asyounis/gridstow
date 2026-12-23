// Keeps the user's own parts in this browser, and in one Google Drive file once
// they ask for it. It has its own database, so a tab still running an older
// version of the app can't block it from opening.
import * as drive from "../drive.js";
import { pla } from "../colors.js";
import {
  after,
  covers,
  extension,
  kept,
  libraryFile,
  libraryName,
  merge,
  readLibrary,
} from "./saved.js";

const colors = Object.values(pla);
let database;
async function transaction(mode, work) {
  database ??= new Promise((resolve, reject) => {
    const open = indexedDB.open("gridstow-library", 1);
    open.onupgradeneeded = () =>
      open.result.createObjectStore("parts", { keyPath: "id" });
    open.onsuccess = () => resolve(open.result);
    open.onerror = () => reject(open.error);
  }).catch(() => {
    database = undefined;
    throw Error("Local storage unavailable. Check browser permissions.");
  });
  const db = await database;
  return new Promise((resolve, reject) => {
    const tx = db.transaction("parts", mode);
    const result = work(tx.objectStore("parts"));
    tx.oncomplete = () => resolve(result?.result);
    tx.onabort = () => reject(tx.error ?? Error("Could not save the library."));
  });
}
export async function all() {
  const entries = await transaction("readonly", (store) => store.getAll());
  // One unreadable part must not hide the others.
  return entries.flatMap((entry) => {
    try {
      return readLibrary(libraryFile([entry]), colors);
    } catch {
      return [];
    }
  });
}
// Another tab may have saved a later change, which stays.
export function put(entries) {
  return transaction("readwrite", (store) => {
    for (const entry of entries) {
      const stored = store.get(entry.id);
      stored.onsuccess = () => {
        if (!(stored.result?.modified >= entry.modified)) store.put(entry);
      };
    }
  });
}
async function change(id, edit) {
  const entry = kept(await all()).find((entry) => entry.id === id);
  if (!entry) return;
  const modified = after(entry);
  await put([{ ...edit(entry), id, modified }]);
  return modified;
}
export const renamePart = (id, name) =>
  change(id, (entry) => ({ ...entry, part: { ...entry.part, name } }));
export const removePart = (id) => change(id, () => ({ deleted: true }));

// Combine this browser's library with the one in Drive. Without `create`, a
// Drive that has no library yet is left alone. Returns whether it has one.
async function exchange(create) {
  const files = (await drive.driveFiles(extension)).filter(
    (file) => file.name === libraryName + extension,
  );
  if (!files.length && !create) return false;
  let theirs = [];
  for (const file of files)
    theirs = merge(theirs, readLibrary(await drive.download(file), colors));
  await put(theirs);
  const merged = merge(await all(), theirs);
  if (!files.length || !covers(theirs, merged))
    await drive.upload(
      libraryFile(merged),
      files.length ? drive.reference(files[0]) : undefined,
      extension,
    );
  return true;
}
let last = Promise.resolve();
// One at a time, so two quick changes can't both create the file.
export function sync(create = false) {
  const next = last.then(async () => {
    if (!drive.connected()) return false;
    try {
      return await exchange(create);
    } catch (error) {
      // Another device may have saved in between. Combine with its version.
      if (!/changed or moved/.test(error.message)) throw error;
      return exchange(create);
    }
  });
  last = next.catch(() => {});
  return next;
}
