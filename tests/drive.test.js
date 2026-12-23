import { test, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";

// Vite supplies import.meta.env, so substitute the client ID to load the module.
const source = await readFile(
  new URL("../src/static/drive.js", import.meta.url),
  "utf8",
);
const code = source.replace(
  "import.meta.env.VITE_GOOGLE_CLIENT_ID",
  '"test-client"',
);
assert.notEqual(code, source);
const drive = await import("data:text/javascript," + encodeURIComponent(code));

const realFetch = globalThis.fetch;
after(() => {
  globalThis.fetch = realFetch;
  delete globalThis.window;
  delete globalThis.google;
});
let calls, replies, grant, allowed;
const file = (id, version, name = id + ".gridstow") => ({ id, version, name });
beforeEach(async () => {
  calls = [];
  grant = { access_token: "mock", expires_in: 3600 };
  allowed = true;
  globalThis.google = {
    accounts: {
      oauth2: {
        hasGrantedAllScopes: () => allowed,
        initTokenClient: ({ callback }) => ({
          requestAccessToken: () => callback(grant),
        }),
      },
    },
  };
  globalThis.window = { google: globalThis.google };
  globalThis.fetch = async (url, options) => {
    calls.push({ url: new URL(url), ...options });
    assert.ok(replies.length, "unexpected request " + url);
    const { status = 200, ...body } = replies.shift();
    return new Response(JSON.stringify(body), { status });
  };
  drive.disconnect();
  replies = [{ files: [{ id: "folder" }] }];
});
async function connect() {
  await drive.connect();
  calls = [];
}

test("connecting reuses the Gridstow folder or creates it", async () => {
  await drive.connect();
  assert.ok(drive.connected());
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers.Authorization, "Bearer mock");
  drive.disconnect();
  assert.ok(!drive.connected());
  calls = [];
  replies = [{ files: [] }, { id: "new" }];
  await drive.connect();
  assert.equal(calls[1].method, "POST");
  assert.equal(JSON.parse(calls[1].body).name, "Gridstow");
  assert.equal(drive.reference(file("a", "1")).folder, "new");
});
test("declined permission or a failed lookup leaves Drive disconnected", async () => {
  allowed = false;
  await assert.rejects(drive.connect(), /canceled or unavailable/);
  assert.ok(!drive.connected());
  allowed = true;
  replies = [{ status: 500 }];
  await assert.rejects(drive.connect(), /request failed \(500\)/);
  assert.ok(!drive.connected());
});
test("listing follows every page and ignores other files", async () => {
  await connect();
  replies = [
    { files: [file("a", "1"), file("b", "1", "b.txt")], nextPageToken: "p2" },
    { files: [file("c", "1")] },
  ];
  assert.deepEqual(
    (await drive.driveFiles()).map((f) => f.id),
    ["a", "c"],
  );
  assert.equal(calls[1].url.searchParams.get("pageToken"), "p2");
});
test("new projects are uploaded into the folder", async () => {
  await connect();
  replies = [{ id: "a", version: "1" }];
  const project = { version: 2, name: "Tiroir é", parts: [] };
  assert.deepEqual(await drive.upload(project), {
    id: "a",
    version: "1",
    folder: "folder",
  });
  const [{ method, body, url }] = calls;
  assert.equal(method, "POST");
  assert.ok(url.pathname.startsWith("/upload/"));
  const json = body.split("\r\n").filter((line) => line.startsWith("{"));
  assert.deepEqual(
    json.map((line) => JSON.parse(line)),
    [{ name: "Tiroir é.gridstow", parents: ["folder"] }, project],
  );
});
test("saving over a file requires the version that was opened", async () => {
  await connect();
  replies = [{ files: [file("a", "1")] }, { id: "a", version: "2" }];
  const link = drive.reference(file("a", "1"));
  const next = await drive.upload({ name: "A" }, link);
  assert.equal(calls[1].method, "PATCH");
  assert.equal(next.version, "2");
  // Each case must stop after the version check, without writing anything.
  for (const [files, stale] of [
    [[file("a", "3")], next],
    [[], next],
    [[file("a", "2")], { id: "a" }],
  ])
    for (const write of [
      () => drive.upload({ name: "A" }, stale),
      () => drive.trash(stale),
    ]) {
      calls = [];
      replies = [{ files }];
      await assert.rejects(write(), /changed or moved/);
      assert.equal(calls.length, 1);
    }
});
test("deleting moves the file to Trash", async () => {
  await connect();
  replies = [{ files: [file("a", "1")] }, {}];
  await drive.trash(file("a", "1"));
  assert.equal(calls[1].method, "PATCH");
  assert.deepEqual(JSON.parse(calls[1].body), { trashed: true });
});
test("expired sessions disconnect and ask to reconnect", async () => {
  await connect();
  replies = [{ status: 401 }];
  await assert.rejects(drive.download({ id: "a" }), /session expired/);
  assert.ok(!drive.connected());
  grant.expires_in = 0;
  replies = [];
  await assert.rejects(drive.connect(), /Reconnect Google Drive/);
  assert.equal(calls.length, 1);
  assert.ok(!drive.connected());
});
test("other failures keep the connection", async () => {
  await connect();
  replies = [{ status: 403 }];
  await assert.rejects(drive.download({ id: "a" }), /failed \(403\)/);
  assert.ok(drive.connected());
});
test("the library is a separate file that never shows up as a project", async () => {
  await connect();
  const library = file("l", "1", "My library.gridstowlib");
  replies = [
    { files: [file("a", "1"), library] },
    { files: [file("a", "1"), library] },
    { files: [library] },
    { id: "l", version: "2" },
  ];
  assert.deepEqual(
    (await drive.driveFiles()).map((f) => f.id),
    ["a"],
  );
  const [found] = await drive.driveFiles(".gridstowlib");
  assert.equal(found.id, "l");
  await drive.upload(
    { name: "My library" },
    drive.reference(found),
    ".gridstowlib",
  );
  assert.match(calls.at(-1).body, /"name":"My library\.gridstowlib"/);
});
