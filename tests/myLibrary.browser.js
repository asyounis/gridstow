import assert from "node:assert/strict";
import { unfold } from "./unfold.js";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { build, preview } from "vite";

// Isolate the test OAuth client from the production bundle.
const config = {
  build: { outDir: "../../output/browser/myLibrary" },
  logLevel: "error",
};
await build({
  ...config,
  define: {
    "import.meta.env.VITE_GOOGLE_CLIENT_ID": JSON.stringify("test-client"),
  },
});
const server = await preview({
  ...config,
  preview: { host: "127.0.0.1", port: 0 },
});
const url = server.resolvedUrls.local[0];
const browser = await chromium.launch();
const errors = [];
// One Drive file, shared by every simulated device.
let file, content;

async function device() {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 860 },
  });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.route("**/*", (r) => {
    const req = r.request(),
      u = new URL(req.url());
    if (req.url().startsWith(url) || u.protocol === "blob:")
      return r.continue();
    if (u.hostname === "accounts.google.com")
      return r.fulfill({
        contentType: "text/javascript",
        body: `window.google={accounts:{oauth2:{
          hasGrantedAllScopes:()=>true,
          initTokenClient:options=>({requestAccessToken:()=>options.callback({access_token:"mock",expires_in:3600})})
        }}};`,
      });
    assert.equal(u.hostname, "www.googleapis.com");
    if (u.searchParams.get("alt") === "media")
      return r.fulfill({ json: content });
    if (req.method() === "GET") {
      const root = u.searchParams.get("q").includes("'root'");
      const found = root ? { id: "folder" } : file;
      return r.fulfill({ json: { files: found ? [found] : [] } });
    }
    const [metadata, data] = req
      .postData()
      .split("\r\n")
      .filter((line) => line.startsWith("{"))
      .map((line) => JSON.parse(line));
    file = {
      id: "library",
      name: metadata.name,
      version: String(+(file?.version ?? 0) + 1),
      modifiedTime: new Date().toISOString(),
    };
    content = data;
    return r.fulfill({ json: { id: file.id, version: file.version } });
  });
  await page.goto(url);
  const cards = page.locator("#libraryResults li:has(.add):visible");
  return {
    page,
    cards,
    async project(name) {
      await page.click("#newProject");
      await page.fill("#projectName", name);
      await page.click("#saveProject");
      await page.waitForSelector("#workspace");
    },
    async saved(text = "Saved to your library.") {
      await page.waitForFunction(
        (text) => document.getElementById("partNote").textContent === text,
        text,
      );
    },
    async library() {
      if (await page.locator("#closePart").isVisible())
        await page.click("#closePart");
      await page.click("#addFromLibrary");
      await page.click('#libraryTree button:has-text("My library")');
    },
    status: (text) =>
      page.waitForFunction(
        (text) =>
          document.getElementById("myLibraryStatus").textContent.includes(text),
        text,
      ),
    count: (n) =>
      page.waitForFunction(
        (n) =>
          [...document.querySelectorAll("#libraryResults li")].filter((li) =>
            li.checkVisibility(),
          ).length === n,
        n,
      ),
  };
}

