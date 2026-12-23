import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { confirmAction } from "../src/static/confirm.js";

let elements;
beforeEach(() => {
  elements = {
    confirm: {
      returnValue: "",
      showModal() {
        this.open = true;
      },
      // Like a browser, Escape closes without touching returnValue.
      close(value) {
        if (value !== undefined) this.returnValue = value;
        this.open = false;
        this.onclose();
      },
    },
    confirmTitle: {},
    confirmMessage: {},
    confirmAction: {},
  };
  globalThis.document = { getElementById: (id) => elements[id] };
});
const ask = () =>
  confirmAction({
    title: 'Delete "Box 1"?',
    message: "The part is removed.",
    action: "Delete part",
  });

test("show the question and name the action on the button", async () => {
  const answer = ask();
  assert(elements.confirm.open);
  assert.equal(elements.confirmTitle.textContent, 'Delete "Box 1"?');
  assert.equal(elements.confirmMessage.textContent, "The part is removed.");
  assert.equal(elements.confirmAction.textContent, "Delete part");
  elements.confirm.close("yes");
  assert.equal(await answer, true);
});
test("Cancel means no", async () => {
  const answer = ask();
  elements.confirm.close("");
  assert.equal(await answer, false);
});
test("Escape means no, even after an earlier yes", async () => {
  const first = ask();
  elements.confirm.close("yes");
  assert.equal(await first, true);
  const second = ask();
  elements.confirm.close();
  assert.equal(await second, false);
});
test("the app never opens a browser popup", () => {
  const folder = new URL("../src/static/", import.meta.url);
  for (const file of readdirSync(folder).filter((f) => f.endsWith(".js")))
    assert.doesNotMatch(
      readFileSync(new URL(file, folder), "utf8"),
      /(^|[^\w.$]|window\.)(alert|confirm|prompt)\(/m,
      file,
    );
});
