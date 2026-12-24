import { test, after } from "node:test";
import assert from "node:assert/strict";
import { database, keepStorage } from "../src/static/database.js";

after(() => delete globalThis.indexedDB);

test("a failed or closed connection is opened again", async () => {
  let works = false,
    opened = 0;
  globalThis.indexedDB = {
    open(name, version) {
      assert.deepEqual([name, version], ["test", 1]);
      opened++;
      const request = { result: { opened } };
      queueMicrotask(() => (works ? request.onsuccess() : request.onerror()));
      return request;
    },
  };
  const open = database("test", "things");
  await assert.rejects(open(), /Local storage unavailable/);
  works = true;
  const first = await open();
  assert.equal(await open(), first);
  assert.equal(opened, 2);
  first.onclose();
  assert.notEqual(await open(), first);
  assert.equal(opened, 3);
});
test("the browser is asked once to keep saved projects", async () => {
  let kept = false,
    asked = 0;
  const manager = {
    persisted: async () => kept,
    persist: async () => {
      asked++;
      return (kept = true);
    },
  };
  assert.equal(await keepStorage(manager), true);
  assert.equal(await keepStorage(manager), true);
  assert.equal(asked, 1);
});
test("a browser that can't keep projects doesn't stop a save", async () => {
  assert.equal(await keepStorage(undefined), false);
  const refuse = async () => {
    throw Error("Not allowed");
  };
  assert.equal(await keepStorage({ persisted: refuse }), false);
});
