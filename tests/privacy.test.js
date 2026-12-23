import test from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import config from "../vite.config.js";

const root = new URL("../src/static/", import.meta.url);
const read = (name) => readFileSync(new URL(name, root), "utf8");
const page = read("privacy.html");
const code = readdirSync(root, { recursive: true })
  .filter((name) => name.endsWith(".js"))
  .map((name) => read(name).replace(/^\s*\/\/.*$/gm, ""))
  .join("\n");

test("the home screen links to a privacy page that ships with the build", () => {
  assert.match(read("index.html"), /<a href="privacy\.html"[^>]*>Privacy<\/a>/);
  assert(config.build.rollupOptions.input.includes("src/static/privacy.html"));
});

test("the privacy page loads nothing from other sites", () => {
  assert.doesNotMatch(page, /<(script|iframe)/i);
  for (const [, url] of page.matchAll(
    /<(?:img|link)[^>]*(?:src|href)="([^"]+)"/g,
  ))
    assert.doesNotMatch(url, /^(https?:)?\/\//);
});

// If one of these fails, update privacy.html to match what the app now does.
test("the app sets no cookies and stores only projects and saved parts", () => {
  assert.doesNotMatch(code, /document\.cookie|localStorage|sessionStorage/);
  assert.deepEqual(
    [...code.matchAll(/\bdatabase\("([^"]+)"/g)].map((m) => m[1]),
    ["gridstow", "gridstow-library"],
  );
  // Both go through database.js, so no other storage can go unnoticed.
  assert.equal(code.match(/indexedDB/g).length, 1);
});

test("the app contacts only Google, and only from the Drive module", () => {
  const hosts = (text) =>
    [...text.matchAll(/https:\/\/([\w.-]+)/g)].map((m) => m[1]);
  assert.deepEqual([...new Set(hosts(code))].sort(), [
    "accounts.google.com",
    "www.googleapis.com",
  ]);
  assert.deepEqual(hosts(code).length, hosts(read("drive.js")).length);
  assert.match(read("drive.js"), /auth\/drive\.file"/);
  const external = [
    ...read("index.html").matchAll(
      /<(?:script|img|link|iframe)[^>]*(?:src|href)="(?:https?:)?\/\/[^"]*"/g,
    ),
  ];
  assert.equal(external.length, 0);
});
