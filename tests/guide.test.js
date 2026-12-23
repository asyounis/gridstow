import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { beforeEach, test } from "node:test";
import { pictureGuide } from "../src/static/guide.js";

const folder = new URL("../src/static/", import.meta.url);
const html = readFileSync(new URL("index.html", folder), "utf8");
const from = html.indexOf('<dialog id="cutGuide"');
const guide = html.slice(from, html.indexOf("</dialog>", from));
const figures = guide.match(/<figure>[\s\S]*?<\/figure>/g);
const titles = figures.map((f) => f.match(/<h2>([^<]+)<\/h2>/)[1]);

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
let $;
beforeEach(() => {
  const elements = {};
  $ = (id) => (elements[id] ??= element());
  globalThis.document = {
    getElementById: $,
    createElement: () => element(),
  };
  $("guideSteps").children = titles.map((title) => ({
    querySelector: () => ({ textContent: title }),
  }));
  pictureGuide();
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

test("the cutout panel opens the guide", () => {
  const panel = html.indexOf('id="cutControls"');
  const button = html.indexOf('id="openGuide"');
  assert(
    panel > 0 && button > panel && button < html.indexOf('id="cutObjects"'),
  );
  $("openGuide").onclick();
  assert($("cutGuide").open);
  $("closeGuide").onclick();
  assert(!$("cutGuide").open);
});
test("every step has its own picture, alt text and instructions", () => {
  const pictures = figures.map((figure) => {
    const [, src] = figure.match(/<img src="([^"]+)"/);
    assert(existsSync(new URL(src, folder)), `${src} is missing`);
    assert.match(figure, /alt="[^"]+"/);
    assert.match(figure, /<p>[^<]+/);
    return src;
  });
  assert.equal(new Set(pictures).size, figures.length);
});
test("buttons named in the guide exist in the app", () => {
  const app = html.replace(guide, "").replace(/\s+/g, " ");
  for (const [, name] of guide.matchAll(/<b>([^<]+)<\/b>/g))
    assert(
      new RegExp(`> ?${name}(?: \\(mm\\))?(?: →)? ?<`).test(app) ||
        // The number fields of a pocket are made by the editor.
        readFileSync(new URL("cutout.js", folder), "utf8").includes(
          `"${name} (mm)"`,
        ),
      `${name} is not in the app`,
    );
});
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
  $("openGuide").onclick();
  assert.equal(shown(), 4);
});
test("Done closes the guide and starts over next time", () => {
  $("openGuide").onclick();
  links().at(-1).onclick();
  assert.equal($("guideNext").textContent, "Done");
  $("guideNext").onclick();
  assert(!$("cutGuide").open);
  assert.equal(shown(), 0);
  assert.equal($("guideNext").textContent, "Next");
});
