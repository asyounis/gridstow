// Change project settings, and check that open, closed and older parts follow.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { unfold } from "./unfold.js";
import { chromium } from "playwright";
import { build, preview } from "vite";

const config = {
  build: { outDir: "../../output/browser/settings" },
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
    page.screenshot({ path: `output/browser/settings-${name}.png` });
  const part = (name) => page.click(`#parts .partButton:has-text("${name}")`);
  const height = (value) =>
    page.waitForFunction(
      (v) => document.getElementById("box-height").value === v,
      value,
    );
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#emptyProjects");
  await page.click("#newProject");
  await page.fill("#projectName", "Workshop");
  await page.click("#saveProject");
  await page.click("#cardPlate");
  await page.click("#closePart");
  await page.click("#cardCutout");
  await page.click('#emptyCut [data-shape="rectangle"]');
  await page.waitForSelector("#next:enabled");
  await page.click("#closePart");
  await page.click("#cardBox");

  // The open box and the closed parts take the new settings.
  // Height works in a project that never had magnets.
  assert(await page.isHidden("#sharedHeight"));
  await unfold(page, "#projectSettings", "#boxMagnets");
  await page.check("#sharedHeight");
  assert(await page.isVisible("#followsHeight"));
  assert.equal(await page.isChecked("#boxMagnets-on"), false);
  await page.check("#projectMagnets-on");
  // The focus stays on the setting while the open part is rebuilt.
  assert.equal(
    await page.evaluate(() => document.activeElement.id),
    "projectMagnets-on",
  );
  await page.fill("#sharedHeightValue", "8");
  await page.press("#sharedHeightValue", "Enter");
  await shot("sidebar");
  await height("8");
  assert(await page.isChecked("#boxMagnets-on"));
  assert(await page.isVisible("#followsHeight"));
  await part("Baseplate 1");
  assert(await page.isChecked("#plateMagnets-on"));
  await part("Cutout 1");
  await page.waitForSelector('#cutHeightReadout:text("56 mm")');
  assert(await page.isChecked("#cutMagnets-on"));
  assert.equal(await page.textContent("#cutAutoName"), "Use project height");

  // A part can differ and then follow the project again. The button to go
  // back shows only while it differs.
  await part("Box 1");
  assert(await page.isHidden("#followHeight"));
  assert(await page.isHidden("#boxMagnets-follow"));
  await page.fill("#box-height", "3");
  await page.uncheck("#boxMagnets-on");
  await page.locator("#boxMagnets").scrollIntoViewIfNeeded();
  await shot("override");
  assert(await page.isVisible("#allHeight"));
  assert.match(await page.textContent("#allMagnets"), /1 part with its own/);
  await page.fill("#sharedHeightValue", "5");
  await page.press("#sharedHeightValue", "Tab");
  assert.equal(await page.inputValue("#box-height"), "3");
  assert.equal(await page.isChecked("#boxMagnets-on"), false);
  await page.click("#followHeight");
  assert.equal(await page.inputValue("#box-height"), "5");
  await page.click("#boxMagnets-follow");
  assert(await page.isChecked("#boxMagnets-on"));
  assert(await page.isHidden("#followHeight"));
  assert(await page.isHidden("#boxMagnets-follow"));
  assert(await page.isHidden("#allHeight"));
  assert(await page.isHidden("#allMagnets"));

  // Turning the height off gives the box the last one of its own back.
  await page.uncheck("#sharedHeight");
  assert.equal(await page.inputValue("#box-height"), "3");
  await page.check("#sharedHeight");
  assert.equal(await page.inputValue("#box-height"), "5");
  // Print setup stays open.
  await page.click("#next:enabled");
  await page.uncheck("#projectMagnets-on");
  assert(await page.isVisible("#setup"));
  await page.check("#projectMagnets-on");
  await page.click("#steps button:first-child");

  // A library part starts out following the project too.
  await page.click("#closePart");
  await page.click("#addFromLibrary");
  await page.fill("#librarySearch", "m3 bolt");
  await page.locator(".libraryCards li:visible button").first().click();
  await page.click("#libraryDone");
  assert.equal(await page.inputValue("#box-height"), "5");
  assert(await page.isChecked("#boxMagnets-on"));
  await part("Box 1");

  // The section folds, and the settings survive a reload.
  await page.click("#projectSettings summary");
  assert(await page.isHidden("#sharedHeight"));
  // Folded, it still tells what is set.
  assert.equal(
    await page.textContent("#projectSettings summary small"),
    "6 × 2 mm magnets, 35 mm high",
  );
  await page.click("#projectSettings summary");
  assert(await page.isVisible("#sharedHeight"));
  await page.waitForSelector('#saveState:text("Saved")');
  await page.reload();
  await page.click(".openProject");
  assert.equal(await page.inputValue("#sharedHeightValue"), "5");
  await part("Box 1");
  assert.equal(await page.inputValue("#box-height"), "5");
  assert(await page.isVisible("#followsHeight"));

  // Replace a part's own height for the whole project.
  await page.fill("#box-height", "3");
  await unfold(page, "#projectSettings");
  await page.click("#allHeight");
  await height("5");

  // Lay the parts out, then move the whole project to a larger grid.
  await page.click("#newArrangement");
  await page.click("#plateCards button");
  await page.locator("#arrangeParts button").nth(1).click();
  await page.waitForFunction(
    () => document.getElementById("placedCount").textContent === "1",
  );
  await page.waitForTimeout(600);
  await shot("layout-42");
  await unfold(page, "#projectSettings");
  assert.equal(await page.inputValue("#gridSize"), "42");
  assert(await page.isHidden("#applyGrid"));
  assert.equal(await page.textContent("#gridWarning"), "");
  await page.fill("#gridSize", "20");
  assert(await page.isDisabled("#applyGrid"));
  await page.fill("#gridSize", "60");
  await page.click("#cancelGrid");
  assert.equal(await page.inputValue("#gridSize"), "42");
  await page.fill("#gridSize", "50");
  await page.waitForSelector('#gridWarning:text("standard Gridfinity")');
  await shot("grid");
  await page.click("#applyGrid");
  assert(await page.isHidden("#applyGrid"));
  await page.waitForTimeout(600);
  assert.equal(await page.textContent("#placedCount"), "1");
  await shot("layout-50");
  await part("Baseplate 1");
  assert.equal(await page.textContent("#pitch"), "50 mm per cell");
  assert.equal(await page.textContent("#footprint"), "250 × 200 mm");
  assert.equal(await page.inputValue("#size0"), "5");
  // The dovetail test has two 50 mm cells with 7 mm between them.
  await page.click("#next");
  await page.evaluate(() => {
    document.getElementById("tabs").closest("details").open = true;
  });
  await page.check("#tabs");
  await page.click("#sample");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.click('#formatPicker [value="stl"]'),
  ]);
  const stl = await readFile(await file.path());
  let widest = 0;
  for (let at = 84; at < stl.length; at += 50)
    for (let k = 12; k < 48; k += 12)
      widest = Math.max(widest, stl.readFloatLE(at + k));
  assert(Math.abs(widest - 107) < 0.01);
  await part("Box 1");
  assert.equal(await page.textContent("#cellSize"), "50 mm per cell");
  assert.equal(await page.textContent("#footprint"), "149.5 × 99.5 mm");
  await page.waitForSelector("#next:enabled");
  await page.waitForTimeout(400);
  await shot("box-50");
  await part("Cutout 1");
  await page.waitForFunction(
    () => document.getElementById("footprint").textContent === "49.5 × 49.5 mm",
  );
  await page.waitForSelector("#next:enabled");
  await page.click("#closePart");
  await page.click("#addFromLibrary");
  await page.fill("#librarySearch", "AA battery");
  await page.locator(".libraryCards li:visible button").first().click();
  await page.click("#libraryDone");
  await page.waitForSelector("#next:enabled");
  assert.match(await page.textContent("#footprint"), /(49|99|149)\.5 mm/);
  assert.equal(await page.textContent("#cutView"), "Edit tray");
  await shot("library-50");
  await page.waitForSelector('#saveState:text("Saved")');
  await page.reload();
  await page.click(".openProject");
  await part("Box 1");
  assert.equal(await page.textContent("#cellSize"), "50 mm per cell");
  assert.deepEqual(errors, []);
  console.log("Project settings passed");
} finally {
  await browser.close();
  await server.close();
}
