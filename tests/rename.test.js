import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { finishRename, rename } from "../src/static/rename.js";

let input, target, opener, names;
beforeEach(() => {
  names = [];
  opener = { focused: false, focus: () => (opener.focused = true) };
  target = {
    localName: "button",
    offsetHeight: 38,
    hidden: false,
    closest: () => null,
    after: (el) => (input = el),
  };
  globalThis.document = {
    activeElement: opener,
    createElement: () => ({
      style: {},
      setAttribute() {},
      focus() {},
      select() {},
      // Browsers can fire blur while removing a focused field.
      remove() {
        this.removed = true;
        this.onblur();
      },
    }),
  };
  rename(target, "Part name", "Box 1", (name) => names.push(name));
});
function press(key, isComposing = false) {
  input.onkeydown({ key, isComposing, preventDefault() {} });
}

test("replace the name with a field holding the current name", () => {
  assert(target.hidden);
  assert.equal(input.value, "Box 1");
  assert.equal(input.maxLength, 80);
});
test("Enter saves the trimmed name once and restores focus", () => {
  input.value = "  Screws ";
  press("Enter");
  assert.deepEqual(names, ["Screws"]);
  assert(input.removed && !target.hidden && opener.focused);
});
test("leaving the field saves the name", () => {
  input.value = "Bolts";
  input.onblur();
  assert.deepEqual(names, ["Bolts"]);
});
test("Escape, empty and unchanged names keep the old one", () => {
  input.value = "Discarded";
  press("Escape");
  for (const value of ["   ", "Box 1"]) {
    rename(target, "Part name", "Box 1", (name) => names.push(name));
    input.value = value;
    press("Enter");
  }
  assert.deepEqual(names, []);
  assert(!target.hidden);
});
test("Enter during text composition does not end the rename", () => {
  press("Enter", true);
  assert(!input.removed);
  finishRename();
  assert(input.removed);
});
test("starting another rename saves the first", () => {
  input.value = "Nuts";
  rename(target, "Part name", "Box 2", () => {});
  assert.deepEqual(names, ["Nuts"]);
  finishRename();
});
