// Use the app with only a keyboard, and check what a screen reader is told.
import assert from "node:assert/strict";
import { unfold } from "./unfold.js";
import { chromium } from "playwright";
import { build, preview } from "vite";

const config = {
  build: { outDir: "../../output/browser/access" },
  logLevel: "error",
};
await build(config);
const server = await preview({
  ...config,
  preview: { host: "127.0.0.1", port: 0 },
});
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 860 },
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  const press = async (selector, key = "Enter") => {
    await page.focus(selector);
    await page.keyboard.press(key);
  };
  const focused = (selector) =>
    page.waitForFunction(
      (selector) => document.activeElement.matches(selector),
      selector,
    );
  const label = (selector, text) =>
    page.waitForFunction(
      ([selector, text]) =>
        document
          .querySelector(selector)
          .getAttribute("aria-label")
          ?.includes(text),
      [selector, text],
    );

  // Opening, closing and adding never drop the focus.
  // The form ignores a submit while the project list is still loading.
  await page.waitForSelector("#emptyProjects");
  await press("#newProject");
  await page.keyboard.type("Workshop");
  await page.keyboard.press("Enter");
  await focused("#emptyParts h1");
  await press("#cardPlate");
  await focused('.partButton[aria-pressed="true"]');
  await label("#viewer canvas", "Baseplate preview, 210 × 168 mm, 3D view");
  await press("#next");
  await focused("#setupTitle");

  // A wrong value is named in words, and the field points to the message.
  await unfold(page, "#bedSettings");
  await page.fill("#margin", "500");
  await page.waitForSelector(
    '#status:text("Edge margin per side: enter a number from 0 to 100.")',
  );
  assert.equal(await page.getAttribute("#margin", "aria-invalid"), "true");
  assert.equal(
    await page.getAttribute("#margin", "aria-describedby"),
    "status",
  );
  await page.fill("#margin", "0");
  await page.waitForSelector("#export:enabled");
  assert.equal(await page.getAttribute("#margin", "aria-invalid"), null);
  await press("#closePart");
  await focused("#emptyParts h1");

  // Exact positions for cutouts and labels.
  await press("#cardCutout");
  // The picture guide opens on Next and hands the focus back.
  await press("#openGuide");
  await focused("#cutGuide .guideNext");
  await page.keyboard.press("Enter");
  await page.waitForSelector('#cutGuide .guideCount:text("Step 2 of")');
  await page.keyboard.press("Escape");
  await focused("#openGuide");
  await press('#emptyCut [data-shape="rectangle"]');
  await focused("#cutWidth");
  await page.waitForSelector("#next:enabled");
  await unfold(page, "#cutPlace", "#cutLabels");
  await page.fill("#cut-x", "14");
  await page.keyboard.press("Enter");
  await label("#layout", "centered 14 mm from the left");
  await page.waitForSelector("#next:enabled");
  await press("#addCutLabel");
  await page.waitForSelector("#next:enabled");
  const labelY = +(await page.inputValue("#cutLabelY"));
  await page.focus("#cutLabelY");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("Tab");
  await label("#layout", +(labelY - 1).toFixed(1) + " mm from the top");
  await page.waitForSelector("#next:enabled");
  assert.equal(await page.inputValue("#cut-x"), "14");

  // A label can move to a new row of its own, in front of the tray.
  const rows = () =>
    page.getAttribute("#layout", "viewBox").then((box) => +box.split(" ")[3]);
  const oneFewer = await rows();
  await press("#addLabelRow");
  await page.waitForFunction(
    (y) => +document.getElementById("cutLabelY").value > y,
    labelY,
  );
  await page.waitForSelector("#next:enabled");
  assert((await rows()) > oneFewer);
  await press("#undo");
  await page.waitForFunction(
    (y) => +document.getElementById("cutLabelY").value < y,
    labelY,
  );
  await page.waitForSelector("#next:enabled");

  // Photo corners move with the arrow keys and keep the focus.
  await page.setInputFiles("#photo", "tests/fixtures/paper.png");
  await page.waitForSelector("#calibrate[open]", { timeout: 30000 });
  assert.equal(
    await page.getByRole("dialog", { name: "Calibrate photo" }).count(),
    1,
  );
  const dot = '#calImage circle[data-index="1"]';
  const at = async () => [
    +(await page.getAttribute(dot, "cx")),
    +(await page.getAttribute(dot, "cy")),
  ];
  const all = await page
    .locator("#calImage circle")
    .evaluateAll((dots) =>
      dots.map((d) => [+d.cx.baseVal.value, +d.cy.baseVal.value]),
    );
  assert(
    all[0][0] < all[1][0] && all[1][1] < all[2][1] && all[3][0] < all[2][0],
  );
  await page.focus("#paperX");
  await page.focus('#calImage circle[data-index="0"]');
  await page.keyboard.press("Tab");
  await focused(dot);
  const before = await at();
  await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Shift+ArrowDown");
  await focused(dot);
  const after = await at();
  assert(after[0] < before[0] && after[1] > before[1]);
  assert(after[1] - before[1] > 9 * (before[0] - after[0]));
  assert.match(await page.textContent("#cornerStatus"), /^Top right corner/);
  await page.keyboard.press("Escape");

  // Arrange a drawer: add, pick, move and remove without a pointer.
  await press("#newArrangement");
  await focused('#arrangements [aria-pressed="true"]');
  await press("#plateCards button");
  await focused("#arrangeView");
  await press(".arrangePart");
  await page.waitForSelector('#placedCount:text("1")');
  await focused(".arrangePart");
  await page.keyboard.press("Enter");
  await page.waitForSelector('#placedCount:text("2")');
  // R outside the drawer is left alone.
  const turned = () => page.textContent("#arrangeStatus");
  await page.keyboard.press("r");
  assert.doesNotMatch(await turned(), /Rotated/);
  await page.selectOption("#placedParts", "0");
  await label("#arrangeView canvas", "layer 1, column 1, row 1");
  await page.focus("#arrangeView");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  assert.match(await turned(), /Column 1, row 3\./);
  await page.keyboard.press("r");
  assert.match(await turned(), /Rotated/);
  await press("#removeItem");
  await page.waitForSelector('#placedCount:text("1")');
  await focused("#arrangeView");

  // Dashboard actions report back and keep their place.
  await press("#projects");
  await focused("#dashboard h1");
  const duplicate = page.locator(".projectRow").getByText("Duplicate");
  await duplicate.focus();
  await page.keyboard.press("Enter");
  await page.waitForSelector(
    '#announcer:text("Duplicated as “Workshop copy”.")',
    { state: "attached" },
  );
  assert.equal(
    await page.evaluate(() => document.activeElement.textContent),
    "Duplicate",
  );
  await press("#help");
  assert.equal(await page.getByRole("dialog", { name: "Tutorial" }).count(), 1);
  await focused("#helpGuide .guideNext");
  await page.keyboard.press("Escape");
  await focused("#help");
  assert.deepEqual(errors, []);
  console.log("Keyboard use, names, messages and focus passed.");
} finally {
  await browser.close();
  server.httpServer.close();
}
