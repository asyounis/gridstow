import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { partIcon } from "../src/static/partCards.js";

const html = readFileSync(
  new URL("../src/static/index.html", import.meta.url),
  "utf8",
);
const between = (start, end) =>
  html.slice(html.indexOf(start), html.indexOf(end));

test("a part without a thumbnail uses the picture on its card", () => {
  globalThis.document = {
    getElementById: (id) => ({ querySelector: () => ({ src: id + ".png" }) }),
  };
  assert.equal(partIcon("Baseplate"), "cardPlate.png");
  assert.equal(partIcon("Box"), "cardBox.png");
  assert.equal(partIcon("Riser"), "cardRiser.png");
  assert.equal(partIcon("Cutout"), "cardCutout.png");
});

test("people see layouts, never the older name", () => {
  const visible = html.replace(/<!--[^]*?-->|\b(id|for|class)="[^"]*"/g, "");
  assert.doesNotMatch(visible, /arrangement/i);
  const tools = between('id="layoutTools"', 'id="partsTitle"');
  assert.match(tools, /Rename<[^]*Duplicate<[^]*Delete<[^]*Close layout/);
});
