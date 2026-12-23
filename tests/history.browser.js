import assert from "node:assert/strict";
import { unfold } from "./unfold.js";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1360, height: 860 },
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  const click = (selector) => page.click(selector);
  const key = (name) => page.keyboard.press(name);
  const text = (selector) => page.textContent(selector);
  await mkdir("output/browser", { recursive: true });
  const shot = (name) =>
    page.screenshot({ path: "output/browser/history-" + name + ".png" });
  // The project as it is stored in this browser.
  async function project() {
    await page.waitForSelector('#saveState:text("Saved")');
    return page.evaluate(
      () =>
        new Promise((resolve) => {
          indexedDB.open("gridstow", 1).onsuccess = ({ target }) => {
            const db = target.result;
            db
              .transaction("projects")
              .objectStore("projects")
              .getAll().onsuccess = (e) => {
              db.close();
              resolve(e.target.result[0].project);
            };
          };
        }),
    );
  }
  const states = [];
  const step = async () => states.push(await project());
  // Objects get their places a bit later. The tray size is cleared as soon as
  // something changes, and an empty cutout has none.
  const tray = () =>
    page.waitForFunction(() => {
      const empty = !document.getElementById("objects").options.length;
      return empty || document.getElementById("cutSize").textContent;
    });

  await click("#newProject");
  await page.fill("#projectName", "Desk");
  await click("#saveProject");
  assert(await page.isDisabled("#undo"));
  assert(await page.isDisabled("#redo"));
  await step();

  await click("#cardPlate");
  await step();
  await click("#closePart");
  await click("#cardBox");
  await step();
  // Typing two digits in one field is one step.
  await click("#box-width");
  await key("ControlOrMeta+a");
  await page.keyboard.type("10");
  await key("Enter");
  assert.equal(await page.inputValue("#box-width"), "10");
  await step();
  await click("#editPartName");
  await page.fill(".nameInput", "Pens");
  await key("Enter");
  await step();
  await click("#closePart");
  await click("#cardCutout");
  await tray();
  await step();
  await click('[data-shape="rectangle"]');
  await tray();
  await step();
  await click('[data-shape="circle"]');
  await tray();
  await step();
  // One drag of a pocket.
  const pocket = await page
    .locator('#cutBoard g[data-index="1"]')
    .boundingBox();
  const [x, y] = [pocket.x + pocket.width / 2, pocket.y + pocket.height / 2];
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 6, y + 9, { steps: 5 });
  await page.mouse.up();
  await tray();
  await step();
  await unfold(page, "#projectSettings");
  await page.check("#projectMagnets-on");
  await step();
  await click("#newArrangement");
  await step();
  await click('#plateCards button:has-text("Baseplate 1")');
  await step();
  await click('.partButton:has-text("Pens")');
  await click("#deletePart");
  await click("#confirmAction");
  await step();

  // Looking around is not a step.
  await click('.partButton:has-text("Cutout 1")');
  await tray();
  await click(".layoutButton");
  await click("#closeArrangement");
  await shot("before");

  const settle = async () => {
    if (await page.isVisible("#cutControls")) await tray();
  };
  assert(await page.isDisabled("#redo"));
  for (const expected of states.slice(0, -1).reverse()) {
    await click("#undo");
    await settle();
    assert.deepEqual(await project(), expected);
  }
  assert(await page.isDisabled("#undo"));
  assert(await page.isVisible("#emptyParts"));
  for (const expected of states.slice(1)) {
    await key("ControlOrMeta+Shift+z");
    await settle();
    assert.deepEqual(await project(), expected);
  }
  assert(await page.isDisabled("#redo"));

  // The deleted part opens when it comes back.
  await key("ControlOrMeta+z");
  assert.equal(await text("#partName"), "Pens");
  assert.equal(await page.inputValue("#box-width"), "10");
  assert.equal(await text("#announcer"), "Undone.");
  await shot("after");

  // Undo on the print page stays there.
  await click("#steps button:last-child:not([disabled])");
  const bed = await page.inputValue("#bedX");
  await unfold(page, "#bedSettings");
  await page.fill("#bedX", "199");
  await key("Tab");
  await key("ControlOrMeta+z");
  assert.equal(await page.inputValue("#bedX"), bed);
  await page.waitForSelector('#steps button:last-child[aria-pressed="true"]');
  await click("#steps button:first-child");

  // The browser undoes text that is being typed.
  await click("#projectTitle");
  await page.keyboard.type("Other");
  await key("ControlOrMeta+z");
  assert(await page.isVisible(".nameInput"));
  await key("Escape");
  assert.equal(await text("#projectTitle"), "Desk");

  // The undone project is what gets saved, and the steps end with it.
  await key("ControlOrMeta+z");
  const saved = await project();
  await click("#projects");
  await page.waitForSelector("#home:not([inert])");
  assert(await page.isHidden("#undo"));
  await click(".openProject");
  assert(await page.isDisabled("#undo"));
  assert.deepEqual(await project(), saved);
  await page.setViewportSize({ width: 375, height: 780 });
  await click(".partButton");
  await page.evaluate(() => scrollTo(0, 0));
  await shot("phone");
  assert.deepEqual(errors, []);
  console.log("Undo and redo passed.");
} finally {
  await browser.close();
  server.httpServer.close();
}
