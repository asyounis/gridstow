import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import {
  arrowMove,
  arrowTurn,
  cellText,
  clampPoint,
  cornerText,
  drawerText,
  fieldName,
  fieldProblem,
  keepFocus,
  layoutText,
  previewText,
  recoverFocus,
} from "../src/static/access.js";

afterEach(() => delete globalThis.document);

test("arrow keys move by one, or ten with Shift", () => {
  assert.deepEqual(arrowMove({ key: "ArrowLeft" }), [-1, 0]);
  assert.deepEqual(arrowMove({ key: "ArrowDown", shiftKey: true }), [0, 10]);
  for (const e of [
    { key: "Tab" },
    { key: "toString" },
    { key: "ArrowUp", altKey: true },
    { key: "ArrowUp", metaKey: true },
  ])
    assert.equal(arrowMove(e), null);
});
test("a field goes by its label, without the controls inside it", () => {
  const text = (data) => ({ nodeType: 3, data });
  const field = (name, ...childNodes) => ({
    getAttribute: () => name,
    labels: childNodes.length ? [{ childNodes }] : [],
  });
  assert.equal(fieldName(field("Box height", text("Other"))), "Box height");
  assert.equal(
    fieldName(field(null, text("\n "), { nodeType: 1 }, text(" Size (mm)\n"))),
    "Size (mm)",
  );
  assert.equal(fieldName(field(null)), "This field");
});
test("arrow keys tip, roll and spin a 3D part in 5° steps", () => {
  assert.deepEqual(arrowTurn({ key: "ArrowDown" }), ["x", 5]);
  assert.deepEqual(arrowTurn({ key: "ArrowLeft" }), ["y", -5]);
  assert.deepEqual(arrowTurn({ key: "ArrowRight", shiftKey: true }), ["z", 5]);
  assert.equal(arrowTurn({ key: "Enter" }), null);
});
test("corners stay on the photo and report where they are", () => {
  assert.deepEqual(clampPoint([-5, 900], [400, 800]), [0, 799]);
  assert.deepEqual(clampPoint([12.5, 30], [400, 800]), [12.5, 30]);
  assert.equal(
    cornerText(1, [300, 80], [400, 800]),
    "Top right corner, 75% across, 10% down",
  );
});
test("a wrong field is named with its accepted range", () => {
  const field = { min: "1", max: "2000", step: "any", validity: {} };
  assert.equal(
    fieldProblem("Width (X)", field),
    "Width: enter a number from 1 to 2000.",
  );
  assert.equal(
    fieldProblem("Layer height (mm)\n  ", {
      min: "0.05",
      max: "0.6",
      step: "0.01",
      validity: { stepMismatch: true },
    }),
    "Layer height: enter a number from 0.05 to 0.6, in steps of 0.01.",
  );
  for (const [limits, range] of [
    [{ min: "0", max: "" }, "enter a number of 0 or more."],
    [{ min: "", max: "9" }, "enter a number up to 9."],
    [{ min: "", max: "" }, "enter a number."],
  ])
    assert.equal(
      fieldProblem("Size", { ...limits, step: "any", validity: {} }),
      "Size: " + range,
    );
});
test("the cutout layout lists objects, labels and conflicts", () => {
  const text = layoutText(
    {
      cols: 2,
      rows: 1,
      widthMM: 83.5,
      depthMM: 41.5,
      bad: [1],
      joined: [{ items: [0, 2] }],
      labels: [{ bad: true }, {}],
    },
    {
      items: [
        { name: "Pliers", x: 20.04, y: 20, angle: 0 },
        { name: "Knife", x: 25, y: 20, angle: 90 },
        { name: "Slot", x: 20, y: 30, angle: 0, group: 1 },
      ],
      labels: [{ text: "Tools", x: 40, y: 35, angle: 0 }, { text: "Unplaced" }],
    },
  );
  assert.equal(
    text,
    "Cutout layout, 2 × 1 cells, 83.5 × 41.5 mm. " +
      "Pliers, centered 20 mm from the left and 20 mm from the top, rotated 0°, joined with Slot. " +
      "Knife, centered 25 mm from the left and 20 mm from the top, rotated 90°, too close to another cutout. " +
      "Slot, centered 20 mm from the left and 30 mm from the top, rotated 0°, in group 1, joined with Pliers. " +
      "Label “Tools”, centered 40 mm from the left and 35 mm from the top, rotated 0°, in conflict",
  );
  assert.equal(layoutText(null, { items: [], labels: [] }), "Cutout layout");
});
test("the 3D preview describes the part, its size and the view", () => {
  const box = { type: "Box", widthMM: 125.5, depthMM: 83.5, view: "3D" };
  assert.equal(
    previewText({ ...box, height: 42 }),
    "Box preview, 125.5 × 83.5 mm, 42 mm tall, 3D view",
  );
  assert.equal(
    previewText({ ...box, height: 0 }),
    "Box preview, 125.5 × 83.5 mm, 3D view",
  );
});
test("the drawer lists where every part sits", () => {
  const grid = { width: 5, depth: 4 };
  const part = { layer: 2, x: 0, y: 3, spec: { name: "Screws" } };
  assert.equal(cellText(part), "layer 2, column 1, row 4");
  assert.equal(
    drawerText(grid, [part, { ...part, error: "No lip" }]),
    "Drawer, 5 × 4 cells. Screws, layer 2, column 1, row 4. " +
      "Screws, layer 2, column 1, row 4, does not fit here",
  );
  assert.equal(drawerText(grid, []), "Drawer, 5 × 4 cells. No parts placed");
});
test("focus returns to the first control that can still take it", () => {
  const control = (state = {}) => ({
    isConnected: true,
    shown: true,
    inert: false,
    matches: () => true,
    checkVisibility() {
      return this.shown;
    },
    closest() {
      return this.inert ? {} : null;
    },
    focus() {
      document.activeElement = this;
    },
    ...state,
  });
  const body = control();
  globalThis.document = { body, activeElement: body };
  const next = control();
  recoverFocus(
    null,
    undefined,
    control({ isConnected: false }),
    control({ shown: false }),
    control({ inert: true }),
    next,
  );
  assert.equal(document.activeElement, next);
  // A button that switched itself off no longer has it.
  document.activeElement = control({ disabled: true });
  recoverFocus(document.activeElement, next);
  assert.equal(document.activeElement, next);
  // A control that still works keeps the focus.
  recoverFocus(control());
  assert.equal(document.activeElement, next);
  const heading = control({ matches: () => false });
  next.shown = false;
  recoverFocus(heading);
  assert.equal(document.activeElement, heading);
  assert.equal(heading.tabIndex, -1);
});

