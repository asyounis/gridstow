// Share a part and a layout by link, and open them as someone else would.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { build, preview } from "vite";
import { pla } from "../src/static/colors.js";
import { readHash } from "../src/static/share.js";

const config = {
  build: { outDir: "../../output/browser/share" },
  logLevel: "error",
};
await build(config);
await mkdir("output/browser", { recursive: true });
const server = await preview({
  ...config,
  preview: { host: "127.0.0.1", port: 0 },
});
const browser = await chromium.launch();
try {
  const url = server.resolvedUrls.local[0];
  const errors = [],
    requests = [];
  async function person() {
    const context = await browser.newContext({
      viewport: { width: 1360, height: 860 },
      deviceScaleFactor: +(process.env.SCALE ?? 1),
      permissions: ["clipboard-read", "clipboard-write"],
    });
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("request", (r) => requests.push(r.url()));
    return page;
  }
  const shot = (page, name) =>
    page.screenshot({ path: `output/browser/share-${name}.png` });
  const copyLink = async (page) => {
    await page.click("#copyLink");
    await page.waitForSelector('#shareStatus:text("Link copied")');
    const link = await page.evaluate(() => navigator.clipboard.readText());
    assert.equal(await page.inputValue("#shareLink"), link);
    return link;
  };
  const saved = (page) => page.waitForSelector('#saveState:text("Saved")');
  const rows = (page) => page.locator(".projectRow").count();

  const ali = await person();
  await ali.goto(url);
  await ali.waitForSelector("#dashboard:not([inert])");
  await ali.click("#newProject");
  await ali.fill("#projectName", "Private workshop");
  await ali.click("#saveProject");
  await ali.click("#cardPlate");
  await ali.click("#closePart");
  await ali.click("#cardBox");
  await ali.fill("#box-width", "3");
  await ali.click("#editPartName");
  await ali.fill(".nameInput", "Screws <b>& nuts");
  // Sharing while a name is still being typed uses the new name.
  await ali.click("#sharePart");
  await ali.waitForSelector("#shareDesign");
  assert.equal(
    await ali.textContent("#shareTitle"),
    "Share “Screws <b>& nuts”",
  );
  assert(await ali.isHidden("#shareLong"));
  const partLink = await copyLink(ali);
  await shot(ali, "part");
  assert(partLink.startsWith(url + "#share=1."));
  await ali.click("#closeShare");
  await ali.click("#closePart");
  await ali.click("#newArrangement");
  await ali.click("#plateCards button");
  await ali.click(".arrangePart");
  await ali.waitForSelector('#arrangeStatus:has-text("Placed")');
  await ali.click("#shareArrangement");
  const layoutLink = await copyLink(ali);
  await ali.click("#closeShare");
  await saved(ali);

  // Someone else opens the part. Nothing is saved until they agree.
  const sam = await person();
  await sam.goto(partLink);
  await sam.waitForSelector("#openShared");
  assert.equal(await sam.textContent("#sharedName"), "Screws <b>& nuts");
  assert.equal(await sam.textContent("#sharedInfo"), "Box");
  await sam.waitForSelector('#sharedPicture[src^="data:image/png"]');
  await shot(sam, "open");
  await sam.click('#openShared button:text("Not now")');
  assert.equal(await rows(sam), 0);
  assert.equal(sam.url(), url);
  await sam.reload();
  await sam.waitForSelector("#emptyProjects");
  assert(await sam.isHidden("#openShared"));

  // Pasting the link into the open tab works too.
  await sam.goto(partLink);
  await sam.click("#openCopy");
  await sam.waitForSelector("#boxControls:not([hidden])");
  assert.equal(sam.url(), url);
  assert.equal(await sam.inputValue("#box-width"), "3");
  assert.equal(await sam.locator(".partButton").count(), 1);
  await sam.fill("#box-width", "5");
  await saved(sam);

  // A link pasted while a project is open saves that project first.
  await sam.fill("#box-width", "6");
  await sam.goto(layoutLink);
  await sam.waitForSelector('#sharedInfo:text("Layout · 1 part")');
  await sam.click("#openCopy");
  await sam.waitForSelector("#arrangeBody:not([hidden])");
  assert.equal(await sam.locator(".partButton").count(), 2);
  assert.equal(await sam.textContent("#placedCount"), "1");
  await shot(sam, "layout");
  await saved(sam);
  await sam.reload();
  await sam.waitForSelector(".projectRow");
  assert.equal(await rows(sam), 2);
  await sam.click('.openProject:has-text("Screws")');
  await sam.click(".partButton");
  assert.equal(await sam.inputValue("#box-width"), "6");
  await sam.click("#projects");

  // Damaged links explain themselves and save nothing.
  await sam.goto(partLink.slice(0, -10));
  await sam.waitForSelector('#projectStatus:text("incomplete or damaged")');
  assert.equal(await rows(sam), 2);
  assert.equal(sam.url(), url);

  // A whole project moves to another device, from inside it or from the list.
  await ali.click("#shareProject");
  await ali.waitForSelector("#shareDesign");
  const projectLink = await copyLink(ali);
  await shot(ali, "project");
  await ali.click("#closeShare");
  assert(projectLink.startsWith(url + "#share=2."));
  const phone = await person();
  await phone.setViewportSize({ width: 375, height: 780 });
  // Stand in for the phone's own menu for sending things to other apps.
  await phone.addInitScript(() => {
    navigator.canShare = () => true;
    navigator.share = async (data) => {
      window.sent = data.url;
    };
  });
  await phone.goto(projectLink);
  await phone.waitForSelector(
    '#sharedInfo:text("Project · 2 parts · 1 layout")',
  );
  await phone.waitForSelector('#sharedPicture[src^="data:image/png"]');
  await shot(phone, "phone-project");
  await phone.click("#openCopy");
  await phone.waitForSelector("#emptyParts:not([hidden])");
  assert.equal(await phone.textContent("#projectTitle"), "Private workshop");
  assert.equal(await phone.locator(".partButton").count(), 2);
  assert.equal(await phone.locator(".layoutButton").count(), 1);
  await saved(phone);
  await phone.click("#projects");
  await phone.click('.projectRow button:text("Share")');
  await phone.waitForSelector("#shareDesign");
  const again = await copyLink(phone);
  // Saving may reorder fields, so compare what the links open.
  const contents = (link) => readHash(new URL(link).hash, Object.values(pla));
  assert.deepEqual(await contents(again), await contents(projectLink));
  await phone.click("#sendShared");
  assert.equal(await phone.evaluate(() => window.sent), again);
  await shot(phone, "phone-send");
  await phone.click("#closeShare");

  // The original is unchanged.
  await ali.click('.partButton:has-text("Screws")');
  assert.equal(await ali.inputValue("#box-width"), "3");

  // Too much detail for a link: offer a file that opens the same way.
  const file = JSON.parse(
    await readFile(
      await (async () => {
        const [download] = await Promise.all([
          ali.waitForEvent("download"),
          ali.click("#downloadProject"),
        ]);
        return download.path();
      })(),
      "utf8",
    ),
  );
  await ali.click("#closePart");
  await ali.click("#cardCutout");
  await ali.click('#emptyCut [data-shape="rectangle"]');
  await ali.waitForSelector("#next:enabled");
  await saved(ali);
  const [withCutout] = await Promise.all([
    ali.waitForEvent("download"),
    ali.click("#downloadProject"),
  ]);
  const cutout = JSON.parse(
    await readFile(await withCutout.path(), "utf8"),
  ).parts.at(-1);
  const [item] = cutout.design.items;
  delete item.shape;
  // A jagged ring with plenty of random detail.
  cutout.design.items = [1, 2, 3].map((n) => ({
    ...item,
    x: 60 * n,
    points: Array.from({ length: 3000 }, (_, i) => {
      const t = (2 * Math.PI * i) / 3000,
        r = 20 + Math.random() * 0.9;
      return [r * Math.cos(t), r * Math.sin(t)];
    }),
  }));
  file.name = "Detailed";
  file.parts = [cutout];
  file.arrangements = [];
  await sam.setInputFiles("#projectFile", {
    name: "detailed.gridstow",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(file)),
  });
  await sam.click(".partButton");
  await sam.click("#sharePart");
  await sam.waitForSelector("#shareDesign");
  assert(await sam.isHidden("#shareLink"));
  assert(await sam.isHidden("#copyLink"));
  assert.match(await sam.textContent("#shareAbout"), /too much detail/);
  await shot(sam, "file");
  const [sent] = await Promise.all([
    sam.waitForEvent("download"),
    sam.click("#saveShared"),
  ]);
  assert.equal(sent.suggestedFilename(), cutout.name + ".gridstow");
  await sam.click("#closeShare");
  await ali.click("#projects");
  await ali.waitForSelector("#dashboard:not([inert]) .projectRow");
  await ali.setInputFiles("#projectFile", await sent.path());
  await ali.waitForSelector("#workspace");
  assert.equal(await ali.textContent("#projectTitle"), cutout.name);

  // Dialogs fit a phone, and no design ever reached the server.
  await ali.setViewportSize({ width: 360, height: 740 });
  await ali.goto(layoutLink);
  await ali.waitForSelector("#openShared");
  await shot(ali, "phone");
  await ali.keyboard.press("Escape");
  await ali.waitForSelector("#openShared", { state: "hidden" });
  assert(requests.length);
  for (const request of requests) assert.doesNotMatch(request, /share=/);
  assert.deepEqual(errors, []);
  console.log("Sharing by link passed");
} finally {
  await browser.close();
  await server.close();
}
