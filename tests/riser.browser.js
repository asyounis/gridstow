// Make a riser, have it follow the project, and stack a short bin on it.
import assert from "node:assert/strict";
import { unfold } from "./unfold.js";
import { chromium } from "playwright";
import { build, preview } from "vite";

const config = {
  build: { outDir: "../../output/browser/riser" },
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
  const shot = (name) =>
    page.screenshot({ path: `output/browser/riser-${name}.png` });
  const text = (id, value) =>
    page.waitForFunction(
      ([id, value]) => document.getElementById(id).textContent === value,
      [id, value],
    );
  const height = () => page.inputValue("#riser-bodyMM");
  const ready = () => page.waitForSelector("#next:enabled");
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#emptyProjects");
  await page.click("#newProject");
  await page.fill("#projectName", "Risers");
  await page.click("#saveProject");
  await page.click("#cardPlate");
  await page.click("#closePart");
  await page.click("#cardRiser");
  await ready();
  assert.equal(await page.textContent("#partName"), "Riser 1");
  assert.equal(await page.textContent("#footprint"), "83.5 × 83.5 mm");
  assert.equal(await page.textContent("#cells"), "21 mm");
  assert(await page.isHidden("#boxControls"));
  assert(await page.isHidden("#plateColors"));

  // Units change the numbers, not the riser.
  await page.selectOption("#riserUnit", "mm");
  assert.equal(await height(), "21");
  await page.selectOption("#riserUnit", "U");
  await page.fill("#riser-bodyMM", "4");
  await text("cells", "28 mm");
  await page.click('[aria-label="Decrease Riser height"]');
  assert.equal(await height(), "3");
  await page.fill("#riser-width", "3");
  await text("footprint", "125.5 × 83.5 mm");

  // Too little room for thick magnets is explained, and blocks printing.
  await unfold(page, "#riserMagnets");
  await page.check("#riserMagnets-on");
  await ready();
  await page.waitForTimeout(300);
  await shot("magnets");
  await page.selectOption("#riserMagnets-size", "other");
  await page.fill("#riserMagnets-thickness", "4");
  await page.fill("#riser-bodyMM", "1");
  await page.waitForSelector('#riserError:text("at least 9.6 mm")');
  assert(await page.isDisabled("#next"));
  await page.uncheck("#riserMagnets-on");
  await page.fill("#riser-bodyMM", "3");
  await ready();

  // The project's height decides how far the riser lifts its bin.
  await unfold(page, "#projectSettings");
  await page.check("#sharedHeight");
  await page.fill("#sharedHeightValue", "8");
  await page.press("#sharedHeightValue", "Enter");
  await page.waitForFunction(
    () => document.getElementById("riser-bodyMM").value === "5",
  );
  assert(await page.isVisible("#riserFollows"));
  await page.fill("#riser-binMM", "4");
  assert.equal(await height(), "4");
  await page.fill("#riser-bodyMM", "2");
  assert.match(await page.textContent("#riserNote"), /project height is 56 mm/);
  await page.click("#riserFollow");
  assert.equal(await height(), "4");
  assert(await page.isHidden("#riserFollow"));

  // Undo and redo cover a riser's settings.
  await page.click("#undo");
  assert.equal(await height(), "2");
  await page.click("#redo");
  assert.equal(await height(), "4");
  assert(await page.isHidden("#riserFollow"));

  // It downloads, and survives a reload.
  await ready();
  await page.click("#next");
  await page.waitForSelector('#filamentAmount:text("about")');
  assert(await page.isHidden("#splitting"));
  await page.click("#export:enabled");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.click('[value="3mf"]'),
  ]);
  assert.equal(file.suggestedFilename(), "gridfinity-riser.3mf");
  await page.waitForSelector('#saveState:text("Saved")');
  await page.reload();
  await page.click(".openProject");
  await page.click('.partButton:has-text("Riser 1")');
  assert.equal(await height(), "4");
  assert.equal(await page.inputValue("#riser-width"), "3");

  // It can be saved to the personal library, with its size on the card.
  await page.click("#savePart");
  await text("partNote", "Saved to your library.");
  await page.click("#closePart");
  await page.click("#addFromLibrary");
  await page.click('#libraryTree button:has-text("My library")');
  await page.waitForSelector(
    '#libraryResults li:has-text("Riser 1"):has-text("3 × 2")',
  );
  await page.click("#closePartLibrary");
  await page.click('.partButton:has-text("Riser 1")');

  // A 4 U bin goes on the riser in a layout and ends at the project's 8 U.
  await page.click("#closePart");
  await page.click("#cardBox");
  await page.fill("#box-width", "1");
  await page.fill("#box-depth", "1");
  await page.fill("#box-height", "4");
  await ready();
  await page.click("#newArrangement");
  await page.click("#plateCards button");
  await page.click('.arrangePart:has-text("Riser 1")');
  await text("placedCount", "1");
  await page.click('.arrangePart:has-text("Box 1")');
  await text("placedCount", "2");
  // Carry the bin over onto the riser.
  for (let i = 0; i < 6; i++) {
    if ((await page.textContent("#layerName")) !== "1") break;
    await page.keyboard.press("ArrowLeft");
  }
  await page.waitForSelector('#layerName:text("2")');
  await text("stackHeight", "56 mm");
  await page.waitForTimeout(800);
  await shot("layout");
  assert.deepEqual(errors, []);
  console.log("Risers passed");
} finally {
  await browser.close();
  server.httpServer.close();
}
