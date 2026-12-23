// Set magnets in all three editors, and check that they save and download.
import assert from "node:assert/strict";
import { unfold } from "./unfold.js";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { build, preview } from "vite";

const config = {
  build: { outDir: "../../output/browser/magnets" },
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
    page.screenshot({ path: `output/browser/magnets-${name}.png` });
  const saved = () => page.waitForSelector('#saveState:text("Saved")');
  const triangles = async () => {
    await page.click("#next");
    await page.click("#export:enabled");
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.click('[value="stl"]'),
    ]);
    const bytes = readFileSync(await file.path());
    await page.click("#steps button:first-child");
    return bytes.readUInt32LE(80);
  };
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#emptyProjects");
  await page.click("#newProject");
  await page.fill("#projectName", "Magnets");
  await page.click("#saveProject");

  for (const [card, id] of [
    ["#cardPlate", "plateMagnets"],
    ["#cardBox", "boxMagnets"],
    ["#cardCutout", "cutMagnets"],
  ]) {
    await page.click(card);
    if (id === "cutMagnets") {
      await page.click('#emptyCut [data-shape="rectangle"]');
      await page.waitForSelector("#next:enabled");
    }
    await unfold(page, "#" + id);
    const field = (name) => `#${id}-${name}`;
    // A new part starts without magnets, whatever the last part used.
    assert.equal(await page.isChecked(field("on")), false);
    const plain = await triangles();
    await page.check(field("on"));
    assert.equal(await page.inputValue(field("size")), "6x2");
    assert(await page.isHidden(field("diameter")));
    await page.waitForSelector(`#${id} p:text("6.5 mm wide and 2.4 mm deep")`);
    await page.waitForSelector("#next:enabled");
    await page.waitForTimeout(400);
    if (id === "cutMagnets") await page.click("#cutView");
    await page.click("#underside");
    await page.locator("#" + id).scrollIntoViewIfNeeded();
    await shot(id);
    await page.click("#views button:first-child");
    await page.waitForTimeout(200);
    await shot(id + "-3d");
    assert((await triangles()) > plain, `${id} did not change the model`);

    await page.selectOption(field("size"), "other");
    assert.equal(await page.inputValue(field("diameter")), "6");
    await page.fill(field("side"), "0.9");
    await page.fill(field("diameter"), "8");
    await page.fill(field("thickness"), "2.5");
    await page.waitForSelector(`#${id} p:text("8.5 mm wide and 2.9 mm deep")`);
    await page.locator("#" + id).scrollIntoViewIfNeeded();
    await shot(id + "-other");
    await page.waitForSelector("#next:enabled");
    await saved();
    await page.click("#closePart");
  }

  // Everything is still there after a reload, and stays with its own part.
  await page.reload();
  await page.click(".openProject");
  for (const [i, id] of [
    "plateMagnets",
    "boxMagnets",
    "cutMagnets",
  ].entries()) {
    await page.locator(".partButton").nth(i).click();
    await unfold(page, "#" + id);
    await page.waitForSelector(`#${id}-diameter`);
    assert.equal(await page.inputValue(`#${id}-diameter`), "8");
    assert.equal(await page.inputValue(`#${id}-side`), "0.5");
  }
  // Inserts have no feet to hold magnets.
  await page.selectOption("#cutOutput", { index: 1 });
  assert(await page.isHidden("#cutMagnets"));
  assert.deepEqual(errors, []);
  console.log("Magnets work in all three editors.");
} finally {
  await browser.close();
  server.httpServer.close();
}
