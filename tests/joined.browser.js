// Building a pocket from overlapping shapes on the tray, and grouping shapes.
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
  assert(await page.isDisabled("#groupCuts"));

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

  // Select both with Shift and group them. Then they move and turn as one.
  const chosen = () => page.inputValue("#objects");
  const middle = async (i) => {
    const { x, y, width, height } = await shape(i).boundingBox();
    return [x + width / 2, y + height / 2];
  };
  const click = async (i, shift = false) => {
    if (shift) await page.keyboard.down("Shift");
    await page.mouse.click(...(await middle(i)));
    if (shift) await page.keyboard.up("Shift");
  };
  // The rectangle's middle is clear of the circle on its end.
  await click(0);
  assert.equal(await chosen(), "0");
  await click(1, true);
  assert.equal(await chosen(), "several");
  assert(await page.isHidden("#cutName"));
  await page.keyboard.press("Control+g");
  await ready();
  assert.equal(await chosen(), "group1");
  assert(await page.isVisible("#ungroupCuts"));
  await page.click("#cutPlace summary");
  await page.click('#cutAlign [data-align="bottom"]');
  await ready();
  assert(Math.abs((await between()) - apart) < 0.05);
  const [, , angle] = await placeOf(0);
  await page.selectOption("#objects", "group1");
  await page.fill("#cut-angle", "90");
  await page.press("#cut-angle", "Enter");
  await ready();
  assert(Math.abs((await between()) - apart) < 0.05);
  assert.equal((await placeOf(0))[2], (angle + 90) % 360);
  const before = [await placeOf(0), await placeOf(1)];
  await page.selectOption("#objects", "group1");
  await move(shape(0), 25, 0);
  await ready();
  assert.equal(await chosen(), "group1");
  const after = [await placeOf(0), await placeOf(1)];
  const steps = [0, 1].map((i) => after[i][0] - before[i][0]);
  assert(steps[0] > 1 && Math.abs(steps[0] - steps[1]) < 0.05);

  // The first click selects the group and the second one a shape inside it.
  await page.selectOption("#objects", "group1");
  await click(0);
  assert.equal(await chosen(), "0");
  await page.fill("#cut-depth", "14");
  await ready();
  assert.equal(await page.inputValue("#cut-depth"), "14");

  // Duplicate makes a second group, and Auto arrange keeps both in one piece.
  await page.selectOption("#objects", "group1");
  await page.click("#copyCut");
  await page.waitForFunction(
    () => document.querySelectorAll("#layout .joined").length === 2,
  );
  await ready();
  assert.equal(await chosen(), "group2");
  await page.click("#pack");
  await page.waitForSelector("#next:disabled");
  await ready();
  assert.equal(await page.locator("#layout .joined").count(), 2);
  assert(Math.abs((await between()) - apart) < 0.05);

  // Delete takes the whole group, and undo brings it back.
  await page.selectOption("#objects", "group2");
  await page.click("#deleteCut");
  await ready();
  assert.equal(await page.locator("#layout g[data-index]").count(), 2);
  await page.click("#undo");
  await page.waitForFunction(
    () => document.querySelectorAll("#layout g[data-index]").length === 4,
  );
  await ready();

  // Groups are still there after a reload. Then ungroup one.
  await page.waitForSelector('#saveState:text("Saved")');
  await page.reload();
  await page.click(".openProject");
  await page.click(".partButton");
  await page.waitForSelector("#layout .joined");
  await page.selectOption("#objects", "group1");
  await page.click("#ungroupCuts");
  await ready();
  assert.equal(await page.locator('#objects [value="group1"]').count(), 0);
  assert.equal(await page.locator('#objects [value="group2"]').count(), 1);
  // Several objects can also be picked from the list.
  await page.selectOption("#objects", "0");
  await page.click("#selectCuts");
  await page.selectOption("#objects", "2");
  assert.match(await page.textContent("#objects option:checked"), /3 selected/);
  await page.click("#groupCuts");
  await ready();
  assert.equal(await page.getAttribute("#selectCuts", "aria-pressed"), "false");
  assert.match(await page.textContent("#objects option:checked"), /3 objects/);
  assert.deepEqual(errors, []);
  console.log(
    "Overlapping shapes join, and groups move, copy and delete as one.",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
