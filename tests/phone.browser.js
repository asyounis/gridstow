// Use the app on a phone, with a finger.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium, devices } from "playwright";
import { build, preview } from "vite";

const output = "output/browser/phone";
const config = {
  build: { outDir: "../../" + output + "/app" },
  logLevel: "error",
};
await build(config);
await mkdir(output, { recursive: true });
const server = await preview({
  ...config,
  preview: { host: "127.0.0.1", port: 0 },
});
const browser = await chromium.launch();
try {
  const context = await browser.newContext(devices["iPhone 13"]);
  const page = await context.newPage();
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);

  const cdp = await context.newCDPSession(page);
  const touch = (type, ...points) =>
    cdp.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: points.map(([x, y], id) => ({ x, y, id })),
    });
  // Rest before lifting, as when placing something. A finger that lifts while it
  // moves is a flick, and the browser ignores a tap that stops a flick.
  async function lift() {
    await page.waitForTimeout(150);
    await touch("touchEnd");
  }
  async function drag(from, to) {
    await touch("touchStart", from);
    for (let i = 1; i <= 6; i++)
      await touch(
        "touchMove",
        from.map((n, axis) => n + ((to[axis] - n) * i) / 6),
      );
    await lift();
  }
  const middle = async (selector) => {
    const { x, y, width, height } = await page.locator(selector).boundingBox();
    return [x + width / 2, y + height / 2];
  };
  // Nothing may stick out of the screen, be too small to tap or make Safari
  // zoom in when it gets the focus.
  async function check(name) {
    const problems = await page.evaluate(() => {
      const root =
        [...document.querySelectorAll("dialog[open]")].at(-1) ?? document;
      const found = [];
      if (document.documentElement.scrollWidth > innerWidth)
        found.push("The page is wider than the screen");
      for (const el of root.querySelectorAll("button, input, select")) {
        if (!el.checkVisibility() || el.closest("[inert]")) continue;
        const { width, height } = el.getBoundingClientRect();
        const id = el.id || el.ariaLabel || el.textContent.trim();
        const box = /checkbox|radio|range/.test(el.type);
        if (!box && el.localName !== "button")
          if (parseFloat(getComputedStyle(el).fontSize) < 16)
            found.push(id + " has small text");
        // The ? buttons reach past their edges.
        if (
          el.localName === "button" &&
          !el.matches(".help") &&
          Math.min(width, height) < 28
        )
          found.push(`${id} is ${width} × ${height}`);
      }
      return found;
    });
    assert.deepEqual(problems, [], name);
    await page.screenshot({ path: `${output}/${name}.png` });
  }
  const inView = async (selector) => {
    const box = await page.locator(selector).boundingBox();
    const { height } = page.viewportSize();
    return box && box.y >= 0 && box.y + box.height <= height;
  };

  await page.waitForSelector("#emptyProjects");
  await check("start");
  await page.tap("#newProject");
  await check("new-project");
  await page.fill("#projectName", "Workshop");
  await page.tap("#saveProject");
  await page.waitForSelector("#emptyParts:not([hidden])");
  await check("project");

  // The editor opens at the top, with the sidebar folded into one bar.
  await page.locator("#cardBox").tap();
  await page.waitForSelector("#next:enabled");
  assert(await page.isHidden("#parts"));
  assert.equal(await page.textContent("#railName"), "Box 1");
  assert.equal(await page.evaluate(() => scrollY), 0);
  for (const id of ["#railToggle", "#viewer", "#cellSize"])
    assert(await inView(id), id);
  await check("box");
  // The tabs, undo and the preview stay while the settings scroll.
  await page.locator("#boxLid summary").tap();
  assert((await page.evaluate(() => scrollY)) > 100);
  for (const id of ["#undo", "#steps", "#viewer"]) assert(await inView(id), id);
  await page.locator("#next").tap();
  await page.waitForSelector("#export:enabled");
  assert(await inView("#setupTitle"));
  await check("print-setup");

  // The sidebar unfolds, and picking a part folds it again.
  await page.tap("#railToggle");
  assert.equal(await page.getAttribute("#railToggle", "aria-expanded"), "true");
  await check("menu");
  await page.tap("#copyPart");
  assert.equal(await page.textContent("#railName"), "Box 1 copy");
  assert(await page.isHidden("#parts"));
  // Changing a project setting keeps it open.
  await page.tap("#railToggle");
  await page.tap("#projectSettings summary");
  await page.locator("#sharedHeight").tap();
  assert(await page.isVisible("#parts"));
  await page.locator("#sharedHeight").tap();
  await page.locator(".partRow:first-child .partButton").tap();
  assert.equal(await page.textContent("#railName"), "Box 1");
  assert(await page.isHidden("#parts"));
  await page.tap("#railClose");
  assert(await page.isVisible("#emptyParts"));
  assert(await page.isHidden("#railBar"));

  // Drag a part across a layout, then pinch with a finger on that part.
  await page.locator("#cardPlate").tap();
  await page.waitForSelector("#next:enabled");
  await page.tap("#railClose");
  await page.tap("#newArrangement");
  await check("choose-baseplate");
  await page.locator("#plateCards button").first().tap();
  assert.match(await page.textContent("#arrangeStatus"), /^Tap a part/);
  await page.locator(".arrangePart").first().tap();
  await page.waitForSelector('#placedCount:text("1")');
  await page.evaluate(() => scrollTo(0, 0));
  await page.tap("#arrangeTop");
  await check("layout");
  const spot = () => page.locator("#placedParts option:checked").textContent();
  assert.match(await spot(), /column 1, row 1/);
  // The canvas fits 5 × 4 cells above the buttons of the selected part.
  const [cx, cy] = await middle("#arrangeView canvas");
  const { width } = await page.locator("#arrangeView").boundingBox();
  const cell = (width - 150) / 5;
  const from = [cx - 1.5 * cell, cy - 22 - 0.4 * cell];
  await drag(from, [from[0] + cell, from[1] + cell]);
  assert.match(await spot(), /column 2, row 2/);
  const part = [from[0] + cell, from[1] + cell];
  await touch("touchStart", part);
  await touch("touchStart", part, [part[0] + 60, part[1]]);
  await touch("touchMove", part, [part[0] + 90, part[1]]);
  await touch("touchMove", part, [part[0] + 120, part[1]]);
  await lift();
  assert.match(await spot(), /column 2, row 2/);
  // It zoomed in, so the same distance is now less than a whole cell.
  await page.screenshot({ path: `${output}/pinched.png` });
  await drag(part, [part[0] + cell * 0.8, part[1]]);
  assert.match(await spot(), /column 2, row 2/);
  await page.tap("#turnItem");
  await page.waitForSelector('#arrangeStatus:text("Rotated")');
  await page.tap("#railClose");

  // The first steps of a cutout are all there, then the tray fills the view.
  await page.locator("#cardCutout").tap();
  await check("cutout");
  for (const id of ["#startCut", "#emptyCut [data-hole-grid]"])
    assert(
      await page.locator(id).evaluate((el) => {
        el.scrollIntoView({ block: "center" });
        const { x, y } = el.getBoundingClientRect();
        return el.contains(document.elementFromPoint(x + 20, y + 20));
      }),
      id,
    );
  await page.locator('#emptyCut [data-shape="rectangle"]').tap();
  await page.waitForSelector("#next:enabled");
  await page.evaluate(() => {
    document.activeElement.blur();
    scrollTo(0, 0);
  });
  const pocket = '#layout g[data-index="0"]';
  const before = await page.getAttribute(pocket, "transform");
  const start = await middle(pocket);
  await drag(start, [start[0], start[1] - 12]);
  await page.waitForFunction(
    ([pocket, before]) =>
      document.querySelector(pocket).getAttribute("transform") !== before,
    [pocket, before],
  );
  await page.waitForSelector("#next:enabled");
  await check("tray");

  // A corner is picked up from beside its dot, and shown enlarged.
  await page.setInputFiles("#photo", "tests/fixtures/paper.png");
  await page.waitForSelector("#calibrate[open]", { timeout: 30000 });
  await check("photo");
  const dot = '#calImage circle[data-index="1"]';
  const [x, y] = await middle(dot);
  assert(await page.isHidden("#cornerZoom"));
  await touch("touchStart", [x - 20, y + 12]);
  await touch("touchMove", [x - 30, y + 17]);
  assert(await page.isVisible("#cornerZoom"));
  await page.screenshot({ path: `${output}/corner.png` });
  const zoomed = await page.locator("#cornerZoom").boundingBox();
  assert(zoomed.x + zoomed.width < x - 30);
  await touch("touchEnd");
  assert(await page.isHidden("#cornerZoom"));
  const [movedX, movedY] = await middle(dot);
  assert(Math.abs(movedX - (x - 10)) < 1.5 && Math.abs(movedY - y - 5) < 1.5);
  await page.locator("#extract").tap();
  await page.waitForSelector("#calibrate", { state: "hidden" });
  await page.waitForSelector("#next:enabled");

  await page.tap("#railClose");
  await page.locator("#addFromLibrary").tap();
  await page.fill("#librarySearch", "AAA");
  await check("library");
  await page.tap("#libraryDone");

  // On its side, everything still fits.
  await page.setViewportSize({ width: 750, height: 342 });
  await page.locator(".partButton").first().tap();
  await page.waitForSelector("#next:enabled");
  assert(await page.isHidden("#parts"));
  await check("sideways");
  assert.deepEqual(errors, []);
  console.log("Phone layout, menu, drags, pinches and corners passed.");
} finally {
  await browser.close();
  server.httpServer.close();
}
