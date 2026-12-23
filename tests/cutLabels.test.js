import { test } from "node:test";
import assert from "node:assert/strict";
import { rowCenter } from "../src/static/cutLabels.js";

test("a label on a new row sits in the middle of that row", () => {
  const tray = { widthMM: 125.5, depthMM: 83.5 };
  assert.deepEqual(rowCenter(tray, {}), { x: 62.75, y: 104.5 });
  assert.deepEqual(rowCenter(tray, { pitch: 50 }), { x: 62.75, y: 108.5 });
});
