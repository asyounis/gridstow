import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { partCards, partIcon } from "../src/static/partCards.js";

const html = readFileSync(
  new URL("../src/static/index.html", import.meta.url),
  "utf8",
);
const between = (start, end) =>
  html.slice(html.indexOf(start), html.indexOf(end));

test("every part type has one large card with a picture", () => {
  const picker = between('id="emptyParts"', 'id="arrange"');
  // The fourth button opens the parts library.
  assert.equal(picker.match(/<button/g).length, 4);
  for (const [type, id] of Object.entries(partCards)) {
    const card = picker.split("<button").find((b) => b.includes(`id="${id}"`));
    assert(card, type);
    assert.match(card, new RegExp(`<img src="brand/[^"]+"[^]*${type} <b>`));
  }
});

test("the sidebar closes parts but does not add them", () => {
  const rail = between('id="rail"', 'id="emptyParts"');
  assert.match(rail, /id="closePart"/);
  assert.match(rail, /id="closeArrangement"/);
  assert.doesNotMatch(rail, /Add a part|brand\/part_/);
});

test("a part without a thumbnail uses the picture on its card", () => {
  globalThis.document = {
    getElementById: (id) => ({ querySelector: () => ({ src: id + ".png" }) }),
  };
  assert.equal(partIcon("Baseplate"), "cardPlate.png");
  assert.equal(partIcon("Box"), "cardBox.png");
  assert.equal(partIcon("Cutout"), "cardCutout.png");
});

test("people see layouts, never the older name", () => {
  const visible = html.replace(/<!--[^]*?-->|\b(id|for|class)="[^"]*"/g, "");
  assert.doesNotMatch(visible, /arrangement/i);
  const tools = between('id="layoutTools"', 'id="partsTitle"');
  assert.match(tools, /Rename<[^]*Duplicate<[^]*Delete<[^]*Close layout/);
});
