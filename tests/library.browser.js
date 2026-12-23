import assert from "node:assert/strict";
import { unfold } from "./unfold.js";
import { chromium } from "playwright";
import { preview } from "vite";

const server = await preview({ preview: { host: "127.0.0.1", port: 0 } });
const browser = await chromium.launch();
try {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 860 },
  });
  page.setDefaultTimeout(15000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(server.resolvedUrls.local[0]);
  // The buttons work once the project list has loaded.
  await page.waitForSelector("#emptyProjects");
  await page.click("#newProject");
  await page.fill("#projectName", "Library");
  await page.click("#saveProject");

  const shown = page.locator(".libraryCards li:visible .add");
  const tree = (name) =>
    page.locator("#libraryTree button", { hasText: name }).first();
  await page.click("#addFromLibrary");
  assert.equal(
    await page.evaluate(() => document.activeElement.id),
    "librarySearch",
  );
  const all = await shown.count();

  // The tree opens a category, then narrows to one of its groups.
  await tree("Batteries").click();
  const batteries = await shown.count();
  assert(batteries > 0 && batteries < all);
  assert.equal(await tree("Batteries").getAttribute("aria-expanded"), "true");
  await tree("Coin cells").click();
  assert((await shown.count()) < batteries);
  assert.match(await shown.first().textContent(), /CR2032|CR2025|CR2016|LR44/);

  // A search looks everywhere again.
  await page.fill("#librarySearch", "nothing like this");
  assert.equal(await shown.count(), 0);
  assert.match(await page.textContent("#libraryCount"), /No parts match/);
  await page.fill("#librarySearch", "m3x12 socket");
  assert.equal(await shown.count(), 1);
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".libraryCards li:not([hidden]) img")].every(
      (img) => img.src.startsWith("data:"),
    ),
  );

  await unfold(page, "#libraryFilters");
  // Filters combine with the search, and leave only the sizes that pass.
  const tick = (id, value) =>
    page.click(`#libraryFilters input[name="${id}"][value="${value}"]`);
  const image = () =>
    page.getAttribute(".libraryCards li:not([hidden]) img", "src");
  const small = await image();
  assert(
    await page.isDisabled('#libraryFilters input[name="width"][value="4"]'),
  );
  await tick("width", 2);
  assert.match(await shown.textContent(), /2 × 1 cells/);
  await page.waitForFunction((small) => {
    const { src } = document.querySelector(
      ".libraryCards li:not([hidden]) img",
    );
    return src.startsWith("data:") && src !== small;
  }, small);
  await page.fill("#librarySearch", "");
  const wide = await shown.count();
  assert(wide < all);
  await tick("height", 3);
  assert((await shown.count()) < wide);
  await page.click("#clearFilters");
  assert.equal(await shown.count(), all);
  assert(await page.isHidden("#clearFilters"));

  // The size buttons on a card set what it adds.
  await page.fill("#librarySearch", "m3x12 socket");
  await page.click('.picks button:visible:text-is("1 × 2")');
  assert.match(await shown.textContent(), /1 × 2 cells/);
  // Without its lip it leaves the stackable parts.
  await page.click('.picks label:visible:has-text("Stackable")');
  await tick("stacking", "Not stackable");
  assert.match(await shown.textContent(), /1 × 2 cells/);
  await shown.click();
  await page.click("#libraryDone");

  // The part opens like any other and can be edited.
  await page.waitForSelector("#next:enabled");
  assert.equal(await page.textContent("#partName"), "M3x12 socket head screws");
  assert.equal(await page.inputValue("#labelText"), "M3x12");
  assert.equal(await page.inputValue("#labelPicture"), "socket");
  assert.equal(await page.inputValue("#box-width"), "1");
  assert.equal(await page.inputValue("#box-depth"), "2");
  assert.equal(await page.isChecked("#stackable"), false);
  await page.selectOption("#labelPicture", "button");
  await page.waitForSelector("#next:enabled");

  // A baseplate for a drawer keeps the drawer's size. Typed sizes can be a bit
  // over 12 cells.
  await page.click("#closePart");
  await page.click("#addFromLibrary");
  await page.fill("#librarySearch", "maximera 40");
  assert.equal(await shown.count(), 1);
  assert.match(
    await shown.textContent(),
    /6\.5 × 11\.5 cells · For 280 × 504 mm/,
  );
  await shown.click();
  await page.click("#libraryDone");
  await page.waitForSelector("#next:enabled");
  assert.equal(await page.inputValue("#size0"), "279");
  assert.equal(await page.inputValue("#size1"), "503");
  await page.fill("#size1", "600");
  await page.press("#size1", "Enter");
  assert.equal(+(await page.inputValue("#size1")), 545.999);
  await page.fill("#size1", "503");

  for (let i = 0; i < 2; i++) {
    await page.click("#closePart");
    await page.click("#addFromLibrary");
    await page.fill("#librarySearch", "CR2032");
    await shown.first().click();
    // It stays open until the user is done.
    assert(await page.isVisible("#partLibrary"));
    await page.click("#libraryDone");
    await page.waitForSelector("#next:enabled");
    // A tray shows in 3D first, and its flat layout is one click away.
    assert(await page.isHidden("#cutBoard"));
    assert.equal(await page.textContent("#cutView"), "Edit tray");
    await page.click("#cutView");
    assert(await page.isVisible("#cutBoard"));
  }
  const name = await page.textContent("#partName");
  assert.match(name, / 2$/);

  // Several parts in one go. The last one opens, and the count starts over.
  await page.click("#closePart");
  await page.click("#addFromLibrary");
  assert(await page.isHidden("#libraryAdded"));
  await page.fill("#librarySearch", "AA battery holder");
  const badge = page.locator(".libraryCards li:visible .added").first();
  await shown.first().click();
  await shown.first().click();
  assert.equal(await badge.textContent(), "Added × 2");
  await shown.nth(1).click();
  await page
    .locator("#libraryAdded", { hasText: /^Added .+\. 3 parts so far\.$/ })
    .waitFor();
  const last = await shown.nth(1).locator("span").first();
  const lastName = await last.evaluate((e) => e.firstChild.data);
  await page.fill("#librarySearch", "Box 5");
  await page.waitForFunction(() =>
    document
      .querySelector(".libraryCards li:not([hidden]) img")
      .src.startsWith("data:"),
  );
  await page.click("#closePartLibrary");
  await page.waitForSelector("#partLibrary", { state: "hidden" });
  await page.waitForSelector("#next:enabled");
  assert.equal(await page.textContent("#partName"), lastName);
  assert(await page.isHidden("#cutBoard"));
  assert(
    await page.evaluate(() =>
      document.activeElement.classList.contains("partButton"),
    ),
  );

  // Everything survives a reload.
  await page.waitForSelector('#saveState:text("Saved")');
  await page.reload();
  await page.click(".openProject");
  const parts = page.locator(".partButton");
  assert.equal(await parts.count(), 7);
  await parts.first().click();
  await page.waitForSelector("#next:enabled");
  assert.equal(await page.inputValue("#labelPicture"), "button");
  await parts.last().click();
  await page.waitForSelector("#next:enabled");
  assert.equal(await page.textContent("#cutError"), "");

  // Angled holders are special boxes with only a few settings.
  await page.click("#closePart");
  await page.click("#addFromLibrary");
  await page.fill("#librarySearch", "angled torx");
  await page.locator(".libraryCards li:visible .add").first().click();
  await page.click("#libraryDone");
  await page.waitForSelector("#next:enabled");
  assert(await page.isVisible("#tiltNote"));
  assert(await page.isHidden("#boxShape"));
  assert(await page.isVisible("#boxMagnets"));
  await unfold(page, "#boxColors");
  assert(await page.isVisible("#textSwatch"));
  await page.click("#reset");
  await page.waitForSelector("#next:enabled");
  assert(await page.isVisible("#tiltNote"));
  assert.equal(await page.textContent("#boxError"), "");
  assert.deepEqual(errors, []);
  console.log("Parts library passed");
} finally {
  await browser.close();
  server.httpServer.close();
}
