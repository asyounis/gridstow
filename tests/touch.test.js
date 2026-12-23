import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  adaptPage,
  isIOS,
  magnified,
  nearestPoint,
} from "../src/static/touch.js";

const html = readFileSync(
  new URL("../src/static/index.html", import.meta.url),
  "utf8",
);

test("iPads count as iOS although they report a Mac", () => {
  assert(isIOS({ platform: "iPhone", maxTouchPoints: 5 }));
  assert(isIOS({ platform: "MacIntel", maxTouchPoints: 5 }));
  assert(!isIOS({ platform: "MacIntel", maxTouchPoints: 0 }));
  assert(!isIOS({ platform: "Linux armv8l", maxTouchPoints: 5 }));
  assert(!isIOS({}));
});
test("a finger picks the nearest corner within reach", () => {
  const corners = [
    [0, 0],
    [100, 0],
    [100, 80],
  ];
  assert.equal(nearestPoint([90, 10], corners, 32), 1);
  assert.equal(nearestPoint([90, 45], corners, 200), 2);
  assert.equal(nearestPoint([50, 40], corners, 32), -1);
  assert.equal(nearestPoint([0, 32], corners, 32), 0);
});
test("the magnifier centers on the corner and enlarges what is on screen", () => {
  // At half a screen pixel per photo pixel, 120 pixels at 3x show 80.
  assert.deepEqual(magnified([400, 300], 0.5, 120), [360, 260, 80, 80]);
  assert.deepEqual(magnified([400, 300], 0.5, 120, 6), [380, 280, 40, 40]);
});
test("words about clicks and keys change only for touch", () => {
  const page = () => {
    const hint = { textContent: "Click", dataset: { touch: "Tap" } };
    const file = {
      accept: ".gridstow",
      removeAttribute(name) {
        delete this[name];
      },
    };
    return {
      hint,
      file,
      querySelectorAll: (selector) =>
        selector === "[data-touch]" ? [hint] : [file],
    };
  };
  const mouse = page();
  adaptPage(mouse, false, { platform: "Win32" });
  assert.equal(mouse.hint.textContent, "Click");
  assert.equal(mouse.file.accept, ".gridstow");
  const android = page();
  adaptPage(android, true, { platform: "Linux armv8l", maxTouchPoints: 5 });
  assert.equal(android.hint.textContent, "Tap");
  assert.equal(android.file.accept, ".gridstow");
  const iphone = page();
  adaptPage(iphone, true, { platform: "iPhone", maxTouchPoints: 5 });
  assert.equal(iphone.file.accept, undefined);
});
test("words for touch mention no mouse or keyboard", () => {
  const words = [...html.matchAll(/data-touch="([^"]*)"/g)].map((m) => m[1]);
  assert(words.length > 8);
  for (const text of words)
    assert.doesNotMatch(text, /click|press|hold|shift|arrow|\bR\b/i);
});
