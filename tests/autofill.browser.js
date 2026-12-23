// Measure a drawer, let Auto-fill suggest a layout and keep editing it.
import assert from "node:assert/strict";
import { unfold } from "./unfold.js";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { build, preview } from "vite";

const config = {
  build: { outDir: "../../output/browser/autofill" },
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
    deviceScaleFactor: +(process.env.SCALE ?? 1),
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const click = (selector) => page.click(selector);
  const shot = (name) =>
    page.screenshot({ path: `output/browser/autofill-${name}.png` });
  const result = (text) =>
    page.waitForSelector(`#fillResult:text-is("${text}")`);
  const placed = (n) => page.waitForSelector(`#placedCount:text-is("${n}")`);
  const amount = (name, n) =>
    page.fill(`#fillParts li:has-text("${name}") input`, String(n));
  async function box(name, width, depth, height, lip) {
    await click("#cardBox");
    await page.fill("#box-width", String(width));
    await page.fill("#box-depth", String(depth));
    await page.fill("#box-height", String(height));
    if (lip) await page.check("#stackable");
    await click("#editPartName");
    await page.fill(".nameInput", name);
    await page.keyboard.press("Enter");
    await click("#closePart");
  }
  async function project() {
    await page.waitForSelector('#saveState:text("Saved")');
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      click("#downloadProject"),
    ]);
    return JSON.parse(await readFile(await file.path(), "utf8"));
  }

  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#emptyProjects");
  await click("#newProject");
  await page.fill("#projectName", "Kitchen");
  await click("#saveProject");

  // Without parts there is nothing to fill the drawer with.
  await click("#newArrangement");
  await click("#fillNew");
  assert(await page.isVisible("#fillNoParts"));
  assert(await page.isDisabled("#useFill"));
  await click("#cancelFill");
  await click("#closeArrangement");
  await box("Cutlery", 3, 2, 3, true);
  await box("Clips", 1, 1, 3, false);
  await box("Long tray", 4, 1, 3, false);
  await click("#cardCutout");
  await click("#closePart");

  // Measure a new drawer in inches.
  await click('.layoutButton:has-text("Layout 1")');
  await click("#fillNew");
  assert.match(await page.textContent("#fillResult"), /Enter the width/);
  assert.match(await page.textContent("#fillParts .unusable"), /Cutout 1/);
  await page.selectOption("#fillUnit", "in");
  await page.fill("#fillWidth", "8.5");
  await page.fill("#fillDepth", "30");
  assert(await page.isDisabled("#useFill"));
  await page.fill("#fillDepth", "7");
  await result("All 3 parts fit");
  assert.equal(await page.textContent("#fillCells"), "5 × 4 cells");
  await amount("Clips", 6);
  await result("All 8 parts fit");
  await amount("Cutlery", 3);
  await result("7 of 10 parts fit");
  assert.match(await page.textContent("#fillLeft"), /has no room left/);
  await shot("left-out");
  await page.check("#fillStack");
  await result("All 10 parts fit");
  assert(await page.isHidden("#fillLeft"));
  await shot("stacked");
  // A low drawer rules stacking out. 21 mm bins with a lip need 24.8 mm.
  await page.fill("#fillHeight", "1.2");
  await result("7 of 10 parts fit");
  await page.fill("#fillHeight", "0.5");
  await page.waitForSelector('#fillLeft:has-text("too tall")');
  assert(await page.isDisabled("#useFill"));
  await page.fill("#fillHeight", "");
  await result("All 10 parts fit");
  await click("#useFill");
  await placed(10);
  await page.waitForSelector('#arrangeStatus:has-text("Placed 10 parts")');
  // The new baseplate and its parts are one step to undo.
  await click("#undo");
  await page.waitForSelector("#plateChoice");
  await click("#redo");
  await placed(10);
  assert.equal(await page.textContent("#checksSummary"), "All locked in");
  await page.waitForTimeout(500);
  await shot("layout");

  // The drawer became a normal baseplate and the result a normal layout.
  let saved = await project();
  const plate = saved.parts.find((part) => part.type === "Baseplate");
  assert.deepEqual(plate.design.dimensions, [215.9, 177.8]);
  assert.equal(plate.design.custom, true);
  assert.equal(plate.unit, "in");
  assert.equal(saved.arrangements[0].plate, plate.id);
  assert.equal(saved.arrangements[0].items.length, 10);
  await click("#layerDown");
  await click("#layerDown");
  await click('.arrangePart:has-text("Clips")');
  await placed(11);

  // Filling again starts from the layout, reuses its baseplate and is undone.
  await click("#fillDrawer");
  assert.equal(await page.inputValue("#fillPlate"), plate.id);
  assert(await page.isHidden("#fillMeasures"));
  assert(await page.isVisible("#fillReplaces"));
  assert.equal(
    await page.inputValue('#fillParts li:has-text("Clips") input'),
    "7",
  );
  await amount("Cutlery", 0);
  await amount("Long tray", 0);
  await click('#fillParts li:has-text("Clips") button:last-child');
  await result("All 8 parts fit");
  // Enter right after typing uses the new number, not the old preview.
  await amount("Clips", 5);
  await page.keyboard.press("Enter");
  await placed(5);
  await click("#undo");
  await placed(11);
  saved = await project();
  assert.equal(
    saved.parts.filter((part) => part.type === "Baseplate").length,
    1,
  );

  // On a larger grid the same drawer holds fewer cells.
  await unfold(page, "#projectSettings");
  await page.fill("#gridSize", "50");
  await click("#applyGrid");
  await page.waitForSelector('#arrangePlate option:has-text("(4 × 3)")', {
    state: "attached",
  });
  await click("#fillDrawer");
  await page.selectOption("#fillPlate", "");
  await page.selectOption("#fillUnit", "cm");
  await page.fill("#fillWidth", "66");
  await page.fill("#fillDepth", "5");
  await page.waitForSelector('#fillResult:has-text("from 5 to 64.99 cm")');
  await page.fill("#fillWidth", "60");
  await page.waitForSelector('#fillCells:text-is("12 × 1 cells")');
  await click("#useFill");
  await page.waitForSelector('#arrangeStatus:has-text("didn’t fit")');
  await shot("grid");
  saved = await project();
  const wide = saved.parts.at(-1);
  assert.deepEqual(wide.design.dimensions, [600, 50]);
  assert.equal(wide.design.pitch, 50);

  await page.setViewportSize({ width: 390, height: 800 });
  await click("#fillDrawer");
  assert(
    await page.evaluate(
      () =>
        document.getElementById("autofill").scrollWidth <=
        document.getElementById("autofill").clientWidth,
    ),
  );
  await shot("phone");
  await click("#cancelFill");
  assert.deepEqual(errors, []);
  console.log("Auto-fill, new drawers, stacking and undo passed.");
} finally {
  await browser.close();
  server.httpServer.close();
}