try {
  const one = await device();
  const { page, cards } = one;
  await one.project("First");
  await one.library();
  assert.match(await page.textContent("#libraryCount"), /No parts yet/);
  assert(await page.locator("#exportLibrary").isDisabled());
  await page.click("#closePartLibrary");

  // Save a box, then change it and save it again under the same name.
  await page.click("#cardBox");
  await page.waitForSelector("#next:enabled");
  await page.fill("#box-width", "4");
  await page.click("#savePart");
  await one.saved();
  await page.click("#savePart");
  await one.saved("Already in your library.");
  await page.fill("#box-width", "5");
  await page.click("#savePart");
  await page.click("#confirm .cancel");
  await one.library();
  assert.match(await cards.textContent(), /Box 1.*4 × 2 cells · 6 U/);
  await page.click("#closePartLibrary");
  await page.click(".partButton");
  await page.click("#savePart");
  await page.click("#confirmAction");
  await one.saved();

  // It can be used in another project, and survives a reload.
  await page.waitForSelector('#saveState:text("Saved")');
  await page.reload();
  await one.project("Second");
  await one.library();
  await one.count(1);
  assert.match(await cards.textContent(), /5 × 2 cells/);
  await page.waitForFunction(() =>
    document
      .querySelector("#libraryResults li:has(.add) img")
      .src.startsWith("data:"),
  );
  if (process.env.SHOTS)
    await page.screenshot({ path: process.env.SHOTS + "/library.png" });
  await cards.locator(".add").click();
  await page.click("#libraryDone");
  await page.waitForSelector("#next:enabled");
  assert.equal(await page.textContent("#partName"), "Box 1");
  assert.equal(await page.inputValue("#box-width"), "5");
  if (process.env.SHOTS)
    await page.screenshot({ path: process.env.SHOTS + "/part.png" });

  // Rename from the card. Escape keeps the name and the popup.
  await one.library();
  await cards.locator('button:text("Rename")').click();
  await page.keyboard.type("Nope");
  await page.keyboard.press("Escape");
  assert(await page.locator("#partLibrary").isVisible());
  assert.match(await cards.textContent(), /Box 1/);
  await cards.locator('button:text("Rename")').click();
  await page.keyboard.type("Zebra bin");
  await page.keyboard.press("Enter");
  await page.waitForSelector('#libraryResults .add:has-text("Zebra bin")');
  await page.fill("#librarySearch", "zebra");
  await one.count(1);
  await page.click('#libraryTree button:has-text("My library")');

  // Export, delete and import again.
  const download = page.waitForEvent("download");
  await page.click("#exportLibrary");
  const exported = await download;
  assert.equal(exported.suggestedFilename(), "My library.gridstowlib");
  const text = await readFile(await exported.path(), "utf8");
  await cards.locator('button:text("Delete")').click();
  await page.click("#confirmAction");
  await one.count(0);
  const upload = (contents) =>
    page.setInputFiles("#libraryFile", {
      name: "a.gridstowlib",
      mimeType: "application/json",
      buffer: Buffer.from(contents),
    });
  await upload("{}");
  await one.status("isn't a Grid Stow library");
  await upload(text);
  await one.status("Added 1 part.");
  await one.count(1);
  await upload(text);
  await one.status("Added 0 parts. 1 was already in your library.");

  // Nothing reaches Drive until it is asked for.
  assert.equal(file, undefined);
  await page.click("#syncLibrary");
  await one.status("Saved in this browser and Google Drive.");
  assert.equal(file.name, "My library.gridstowlib");
  assert(await page.locator("#syncLibrary").isHidden());

  // A second device gets the part, adds its own and deletes the first.
  const two = await device();
  await two.project("Elsewhere");
  await two.page.click("#cardPlate");
  await two.page.click("#savePart");
  await two.saved();
  await two.library();
  await two.page.click("#syncLibrary");
  await two.count(2);
  await two.cards
    .filter({ hasText: "Zebra bin" })
    .locator('button:text("Delete")')
    .click();
  await two.page.click("#confirmAction");
  await two.count(1);
  await two.status("and Google Drive.");

  // The first one catches up when its library opens.
  await page.click("#closePartLibrary");
  await one.library();
  await page.waitForSelector('#libraryResults .add:has-text("Baseplate 1")');
  await one.count(1);
  // Saving a part while connected sends it too.
  await page.click("#closePartLibrary");
  await page.click(".partButton");
  await page.click("#savePart");
  await one.saved();
  assert.equal(content.entries.filter((entry) => entry.part).length, 2);

  // The library file is not a project.
  await page.click("#projects");
  await page.waitForSelector(".projectRow");
  assert.equal(await page.locator(".projectRow").count(), 2);

  // Parts saved on one grid size fit into a project with another.
  const add = async (name) => {
    await one.library();
    await page.click(`#libraryResults .add:visible:has-text("${name}")`);
    await page.click("#libraryDone");
    await page.waitForSelector("#next:enabled");
    assert.equal(await page.textContent("#partName"), name);
  };
  await one.project("Wide grid");
  await unfold(page, "#projectSettings");
  await page.fill("#gridSize", "50");
  await page.click("#applyGrid");
  await add("Baseplate 1");
  await page.click("#closePart");
  await page.click("#addFromLibrary");
  await page.fill("#librarySearch", "CR2032");
  await page.locator("#libraryResults .add:visible").first().click();
  await page.click("#libraryDone");
  await page.waitForSelector("#next:enabled");
  const coins = await page.textContent("#partName");
  await page.click("#savePart");
  await one.saved();
  await page.click("#projects");
  await one.project("Standard grid");
  await add(coins);
  assert.equal(await page.textContent("#cutError"), "");
  await page.waitForSelector('#saveState:text("Saved")');
  // Projects refuse to open if their parts have mixed grid sizes.
  for (const [name, parts] of [
    ["Standard grid", 1],
    ["Wide grid", 2],
  ]) {
    await page.goto(url);
    await page.click(`.openProject:has-text("${name}")`);
    await page.waitForSelector("#workspace");
    assert.equal(await page.locator(".partButton").count(), parts);
  }
  assert.deepEqual(errors, []);
  console.log("My library passed");
} finally {
  await browser.close();
  server.httpServer.close();
}
