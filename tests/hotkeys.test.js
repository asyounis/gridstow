import { test } from "node:test";
import assert from "node:assert/strict";
import { hotkey, needsSelection } from "../src/static/hotkeys.js";

test("letters work only while the drawer has focus", () => {
  for (const [key, action] of [
    ["r", "rotate"],
    ["R", "rotate"],
    ["d", "duplicate"],
    ["h", "hideAbove"],
    ["t", "view"],
  ]) {
    assert.equal(hotkey({ key }, true), action);
    assert.equal(hotkey({ key }, false), undefined);
  }
  assert.equal(hotkey({ key: "x" }, true), undefined);
});
test("arrows move, and with Shift they change layer", () => {
  assert.equal(hotkey({ key: "ArrowUp" }), "back");
  assert.equal(hotkey({ key: "ArrowLeft", repeat: true }), "left");
  assert.equal(hotkey({ key: "ArrowUp", shiftKey: true }), "layerUp");
  assert.equal(hotkey({ key: "ArrowDown", shiftKey: true }), "layerDown");
  assert.equal(hotkey({ key: "ArrowLeft", shiftKey: true }), undefined);
});
test("browser shortcuts and held keys are left alone", () => {
  assert.equal(hotkey({ key: "z", metaKey: true }), "undo");
  assert.equal(hotkey({ key: "Z", ctrlKey: true, shiftKey: true }), undefined);
  for (const key of ["r", "d", "t", "h"])
    assert.equal(hotkey({ key, ctrlKey: true }, true), undefined);
  assert.equal(hotkey({ key: "ArrowLeft", altKey: true }), undefined);
  assert.equal(hotkey({ key: "d", repeat: true }, true), undefined);
  assert.equal(hotkey({ key: "Delete", repeat: true }), undefined);
});
test("only part actions need a selected part", () => {
  assert(needsSelection.has("rotate") && needsSelection.has("left"));
  assert(!needsSelection.has("undo") && !needsSelection.has("layerUp"));
});