test("focus moves on only if the click itself switched the button off", () => {
  const { window: before, setTimeout: timer } = globalThis;
  let captured, bubbled;
  const timers = [];
  const input = {
    isConnected: true,
    checkVisibility: () => true,
    closest: () => null,
    matches: () => true,
    focus: () => (globalThis.document.activeElement = input),
  };
  const step = { matches: () => true, querySelectorAll: () => [input] };
  const button = { disabled: false, parentElement: step };
  button.closest = () => button;
  globalThis.document = {
    body: {},
    addEventListener: (_, listener) => (captured = listener),
  };
  globalThis.window = {
    addEventListener: (_, listener) => (bubbled = listener),
  };
  globalThis.setTimeout = (run) => timers.push(run);
  const press = (handler, later) => {
    document.activeElement = document.body;
    button.disabled = false;
    captured({ detail: 0, target: button });
    handler();
    bubbled();
    later?.();
    for (const run of timers.splice(0)) run();
    return document.activeElement === input;
  };
  const off = () => (button.disabled = true);
  try {
    keepFocus();
    assert(press(off));
    assert(!press(() => {}));
    // Making a file switches the button off later, and back on by itself.
    assert(!press(() => {}, off));
  } finally {
    globalThis.setTimeout = timer;
    globalThis.window = before;
  }
});
