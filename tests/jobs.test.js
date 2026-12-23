import { test } from "node:test";
import assert from "node:assert/strict";
import { job, cancelJob, onBusy } from "../src/static/api.js";

test("cancel, restart, ignore stale responses and preserve queued exports", async (t) => {
  const workers = [];
  globalThis.Worker = class {
    constructor() {
      workers.push(this);
    }
    postMessage(msg) {
      this.message = msg;
    }
    terminate() {
      this.stopped = true;
    }
    respond(value) {
      this.onmessage({ data: { id: this.message.id, value } });
    }
  };
  t.after(() => delete globalThis.Worker);
  const first = job("plan", {}, "box");
  const old = job("plan", {}, "box");
  const params = { box: { width: 3 } };
  const download = job("download", params);
  params.box.width = 4;
  const latest = job("plan", params, "box");
  await assert.rejects(old, /superseded/);
  cancelJob();
  await assert.rejects(first, /cancelled/);
  assert.ok(workers[0].stopped);
  workers[0].respond("discard");
  assert.equal(workers[1].message.data.box.width, 3);
  workers[1].respond("saved");
  assert.equal(await download, "saved");
  assert.equal(workers[1].message.data.box.width, 4);
  workers[1].onerror();
  await assert.rejects(latest, /generator/);
  const recovery = job("layout", {});
  workers[2].respond("ok");
  assert.equal(await recovery, "ok");
});
test("slow jobs show progress, then time out and recover", async (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const workers = [],
    messages = [];
  globalThis.Worker = class {
    constructor() {
      workers.push(this);
    }
    postMessage(msg) {
      this.message = msg;
    }
    terminate() {}
  };
  onBusy((message) => messages.push(message));
  t.after(() => {
    onBusy(() => {});
    delete globalThis.Worker;
  });
  // The worker left by the previous test is reused until something resets it.
  const stuck = job("download", {});
  t.mock.timers.tick(599);
  assert.deepEqual(messages, []);
  t.mock.timers.tick(1);
  assert.deepEqual(messages, ["Preparing download…"]);
  t.mock.timers.tick(59400);
  await assert.rejects(stuck, /timed out/);
  assert.equal(messages.at(-1), "");
  const thumbnail = job("plan", {}, "thumbnail");
  messages.length = 0;
  t.mock.timers.tick(1000);
  assert.deepEqual(messages, []);
  const [worker] = workers;
  worker.onmessage({ data: { id: worker.message.id, error: "Bad design." } });
  await assert.rejects(thumbnail, /Bad design/);
  const next = job("plan", {});
  worker.onmessageerror();
  await assert.rejects(next, /Unable to read the result/);
});
test("cancelling a channel leaves other jobs running", async (t) => {
  const workers = [];
  globalThis.Worker = class {
    constructor() {
      workers.push(this);
    }
    postMessage(msg) {
      this.message = msg;
    }
    terminate() {
      this.stopped = true;
    }
  };
  t.after(() => delete globalThis.Worker);
  const preview = job("plan", {}, "box");
  const models = job("pieces", {}, "models");
  cancelJob("models");
  await assert.rejects(models, /cancelled/);
  const [worker] = workers;
  assert(!worker.stopped);
  worker.onmessage({ data: { id: worker.message.id, value: "ok" } });
  assert.equal(await preview, "ok");
  const active = job("pieces", {}, "models");
  cancelJob("models");
  await assert.rejects(active, /cancelled/);
  assert(worker.stopped);
});
