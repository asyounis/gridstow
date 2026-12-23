import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const html = readFileSync(
  new URL("../src/static/index.html", import.meta.url),
  "utf8",
);
// Button names inside the first element that starts with this markup.
function buttons(start, end) {
  const from = html.indexOf(start);
  assert.ok(from >= 0, `${start} is missing`);
  const section = html.slice(from, html.indexOf(end, from));
  return [...section.matchAll(/<button[^>]*>([^<]*)</g)].map(([, name]) =>
    name.trim(),
  );
}

test("the add grid lists the ways to add a pocket", () => {
  assert.deepEqual(buttons('id="addPocket"', "</div>"), [
    "Upload image",
    "Upload STL",
    "Add rectangle",
    "Add circle",
    "Add hexagon",
    "Add slot",
    "Add hole grid",
  ]);
});
test("whole-layout actions have their own section", () => {
  assert.deepEqual(buttons('id="cutArrange"', "</fieldset>"), [
    "Auto arrange",
    "Fit layout",
  ]);
});
