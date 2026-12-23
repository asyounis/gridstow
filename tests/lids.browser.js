// Give a box every kind of lid, and check the preview, saving and downloads.
import assert from "node:assert/strict";
import { unfold } from "./unfold.js";
import { readFileSync } from "node:fs";
import { unzipSync } from "fflate";
import { chromium } from "playwright";
import { build, preview } from "vite";

const config = {
  build: { outDir: "../../output/browser/lids" },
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
    page.screenshot({ path: `output/browser/lids-${name}.png` });
  const ready = () => page.waitForSelector("#next:enabled");
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#emptyProjects");
  await page.click("#newProject");
  await page.fill("#projectName", "Lids");
  await page.click("#saveProject");
  await page.click("#cardBox");
  await ready();
  assert.equal(await page.isChecked("#lidToggle"), false);
  assert(await page.isHidden("#lidOptions"));

  await unfold(page, "#boxLid");
  await page.check("#lidToggle");
  assert.equal(await page.inputValue("#lidType"), "flat");
  assert.equal(await page.inputValue("#lidGap"), "0.2");
  for (const type of ["flat", "snap", "hinged", "latch"]) {
    await page.selectOption("#lidType", type);
    await ready();
    await page.waitForTimeout(300);
    await page.locator("#lidOptions").scrollIntoViewIfNeeded();
    await shot(type);
    assert.equal(await page.textContent("#boxError"), "");
  }

  // A hinge can't share the rim with a stacking lip, and the note says so.
  await page.check("#stackable");
  await page.waitForSelector('#lidNote:text("without a stacking lip")');
  await page.selectOption("#lidType", "stack");
  await page.waitForSelector('#lidNote:text("Adds 7 mm")');
  await ready();
  await page.waitForTimeout(300);
  await shot("stack");
  await page.selectOption("#lidType", "snap");
  await page.fill("#lidGap", "0.3");
  await ready();

  // Two files, named in the print view and in the ZIP.
  await page.click("#next");
  await page.waitForSelector("#export:enabled");
  assert.match(await page.textContent("#inspect"), /Box · .*Lid · /);
  await shot("print");
  await page.selectOption("#inspect", { index: 2 });
  await page.waitForSelector('#status:text("Lid")');
  await page.waitForSelector('#filamentName:text("Filament for lid")');
  await shot("print-lid");
  await page.click("#export");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.click('[value="stl"]'),
  ]);
  assert.equal(file.suggestedFilename(), "gridfinity-box-and-lid.zip");
  assert.deepEqual(Object.keys(unzipSync(readFileSync(await file.path()))), [
    "box.stl",
    "lid.stl",
  ]);
  await page.click("#steps button:first-child");

  // The lid is still there after a reload, and a new box starts without one.
  await page.waitForSelector('#saveState:text("Saved")');
  await page.reload();
  await page.click(".openProject");
  await page.click(".partButton");
  await ready();
  assert.equal(await page.inputValue("#lidType"), "snap");
  assert.equal(await page.inputValue("#lidGap"), "0.3");
  await page.click("#closePart");
  await page.click("#cardBox");
  await ready();
  assert.equal(await page.isChecked("#lidToggle"), false);
  assert.deepEqual(errors, []);
  console.log("Lids passed");
} finally {
  await browser.close();
  await server.close();
}
