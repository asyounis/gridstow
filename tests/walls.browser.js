// Turn a baseplate into a carrying tray, download it and use it in a layout.
import assert from "node:assert/strict";
import { unfold } from "./unfold.js";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 860 },
    deviceScaleFactor: +(process.env.SCALE ?? 1),
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await mkdir("output/browser", { recursive: true });
  const shot = (name) =>
    page.screenshot({ path: "output/browser/walls-" + name + ".png" });
  const text = (selector) => page.textContent(selector);
  const pressed = (selector) => page.getAttribute(selector, "aria-pressed");
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#emptyProjects");
  await page.click("#newProject");
  await page.fill("#projectName", "Trays");
  await page.click("#saveProject");

  await page.click("#cardPlate");
  assert.equal(await page.isChecked("#plateWalls-on"), false);
  assert.equal(await text("#footprint"), "210 × 168 mm");
  await unfold(page, "#plateWalls");
  await page.check("#plateWalls-on");
  assert.equal(await text("#footprint"), "223.5 × 174.3 mm");
  assert.equal(await pressed('[data-style="solid"]'), "true");
  assert.equal(await page.isDisabled('[data-style="ultralight"]'), true);
  await page.locator("#plateWalls").scrollIntoViewIfNeeded();
  await shot("tray");
  await page.click('#plateWalls [data-handles="ends"]');
  assert.equal(await text("#footprint"), "216.3 × 181.5 mm");
  await page.click('#plateWalls [data-handles="sides"]');
  await page.fill("#plateWalls-height", "28");
  assert.match(await text("#plateWalls p"), /28 mm high \(4 U\)/);
  // A wrong value is ignored and replaced once the field loses focus.
  await page.fill("#plateWalls-thickness", "50");
  await page.press("#plateWalls-thickness", "Enter");
  assert.equal(await page.inputValue("#plateWalls-thickness"), "2.4");

  // Trays never split, so those options are gone.
  await page.click("#next");
  await page.waitForSelector("#export:enabled");
  assert.equal(await page.isVisible("#splitting"), false);
  assert.match(await text("#status"), /Fits on one build plate/);
  await shot("print");
  await page.click("#export");
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.click('[value="stl"]'),
  ]);
  const bytes = await readFile(await file.path());
  const heights = Array.from({ length: bytes.readUInt32LE(80) }, (_, i) =>
    bytes.readFloatLE(84 + 50 * i + 20),
  );
  assert.ok(Math.abs(Math.max(...heights) - 70) < 0.01);
  await page.click("#steps button:first-child");

  // Layouts show the walls around the parts.
  await page.click("#closePart");
  await page.click("#cardBox");
  await page.fill("#box-height", "4");
  await page.waitForSelector('#saveState:text("Saved")');
  await page.click("#newArrangement");
  await page.click('#plateCards button:has-text("Baseplate 1")');
  for (let i = 0; i < 2; i++) await page.click(".arrangePart");
  assert.equal(await text("#layerCount"), "2 parts");
  await page.waitForSelector('#saveState:text("Saved")');
  await page.waitForTimeout(500);
  await shot("layout");

  // The walls are saved, and still there when the part is opened again.
  const [saved] = await Promise.all([
    page.waitForEvent("download"),
    page.click("#downloadProject"),
  ]);
  const project = JSON.parse(await readFile(await saved.path(), "utf8"));
  assert.deepEqual(project.parts[0].design.walls, {
    height: 28,
    thickness: 2.4,
    handles: "sides",
  });
  await page.click('#parts button:has-text("Baseplate 1")');
  assert.equal(await page.inputValue("#plateWalls-height"), "28");
  assert.equal(await text("#footprint"), "223.5 × 174.3 mm");
  assert.deepEqual(errors, []);
} finally {
  await browser.close();
  await server.close();
}
