import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { defaultBox } from "../src/static/defaults.js";
import { libraryFile, libraryName } from "../src/static/library/saved.js";

// Drive needs Vite and a browser, so put a small one in its place.
const hooks = registerHooks({
  load: (url, context, next) =>
    url.endsWith("/static/drive.js")
      ? {
          format: "module",
          shortCircuit: true,
          source: ["connected", "driveFiles", "download", "reference", "upload"]
            .map(
              (name) => `export const ${name} = (...a) => fake.${name}(...a);`,
            )
            .join("\n"),
        }
      : next(url, context),
});
// What this browser and Drive hold.
const local = new Map();
let files, uploads, online, beforeUpload;
const copy = (value) => structuredClone(value);
globalThis.fake = {
  connected: () => online,
  driveFiles: async (extension) =>
    files.map(({ id, version }) => ({
      id,
      version,
      name: libraryName + extension,
    })),
  download: async ({ id }) => copy(files.find((f) => f.id === id).content),
  reference: ({ id, version }) => ({ id, version }),
  async upload(content, link) {
    beforeUpload?.();
    const file = files.find((f) => f.id === link?.id);
    if (link && file.version !== link.version)
      throw Error("Drive file changed or moved.");
    uploads++;
    if (file) Object.assign(file, { content, version: file.version + 1 });
    else files.push({ id: "f" + files.length, version: 1, content });
  },
};
// Just enough of IndexedDB for one store.
const request = (result) => {
  const made = { result };
  queueMicrotask(() => made.onsuccess?.());
  return made;
};
globalThis.indexedDB = {
  open: () =>
    request({
      transaction() {
        const tx = {
          objectStore: () => ({
            getAll: () => request(copy([...local.values()])),
            get: (id) => request(copy(local.get(id))),
            put: (entry) => local.set(entry.id, copy(entry)),
          }),
        };
        setImmediate(() => tx.oncomplete());
        return tx;
      },
    }),
};
const store = await import("../src/static/library/store.js");
after(() => {
  hooks.deregister();
  delete globalThis.fake;
  delete globalThis.indexedDB;
});

const entry = (id, modified = 1, name = id) => ({
  id,
  modified,
  part: {
    version: 1,
    type: "Box",
    name,
    unit: "U",
    print: {},
    design: { ...defaultBox },
  },
});
const library = (...entries) => libraryFile(entries);
const names = async () =>
  (await store.all()).map((e) => (e.deleted ? "-" : e.part.name)).sort();
const inDrive = (i = 0) =>
  files[i].content.entries.map((e) => (e.deleted ? "-" : e.part.name)).sort();
beforeEach(() => {
  local.clear();
  files = [];
  uploads = 0;
  online = true;
  beforeUpload = null;
});

test("an unreadable part doesn't hide the others", async () => {
  await store.put([entry("a"), entry("b")]);
  local.get("a").part.design = {};
  assert.deepEqual(await names(), ["b"]);
});
test("an older copy never replaces a later change", async () => {
  await store.put([entry("a", 5, "New")]);
  await store.put([entry("a", 4, "Old")]);
  assert.deepEqual(await names(), ["New"]);
  await store.put([entry("a", 6, "Newer")]);
  assert.deepEqual(await names(), ["Newer"]);
});
test("a renamed or removed part counts as changed later", async () => {
  // Another device's clock can be ahead of this one.
  const ahead = Date.now() + 1e6;
  await store.put([entry("a", ahead)]);
  const renamed = await store.renamePart("a", "Bolts");
  assert(renamed > ahead);
  assert.deepEqual(await names(), ["Bolts"]);
  assert((await store.removePart("a")) > renamed);
  assert.deepEqual(await names(), ["-"]);
  assert.equal(local.get("a").part, undefined);
  assert.equal(await store.renamePart("a", "Back"), undefined);
});
test("Drive is only used once it is connected and asked for", async () => {
  await store.put([entry("a")]);
  online = false;
  assert.equal(await store.sync(true), false);
  online = true;
  assert.equal(await store.sync(), false);
  assert.deepEqual(files, []);
  assert.equal(await store.sync(true), true);
  assert.deepEqual(inDrive(), ["a"]);
});
test("syncing combines both sides and uploads only what is new", async () => {
  files = [{ id: "f", version: 1, content: library(entry("b"), entry("c")) }];
  await store.put([entry("a"), { id: "c", modified: 2, deleted: true }]);
  assert.equal(await store.sync(), true);
  assert.deepEqual(await names(), ["-", "a", "b"]);
  assert.deepEqual(inDrive(), ["-", "a", "b"]);
  await store.sync();
  assert.equal(uploads, 1);
});
test("two quick syncs create one file", async () => {
  await store.put([entry("a")]);
  await Promise.all([store.sync(true), store.sync(true)]);
  assert.equal(files.length, 1);
});
test("two library files in Drive are both read", async () => {
  files = ["a", "b"].map((id) => ({
    id,
    version: 1,
    content: library(entry(id)),
  }));
  await store.sync();
  assert.deepEqual(await names(), ["a", "b"]);
});
test("a change from another device during a sync is kept", async () => {
  files = [{ id: "f", version: 1, content: library(entry("a")) }];
  await store.put([entry("mine")]);
  beforeUpload = () => {
    beforeUpload = null;
    files[0] = { id: "f", version: 2, content: library(entry("theirs")) };
  };
  assert.equal(await store.sync(), true);
  assert.deepEqual(inDrive(), ["a", "mine", "theirs"]);
  assert.deepEqual(await names(), ["a", "mine", "theirs"]);
});
test("a failed sync says so and the next one still works", async () => {
  await store.put([entry("a")]);
  beforeUpload = () => {
    throw Error("Google Drive request failed (500).");
  };
  await assert.rejects(store.sync(true), /failed \(500\)/);
  assert.deepEqual(await names(), ["a"]);
  beforeUpload = null;
  assert.equal(await store.sync(true), true);
  assert.deepEqual(inDrive(), ["a"]);
});
