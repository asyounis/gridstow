import assert from "node:assert/strict";
import { unfold } from "./unfold.js";
import { readFile, mkdir } from "node:fs/promises";
import { chromium } from "playwright";
import { build, preview } from "vite";

const config = {
  build: { outDir: "../../output/browser/arrange" },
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
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  const click = (selector) => page.click(selector);
  const status = (text) =>
    page.waitForSelector(`#arrangeStatus:has-text("${text}")`);
  const saved = () => page.waitForSelector('#saveState:text("Saved")');
  const shot = (name) =>
    page.screenshot({ path: "output/browser/arrange-" + name + ".png" });
  await mkdir("output/browser", { recursive: true });
  async function box(name, width, depth, height, lip) {
    await click("#closePart");
    await click("#cardBox");
    await page.fill("#box-width", String(width));
    await page.fill("#box-depth", String(depth));
    await page.fill("#box-height", String(height));
    if (lip) await page.check("#stackable");
    await click("#editPartName");
    await page.fill(".nameInput", name);
    await page.keyboard.press("Enter");
  }
  const add = (name) => click(`.arrangePart:has-text("${name}")`);
  async function saveFile() {
    await saved();
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      click("#downloadProject"),
    ]);
    const path = await file.path();
    return { path, project: JSON.parse(await readFile(path, "utf8")) };
  }

  // Creating a project works once the project list has loaded.
  await page.waitForSelector("#emptyProjects");
  await click("#newProject");
  await page.fill("#projectName", "Kitchen");
  await click("#saveProject");
  await click("#newArrangement");
  await page.waitForSelector("#plateChoice");
  assert.match(await page.textContent("#plateChoiceHint"), /no baseplate yet/);
  await click(".newPlate");
  assert.equal(await page.textContent("#partName"), "Baseplate 1");
  await box("Lipped", 2, 2, 3, true);
  await box("Half", 2, 1, 3, false);
  await box("Plain", 1, 1, 6, false);
  await click("#closePart");
  await click("#cardCutout");

  await click('.layoutButton:has-text("Layout 1")');
  await click('#plateCards button:has-text("Baseplate 1")');
  assert(await page.isVisible("#arrangeView canvas"));
  await add("Cutout 1");
  await status("no objects yet");
  await add("Lipped");
  await status("Placed on the baseplate");
  // The slider stops at the highest layer in use.
  assert.equal(await page.getAttribute("#layer", "max"), "1");
  assert(await page.isDisabled("#layerUp"));
  // One arrow press carries a bin from the plate onto its neighbor.
  await add("Half");
  await status("Placed on the baseplate");
  await page.keyboard.press("ArrowLeft");
  await status("can still slide");
  assert.equal(await page.textContent("#layerName"), "2");
  assert.match(
    await page.textContent("#arrangeChecks"),
    /slide toward the front/,
  );
  await add("Half");
  await status("Locked onto");
  assert.equal(await page.textContent("#checksSummary"), "All locked in");
  assert.equal(await page.textContent("#stackHeight"), "42 mm");
  assert.equal(await page.getAttribute("#layer", "max"), "2");
  // Every part and the whole layout get a filament estimate.
  await unfold(page, "#whatToPrint");
  await page.waitForSelector(
    '#layoutFilamentAmount:text-matches("^about [0-9]+ g · [0-9]+ m$")',
  );
  const rows = await page.locator("#printList li").allTextContents();
  const row = /^(.+)about (\d+) g( each)?×(\d+)$/;
  assert.deepEqual(
    rows.map((text) => {
      const [, name, , each, count] = row.exec(text) ?? [text];
      return [name, !!each, +count];
    }),
    [
      ["Baseplate 1", false, 1],
      ["Lipped", false, 1],
      ["Half", true, 2],
    ],
  );
  const sum = rows
    .map((text) => row.exec(text))
    .reduce((n, [, , g, , count]) => n + g * count, 0);
  const total = parseInt(
    (await page.textContent("#layoutFilamentAmount")).slice(6),
  );
  assert(Math.abs(sum - total) <= 3, `${sum} g is far from ${total} g`);
  assert.equal(await page.textContent("#layoutFilamentNote"), "");
  assert.equal(await page.textContent("#printTotal"), "4 total");
  await shot("stacked");
  await click("#layerDown");
  assert.equal(await page.textContent("#layerCount"), "1 part");
  // Higher layers turn to grey glass, and hide on request.
  const canvas = () =>
    page
      .locator("#arrangeView")
      .screenshot({ mask: [page.locator("#layers")] });
  const glass = await canvas();
  await shot("glass");
  await click("#hideAbove");
  assert.equal(await page.textContent("#hideAbove"), "Show layers above");
  assert(!glass.equals(await canvas()));
  await shot("hidden");
  await click("#hideAbove");
  assert.equal(await page.textContent("#hideAbove"), "Hide layers above");
  await add("Plain");
  await status("Placed on the baseplate");
  assert.equal(await page.textContent("#placedCount"), "4");

  // Dragging in the top view: one cell is a known number of pixels.
  await click("#arrangeTop");
  const items = async () => (await saveFile()).project.arrangements[0].items;
  let before = await items();
  const lipped = before[0];
  const area = await page.locator("#arrangeView").boundingBox();
  const zoom = Math.min((area.width - 220) / 210, (area.height - 130) / 168);
  const at = (x, y) => [
    area.x + area.width / 2 + (x - 2.5) * 42 * zoom,
    area.y + area.height / 2 + (y - 2) * 42 * zoom,
  ];
  async function dragTo(from, to, name) {
    await page.mouse.move(...at(...from));
    await page.mouse.down();
    await page.mouse.move(...at(...to), { steps: 8 });
    if (name) await shot(name);
    await page.mouse.up();
  }
  assert.deepEqual([lipped.x, lipped.y], [0, 0]);
  await dragTo([0.5, 0.5], [2.5, 2.5], "dragging");
  let after = await items();
  // The two halves on top came along.
  assert.deepEqual(
    after.slice(-3).map((i) => [i.x, i.y]),
    [
      [2, 2],
      [2, 2],
      [2, 3],
    ],
  );
  // Dropping the bare bin on the stack is refused and leaves it in place.
  const plain = after[0];
  await dragTo([plain.x + 0.5, plain.y + 0.5], [2.5, 2.5], "refused");
  await status("“Half” has no stacking lip");
  assert.deepEqual(await items(), after);
  // Drag a new part from the list.
  const card = await page
    .locator('.arrangePart:has-text("Lipped")')
    .boundingBox();
  await page.mouse.move(card.x + 60, card.y + 20);
  await page.mouse.down();
  await page.mouse.move(...at(1, 3), { steps: 10 });
  await page.mouse.up();
  await status("Placed on the baseplate");
  const added = (await items()).at(-1);
  assert.deepEqual([added.x, added.y], [0, 2]);
  await page.keyboard.press("Control+z");
  await status("Undone");
  assert.deepEqual(await items(), after);

  // Keyboard: select, move and rotate.
  await page.mouse.click(...at(plain.x + 0.5, plain.y + 0.5));
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("r");
  const moved = (await items()).at(-1);
  assert.deepEqual([moved.y, moved.turn], [plain.y + 1, (plain.turn + 1) % 4]);

  // The other hotkeys. A mouse click on a card leaves them ready to use.
  const placedCount = (n) =>
    page.waitForSelector(`#placedCount:text-is("${n}")`);
  const layerName = () => page.textContent("#layerName");
  await add("Plain");
  await placedCount(5);
  await page.keyboard.press("r");
  await status("Rotated");
  await page.keyboard.press("d");
  await placedCount(6);
  await page.keyboard.press("Delete");
  await placedCount(5);
  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+z");
  await placedCount(4);
  await page.keyboard.press("Shift+ArrowUp");
  await page.keyboard.press("Shift+ArrowUp");
  assert.equal(await layerName(), "2");
  await page.keyboard.press("Shift+ArrowDown");
  assert.equal(await layerName(), "1");
  await page.keyboard.press("h");
  assert.equal(await page.textContent("#hideAbove"), "Show layers above");
  await page.keyboard.press("h");
  // R turns a part in mid-drag, both from the list and on the plate.
  const kept = await items();
  const half = await page
    .locator('.arrangePart:has-text("Half")')
    .boundingBox();
  await page.mouse.move(half.x + 60, half.y + 20);
  await page.mouse.down();
  await page.mouse.move(...at(0.5, 1), { steps: 8 });
  await page.keyboard.press("r");
  await status("Press R to rotate");
  await shot("turning");
  await page.mouse.up();
  let turned = (await items()).at(-1);
  assert.deepEqual([turned.x, turned.y, turned.turn], [0, 0, 1]);
  await page.mouse.move(...at(0.5, 0.5));
  await page.mouse.down();
  await page.mouse.move(...at(1, 2.5), { steps: 8 });
  await page.keyboard.press("r");
  await page.mouse.up();
  turned = (await items()).at(-1);
  assert.deepEqual([turned.x, turned.y, turned.turn], [0, 2, 2]);
  await page.keyboard.press("Control+z");
  await page.keyboard.press("Control+z");
  assert.deepEqual(await items(), kept);
  await page.mouse.click(...at(plain.x + 0.5, plain.y + 1.5));
  assert(await page.isVisible("#arrangeSelected"));
  await page.keyboard.press("t");
  await click("#hotkeys summary");
  await shot("hotkeys");
  await click("#hotkeys summary");
  await page.keyboard.press("Escape");
  assert(await page.isHidden("#arrangeSelected"));

  await click("#editArrangementName");
  await page.fill(".nameInput", "Utensils");
  await page.keyboard.press("Enter");
  // The controls sit under the open layout in the sidebar.
  assert(await page.isVisible(".layoutRow #layoutTools"));
  await click("#renameArrangement");
  await page.fill(".layoutRow .nameInput", "Cutlery");
  await page.keyboard.press("Enter");
  assert.equal(await page.textContent("#arrangementName"), "Cutlery");
  await click("#copyArrangement");
  await page.waitForSelector('#arrangementName:text("Cutlery copy")');
  await page.waitForSelector('#placedCount:text("4")');
  assert.equal(await page.locator(".layoutRow").count(), 2);
  assert(await page.isVisible(".layoutRow:last-child #layoutTools"));
  // Each layout has a picture that follows its contents.
  const picture = (row) =>
    page.getAttribute(`.layoutRow:${row}-child img`, "src");
  const drawn = (n) =>
    page.waitForFunction(
      (n) =>
        document.querySelectorAll('.layoutRow img[src^="data:image/png"]')
          .length === n,
      n,
    );
  await drawn(2);
  const original = await picture("first");
  assert.equal(await picture("last"), original);
  await click("#layerDown");
  await add("Lipped");
  await page.waitForFunction(
    (old) => document.querySelector(".layoutRow:last-child img").src !== old,
    original,
  );
  assert.equal(await picture("first"), original);
  assert.match(await page.textContent(".layoutRow:last-child"), /5 parts/);
  await shot("tools");
  await click("#deleteArrangement");
  await click("#confirmAction");
  await page.waitForSelector("#emptyParts");
  assert.equal(await page.locator(".layoutRow").count(), 1);
  assert(await page.isHidden("#layoutTools"));
  await click(".layoutButton");
  await click("#renameArrangement");
  await page.fill(".layoutRow .nameInput", "Utensils");
  await page.keyboard.press("Enter");
  await click("#arrange3d");
  await shot("layers");

  // Save, import and reopen from the browser's own storage.
  const { path, project } = await saveFile();
  assert.equal(project.arrangements[0].name, "Utensils");
  await click("#projects");
  await page.waitForSelector("#home:not([inert])");
  await page.click(".openProject");
  await click('.layoutButton:has-text("Utensils")');
  await page.waitForSelector('#placedCount:text("4")');
  await click("#projects");
  await page.waitForSelector("#home:not([inert])");
  await page.setInputFiles("#projectFile", path);
  await click('.layoutButton:has-text("Utensils")');
  await page.waitForSelector('#placedCount:text("4")');
  assert.deepEqual((await saveFile()).project, project);

  // Changing a part later is caught by the fit check.
  await click('.partButton:has-text("Lipped")');
  await page.uncheck("#stackable");
  await click('.layoutButton:has-text("Utensils")');
  await page.waitForSelector(
    '#arrangeChecks .error:has-text("no stacking lip")',
  );
  await shot("conflict");
  await click('.partButton:has-text("Baseplate 1")');
  await click("#deletePart");
  assert.match(await page.textContent("#confirmMessage"), /Utensils/);
  await shot("delete");
  await click("#confirmAction");
  await click('.layoutButton:has-text("Utensils")');
  await page.waitForSelector("#plateChoice");
  await page.setViewportSize({ width: 390, height: 800 });
  await click(".newPlate");
  await click("#railToggle");
  await click('.layoutButton:has-text("Utensils")');
  await click('#plateCards button:has-text("Baseplate 1")');
  await page.waitForSelector('#placedCount:text("4")');
  await click("#arrangeTop");
  await page.mouse.click(195, 700);
  await shot("phone");

  // Half sizes, from the box editor to half-cell steps in a layout.
  await page.setViewportSize({ width: 1360, height: 860 });
  await click(`.partButton:has-text("Plain")`);
  await box("Narrow", 2, 1, 3, false);
  assert.equal(await page.getAttribute("#box-width", "step"), "1");
  await unfold(page, "#boxWalls");
  await page.check("#halfCells");
  await click('[aria-label="Decrease Width (X)"]');
  assert.equal(await page.inputValue("#box-width"), "1.5");
  await page.waitForSelector('#footprint:has-text("62.5")');
  await shot("half-box");
  await page.uncheck("#halfCells");
  assert.equal(await page.inputValue("#box-width"), "2");
  await unfold(page, "#boxWalls");
  await page.check("#halfCells");
  await page.fill("#box-width", "1.5");
  // A new part starts with whole cells again.
  await box("Whole", 1, 1, 3, false);
  assert(!(await page.isChecked("#halfCells")));
  await click("#newArrangement");
  await click('#plateCards button:has-text("Baseplate 1")');
  await add("Narrow");
  await status("Placed on the baseplate");
  await page.keyboard.press("ArrowRight");
  await status("Column 1.5, row 1");
  await click("#arrangeTop");
  const last = async () => (await saveFile()).project.arrangements.at(-1).items;
  await dragTo([1.2, 0.5], [2.7, 1.5], "half-drag");
  assert.deepEqual(
    (await last()).map((i) => [i.x, i.y]),
    [[2, 1]],
  );
  // Whole feet keep to whole cells.
  await add("Whole");
  await dragTo([0.5, 0.5], [1.1, 2.6]);
  const { x, y } = (await last()).at(-1);
  assert.deepEqual([x, y], [1, 2]);
  await shot("half-layout");

  // A baseplate that ends in half a cell, with a half-size box in it.
  await click('.partButton:has-text("Baseplate 1")');
  assert(await page.isHidden("#plateHalvesNote"));
  await page.check("#plateHalves");
  await click('#sizes [aria-label="Increase Width (X)"]');
  assert.equal(await page.inputValue("#size0"), "5.5");
  await page.uncheck("#plateHalves");
  await click('#mode button:has-text("Dimensions")');
  await page.fill("#size0", "235");
  await page.waitForSelector("#plateHalvesNote:has-text('has room')");
  await page.check("#plateHalves");
  assert.match(await page.textContent("#fitSize"), /5\.5 × 4/);
  await unfold(page, "#plateMagnets");
  await page.check("#plateMagnets-on");
  await shot("half-plate");
  await page.uncheck("#plateMagnets-on");
  await box("Slim", 1, 1, 3, false);
  await unfold(page, "#boxWalls");
  await page.check("#halfCells");
  await click('[aria-label="Decrease Width (X)"]');
  await click('.layoutButton:has-text("Layout 1")');
  await add("Slim");
  for (let i = 0; i < 11; i++) await page.keyboard.press("ArrowRight");
  await status("Already at the edge");
  assert.equal((await last()).at(-1).x, 5);
  await shot("half-plate-layout");
  assert.deepEqual(errors, []);
  console.log("Arranging, stacking checks, layers and saving passed.");
} finally {
  await browser.close();
  server.httpServer.close();
}
