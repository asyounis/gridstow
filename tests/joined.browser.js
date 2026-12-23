// Building a pocket from overlapping shapes on the tray.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  await page.click("#newProject");
  await page.fill("#projectName", "Shapes");
  await page.click("#saveProject");
  await page.click("#cardCutout");
  const ready = () => page.waitForSelector("#next:enabled");
  const shape = (i) => page.locator(`#layout g[data-index="${i}"]`);
  const place = async (key) => +(await page.inputValue("#cut-" + key));
  async function move(from, dx, dy) {
    const { x, y, width, height } = await from.boundingBox();
    const [u, v] = [x + width / 2, y + height / 2];
    await page.mouse.move(u, v);
    await page.mouse.down();
    await page.mouse.move(u + dx / 2, v + dy / 2);
    await page.mouse.move(u + dx, v + dy);
    await page.mouse.up();
  }
  async function placeOf(i) {
    await page.selectOption("#objects", String(i));
    return [await place("x"), await place("y"), await place("angle")];
  }
  const between = async () => {
    const [a, b] = [await placeOf(0), await placeOf(1)];
    return Math.hypot(a[0] - b[0], a[1] - b[1]);
  };

  await page.click('#emptyCut [data-shape="rectangle"]');
  await page.fill("#cutWidth", "60");
  await page.fill("#cutLength", "15");
  await ready();
  await page.click('#addPocket [data-shape="circle"]');
  await page.fill("#cutWidth", "24");
  await ready();
  assert.equal(await page.locator("#layout .joined").count(), 0);
  assert(await page.isHidden("#cutJoined"));

  // Drag the circle onto the end of the rectangle.
  const a = await shape(0).boundingBox(),
    b = await shape(1).boundingBox();
  await move(
    shape(1),
    a.x + a.width - (b.x + b.width / 2),
    a.y + a.height / 2 - (b.y + b.height / 2),
  );
  await page.waitForSelector("#layout .joined");
  await ready();
  assert.equal(await page.textContent("#cutError"), "");
  assert.match(
    await page.getAttribute("#layout", "aria-label"),
    /joined with Rectangle 1/,
  );
  const apart = await between();

  // Together, both move and turn. On its own, only the selected one does.
  await page.check("#cutTogether");
  await page.click("#cutPlace summary");
  await page.click('#cutAlign [data-align="bottom"]');
  await ready();
  assert(Math.abs((await between()) - apart) < 0.05);
  const [, , angle] = await placeOf(0);
  await placeOf(1);
  await page.fill("#cut-angle", "90");
  await page.press("#cut-angle", "Enter");
  await ready();
  assert.equal((await placeOf(0))[2], (angle + 90) % 360);
  assert(Math.abs((await between()) - apart) < 0.05);
  const before = await placeOf(0);
  await placeOf(1);
  await move(shape(1), 25, 0);
  await ready();
  assert.notEqual((await placeOf(0))[0], before[0]);
  assert(Math.abs((await between()) - apart) < 0.05);

  // Auto arrange keeps the pocket in one piece.
  await page.click('#addPocket [data-shape="hexagon"]');
  await ready();
  await page.click("#pack");
  await page.waitForSelector("#next:disabled");
  await ready();
  assert.equal(await page.locator("#layout .joined").count(), 1);
  assert(Math.abs((await between()) - apart) < 0.05);

  // The joined pocket is still there after a reload.
  await page.waitForSelector('#saveState:text("Saved")');
  await page.reload();
  await page.click(".openProject");
  await page.click(".partButton");
  await page.waitForSelector("#layout .joined");
  await page.selectOption("#objects", "0");
  await page.uncheck("#cutTogether");
  await move(shape(0), 0, 4);
  await ready();
  assert(Math.abs((await between()) - apart) > 0.5);
  assert.deepEqual(errors, []);
  if (process.env.SHOTS) {
    await page.screenshot({ path: process.env.SHOTS + "/joined.png" });
    await page.click("#cutView");
    await page.waitForTimeout(2500);
    await page.screenshot({ path: process.env.SHOTS + "/joined3d.png" });
  }
  console.log("Overlapping shapes join, move together and stay joined.");
} finally {
  await browser.close();
  server.httpServer.close();
}
