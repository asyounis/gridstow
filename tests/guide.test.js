import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { pictureGuide } from "../src/static/guide.js";

const folder = new URL("../src/static/", import.meta.url);
const html = readFileSync(new URL("index.html", folder), "utf8");
function read(id) {
  const from = html.indexOf(`<dialog id="${id}" class="guide"`);
  assert(from > 0, `${id} is missing`);
  const guide = html.slice(from, html.indexOf("</dialog>", from));
  const figures = guide.match(/<figure>[\s\S]*?<\/figure>/g);
  return {
    guide,
    figures,
    titles: figures.map((f) => f.match(/<h2>([^<]+)<\/h2>/)[1]),
  };
}
const guides = { helpGuide: read("helpGuide"), cutGuide: read("cutGuide") };
const { titles } = guides.cutGuide;

// Just enough of an element for the guide to run without a browser.
function element(text = "") {
  return {
    textContent: text,
    children: [],
    attributes: {},
    append(child) {
      this.children.push(child);
    },
    setAttribute(name, value) {
      this.attributes[name] = value;
    },
    removeAttribute(name) {
      delete this.attributes[name];
    },
    showModal() {
      this.open = true;
    },
    close() {
      this.open = false;
    },
  };
}
let $, dialog, opener, second;
beforeEach(() => {
  const elements = {};
  $ = (name) => (elements[name] ??= element());
  globalThis.document = { createElement: () => element() };
  $("guideSteps").children = titles.map((title) => ({
    querySelector: () => ({ textContent: title }),
  }));
  opener = element();
  second = element();
  dialog = element();
  dialog.querySelector = (selector) => $(selector.slice(1));
  pictureGuide(dialog, opener, second);
});
const links = () => $("guideList").children.map((row) => row.children[0]);
const shown = () => {
  const visible = $("guideSteps").children.flatMap((f, i) =>
    f.hidden ? [] : [i],
  );
  const current = links().flatMap((link, i) =>
    link.attributes["aria-current"] ? [i] : [],
  );
  assert.deepEqual(visible, current);
  assert.equal(visible.length, 1);
  return visible[0];
};

test("each button opens the guide and × closes it", () => {
  for (const button of [opener, second]) {
    button.onclick();
    assert(dialog.open);
    $("closeGuide").onclick();
    assert(!dialog.open);
  }
});
test("the tutorial covers every kind of part, the library, layouts and printing", () => {
  assert.deepEqual(guides.helpGuide.titles, [
    "See what you can make",
    "Start a project",
    "Add parts",
    "Fit a baseplate",
    "Make a box",
    "Trace your tools",
    "Add from the library",
    "Add magnets",
    "Try a layout",
    "Look around in 3D",
    "Print your parts",
  ]);
  for (const id of ["help", "firstTutorial"])
    assert.match(
      html,
      new RegExp(`<button id="${id}"[^>]*>[^\\n]*Show tutorial<`),
    );
});
for (const [id, { guide, figures }] of Object.entries(guides)) {
  test(`${id}: every step has its own picture, alt text and instructions`, () => {
    const pictures = figures.map((figure) => {
      const [, src] = figure.match(/<img src="([^"]+)"/);
      assert(existsSync(new URL(src, folder)), `${src} is missing`);
      assert.match(figure, /alt="[^"]+"/);
      assert.match(figure, /<(p|li)>(<b>)?[^<]+/);
      return src;
    });
    assert.equal(new Set(pictures).size, figures.length);
  });
  test(`${id}: buttons named in the guide exist in the app`, () => {
    let app = html;
    for (const other of Object.values(guides))
      app = app.replace(other.guide, "");
    // These sections are made in code.
    for (const name of ["walls.js", "magnets.js"])
      app += readFileSync(new URL(name, folder), "utf8");
    app = app.replace(/\s+/g, " ");
    for (const [, name] of guide.matchAll(/<b>([^<]+)<\/b>/g)) {
      // The ? buttons are made from tips.js.
      if (name === "?") continue;
      const text = name.replace("+", "\\+");
      assert(
        new RegExp(`> ?(?:\\+ )?${text}(?: \\(mm\\))?(?: →)? ?<`).test(app) ||
          // The number fields of a pocket are made by the editor.
          readFileSync(new URL("cutout.js", folder), "utf8").includes(
            `"${name} (mm)"`,
          ),
        `${name} is not in the app`,
      );
    }
  });
}
test("Next and Back walk through the steps", () => {
  assert.deepEqual(
    links().map((link) => link.textContent),
    titles,
  );
  assert.equal(shown(), 0);
  $("guideBack").onclick();
  assert.equal(shown(), 0);
  assert.equal($("guideBack").attributes["aria-disabled"], "true");
  $("guideNext").onclick();
  assert.equal(shown(), 1);
  assert.equal($("guideBack").attributes["aria-disabled"], "false");
  assert.equal($("guideCount").textContent, `Step 2 of ${titles.length}`);
  $("guideBack").onclick();
  assert.equal(shown(), 0);
});
test("a step can be opened from the list and is kept after closing", () => {
  links()[4].onclick();
  $("closeGuide").onclick();
  opener.onclick();
  assert.equal(shown(), 4);
});
test("Done closes the guide and starts over next time", () => {
  opener.onclick();
  links().at(-1).onclick();
  assert.equal($("guideNext").textContent, "Done");
  $("guideNext").onclick();
  assert(!dialog.open);
  assert.equal(shown(), 0);
  assert.equal($("guideNext").textContent, "Next");
});
