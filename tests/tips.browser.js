// Try the ? buttons with a mouse, a keyboard and a finger.
import assert from "node:assert/strict";
import { chromium } from "playwright";
import { preview } from "vite";
import { tips } from "../src/static/tips.js";
import { unfold } from "./unfold.js";

const server = await preview({
  base: "/grid/",
  preview: { host: "127.0.0.1", port: 0 },
});
const browser = await chromium.launch();
const start = async (options) => {
  const page = await browser.newPage(options);
  page.setDefaultTimeout(10000);
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#emptyProjects");
  await page.click("#newProject");
  await page.fill("#projectName", "Help");
  await page.click("#saveProject");
  return page;
};
const help = (id) => `.help[aria-describedby="${id}-tip"]`;
const shown = (page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".tip:popover-open")].map((tip) => tip.id),
  );
const only = (page, ...ids) =>
  page.waitForFunction(
    (ids) =>
      [...document.querySelectorAll(".tip:popover-open")]
        .map((tip) => tip.id)
        .join() === ids.join(),
    ids.map((id) => id + "-tip"),
  );
try {
  const page = await start({ viewport: { width: 1280, height: 800 } });
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));

  // Each one has a name and its text, and leaves the setting's own name alone.
  const all = await page.locator(".help").evaluateAll((buttons) =>
    buttons.map((button) => ({
      id: button.getAttribute("aria-describedby").slice(0, -4),
      name: button.getAttribute("aria-label"),
      text: document.getElementById(button.getAttribute("aria-describedby"))
        .textContent,
      nested: !!button.closest("label, summary, button button"),
    })),
  );
  assert.equal(all.length, Object.keys(tips).length);
  for (const { id, name, text, nested } of all) {
    assert.equal(text, tips[id]);
    assert.match(name, /^Help: [^?]{3,40}$/);
    assert(!nested, id);
  }
  await page.click("#cardBox");
  await page
    .getByRole("checkbox", { name: "Stacking lip", exact: true })
    .waitFor();

  // Hovering shows it, and the pointer can move onto the text.
  await page.hover(help("stackable"));
  await only(page, "stackable");
  await page.hover("#stackable-tip");
  await page.waitForTimeout(400);
  assert.deepEqual(await shown(page), ["stackable-tip"]);
  await page.mouse.move(900, 500);
  await only(page);

  // A click keeps it open until the next one, and changes no setting.
  await page.click(help("stackable"));
  await page.mouse.move(900, 500);
  await page.waitForTimeout(400);
  assert.deepEqual(await shown(page), ["stackable-tip"]);
  await page.click(help("labelToggle"));
  await only(page, "labelToggle");
  await page.click(help("labelToggle"));
  await only(page);
  await page.click(help("labelToggle"));
  await page.mouse.click(900, 500);
  await only(page);
  assert.equal(await page.isChecked("#stackable"), false);
  assert.equal(await page.isChecked("#labelToggle"), false);
  // The label beside it still switches the setting.
  await page.click('label[for="stackable"]');
  assert(await page.isChecked("#stackable"));

  // The keyboard reaches it just before the setting.
  await page.focus("#stackable");
  await page.keyboard.press("Shift+Tab");
  await only(page, "stackable");
  await page.keyboard.press("Escape");
  await only(page);
  await page.keyboard.press("Enter");
  await only(page, "stackable");
  await page.keyboard.press("Tab");
  await only(page);

  // Everything stays reachable, with the current values on closed sections.
  assert(await page.isHidden("#scoop"));
  await unfold(page, "#boxFingers");
  await page.check("#scoop");
  assert.equal(await page.textContent("#boxFingers > summary small"), "Scoop");
  // The way to print it is in view, wherever the panel is scrolled.
  for (const top of [0, 9999]) {
    await page.evaluate(
      (top) => (document.getElementById("design").scrollTop = top),
      top,
    );
    const { y, height } = await page.locator("#next").boundingBox();
    assert(y > 0 && y + height <= 800);
  }
  assert.deepEqual(errors, []);
  await page.close();

  // On a phone, a tap opens it and a tap elsewhere closes it.
  const phone = await start({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  await phone.tap("#cardPlate");
  await phone.tap(help("plateHalves"));
  await only(phone, "plateHalves");
  const box = await phone.locator("#plateHalves-tip").boundingBox();
  assert(box.x >= 0 && box.x + box.width <= 390);
  await phone.tap("#plateStyle h2");
  await only(phone);
  assert.equal(await phone.isChecked("#plateHalves"), false);
  assert.equal(
    await phone.evaluate(() => document.documentElement.scrollWidth),
    390,
  );
  console.log("Help passed");
} finally {
  await browser.close();
  await server.close();
}
