// Change project settings, and check that open, closed and older parts follow.
import assert from "node:assert/strict";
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
  // The settings are applied just after the window closes, which then
  // returns the focus to its button.
  const applied = () =>
    page.waitForFunction(
      () =>
        !document.getElementById("projectSettings").open &&
        document.activeElement.id === "openSettings",
    );
  const height = (value) =>
    page.waitForFunction(
      (v) => document.getElementById("box-height").value === v,
      value,
    );
  const save = async () => {
    await page.click('#projectSettings [value="save"]');
    await applied();
  };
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
  await page.click("#openSettings");
  await page.check("#projectMagnets-on");
  await page.check("#sharedHeight");
  await page.fill("#sharedHeightValue", "8");
  await shot("dialog");
  // Enter saves, like the button.
  await page.press("#sharedHeightValue", "Enter");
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
  await page.click("#openSettings");
  assert(await page.isVisible("#allHeightLine"));
  assert(await page.isVisible("#allMagnetsLine"));
  await page.fill("#sharedHeightValue", "5");
  await save();
  assert.equal(await page.inputValue("#box-height"), "3");
  assert.equal(await page.isChecked("#boxMagnets-on"), false);
  await page.click("#followHeight");
  assert.equal(await page.inputValue("#box-height"), "5");
  await page.click("#boxMagnets-follow");
  assert(await page.isChecked("#boxMagnets-on"));
  assert(await page.isHidden("#followHeight"));
  assert(await page.isHidden("#boxMagnets-follow"));

  // A library part starts out following the project too.
  await page.click("#closePart");
  await page.click("#addFromLibrary");
  await page.fill("#librarySearch", "m3 bolt");
  await page.locator(".libraryCards li:visible button").first().click();
  assert.equal(await page.inputValue("#box-height"), "5");
  assert(await page.isChecked("#boxMagnets-on"));
  await part("Box 1");

  // Cancelling changes nothing, and settings survive a reload.
  await page.click("#openSettings");
  await page.uncheck("#sharedHeight");
  await page.click("#cancelSettings");
  assert(await page.isVisible("#followsHeight"));
  await page.waitForSelector('#saveState:text("Saved")');
  await page.reload();
  await page.click(".openProject");
  await part("Box 1");
  assert.equal(await page.inputValue("#box-height"), "5");
  assert(await page.isVisible("#followsHeight"));

  // Replace a part's own height for the whole project.
  await page.fill("#box-height", "3");
  await page.click("#openSettings");
  await page.check("#allHeight");
  await save();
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
  await page.click("#openSettings");
  assert.equal(await page.inputValue("#gridSize"), "42");
  assert.equal(await page.textContent("#gridWarning"), "");
  await page.fill("#gridSize", "20");
  await page.click('#projectSettings [value="save"]');
  assert(await page.isVisible("#projectSettings"));
  await page.fill("#gridSize", "50");
  await page.waitForSelector('#gridWarning:text("standard Gridfinity")');
  await shot("grid");
  await save();
  await page.waitForTimeout(600);
  assert.equal(await page.textContent("#placedCount"), "1");
  await shot("layout-50");
  await part("Baseplate 1");
  assert.equal(await page.textContent("#pitch"), "50 mm per unit");
  assert.equal(await page.textContent("#footprint"), "250 × 200 mm");
  assert.equal(await page.inputValue("#size0"), "5");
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
  await page.waitForSelector("#next:enabled");
  assert.match(await page.textContent("#footprint"), /(49|99|149)\.5 mm/);
  await page.click("#cutView");
  await page.waitForTimeout(400);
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
