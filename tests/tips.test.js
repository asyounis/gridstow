import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { assumptions } from "../src/static/estimate.js";
import { tipPlace, tips } from "../src/static/tips.js";

const html = readFileSync(
  new URL("../src/static/index.html", import.meta.url),
  "utf8",
);

test("each ? is short, and reads as sentences", () => {
  for (const [id, text] of Object.entries(tips)) {
    if (text === assumptions) continue;
    assert(text.length <= 180, `${id} has ${text.length} characters`);
    assert.match(text, /^[A-Z].*\.$/, id);
    assert(text.split(/[.?!] /).length <= 3, id + " is too long");
  }
});

test("each ? belongs to a setting", () => {
  // These controls are made by the editors. The browser test finds them.
  const made = /^(cut-|riser-|(plate|box|riser|cut|project)(Magnets|Walls)-)/;
  for (const id of Object.keys(tips))
    if (!made.test(id)) assert(html.includes(`id="${id}"`), id);
});

test("tips stay on the screen", () => {
  const tip = { width: 270, height: 80 };
  const at = (left, top) =>
    tipPlace(
      { left, top, width: 24, height: 24, bottom: top + 24 },
      tip,
      [400, 600],
    );
  assert.deepEqual(at(188, 300), { left: 65, top: 216 });
  assert.equal(at(5, 300).left, 8);
  assert.equal(at(370, 300).left, 122);
  // There is no room above it.
  assert.equal(at(188, 20).top, 48);
});
