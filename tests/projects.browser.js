import assert from "node:assert/strict";
import { unfold, unfoldRail } from "./unfold.js";
import { readFile } from "node:fs/promises";
import { chromium } from "playwright";
import { build, preview } from "vite";
import { BoxGeometry } from "three";
import { readFileSync } from "node:fs";
import { unzipSync } from "fflate";

// Isolate the test OAuth client from the production bundle.
const config = {
  build: { outDir: "../../output/browser/projects" },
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
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 375, height: 780 } });
  page.setDefaultTimeout(6000);
  const url = server.resolvedUrls.local[0];
  const errors = [];
  page.on("dialog", (d) => {
    errors.push("Browser popup: " + d.message());
    d.dismiss();
  });
  page.on("pageerror", (e) => errors.push(e.message));
  let folder,
    file,
    project,
    connections = 0;
  await page.route("**/*", (r) => {
    const req = r.request(),
      u = new URL(req.url());
    if (req.url().startsWith(url) || u.protocol === "blob:")
      return r.continue();
    if (u.hostname === "accounts.google.com") {
      connections++;
      return r.fulfill({
        contentType: "text/javascript",
        body: `
     window.google={accounts:{oauth2:{
       hasGrantedAllScopes:()=>true,
       initTokenClient:options=>({requestAccessToken:()=>options.callback({access_token:"mock",expires_in:3600})})
     }}};
   `,
      });
    }
    assert.equal(u.hostname, "www.googleapis.com");
    assert.equal(req.headers().authorization, "Bearer mock");
    if (u.searchParams.get("alt") === "media")
      return r.fulfill({ json: project });
    if (req.method() === "GET") {
      const result = u.searchParams.get("q").includes("'root'") ? folder : file;
      return r.fulfill({ json: { files: result ? [result] : [] } });
    }
    if (req.method() === "PATCH" && !u.pathname.startsWith("/upload/")) {
      assert.equal(req.postDataJSON().trashed, true);
      file = null;
      return r.fulfill({ json: {} });
    }
    if (u.pathname.startsWith("/upload/")) {
      const parts = req.postData().split("\r\n");
      const metadata = JSON.parse(parts[3]);
      if (!file) assert.deepEqual(metadata.parents, ["folder"]);
      assert.equal(req.method(), file ? "PATCH" : "POST");
      project = JSON.parse(parts[7]);
      file = {
        id: "file",
        name: metadata.name,
        modifiedTime: new Date().toISOString(),
        version: String(Number(file?.version ?? 0) + 1),
      };
      return r.fulfill({ json: file });
    }
    assert.equal(req.postDataJSON().name, "Gridstow");
    folder = { id: "folder" };
    return r.fulfill({ json: folder });
  });
  // On a slow connection, a click waits for the app instead of being lost.
  const script = "**/assets/studio-*.js";
  await page.route(script, async (r) => {
    await new Promise((resolve) => setTimeout(resolve, 1500));
    await r.continue();
  });
  // A finished page load doesn't mean that the app has started.
  await page.goto(url);
  assert(await page.locator("#dashboard").evaluate((el) => el.inert));
  assert.equal(await page.textContent("#projectStatus"), "Loading…");
  await page.click("#newProject");
  assert(await page.isVisible("#projectName"));
  await page.click("#cancelCreate");
  assert.equal(await page.textContent("#projectStatus"), "");
  await page.unroute(script);
  // If the app can't load, the page says so and offers a way out.
  const broken = await browser.newPage();
  await broken.route(script, (r) => r.abort());
  await broken.goto(url);
  await broken.waitForSelector("#startupError a:visible");
  assert(await broken.locator("#newProject").isDisabled());
  assert(await broken.locator("#importProject").isDisabled());
  assert(!(await broken.locator("#dashboard").evaluate((el) => el.inert)));
  await broken.close();
  // Most of this runs at phone size, where the sidebar folds.
  const click = async (selector) => {
    if (await page.isVisible("#railBar")) await unfoldRail(page, selector);
    await page.click(selector);
  };
  const saved = () => page.waitForSelector('#saveState:text("Saved")');
  async function create(name, location) {
    // The first project list may still be loading.
    await page.waitForSelector("#dashboard:not([inert])");
    await click("#newProject");
    await page.fill("#projectName", name);
    await page.selectOption("#destination", location);
    await click("#saveProject");
    await page.waitForSelector("#workspace");
  }
  async function rename(selector, name, key = "Enter") {
    await click(selector);
    await page.fill(".nameInput", name);
    await page.keyboard.press(key);
    assert.equal(await page.locator(".nameInput").count(), 0);
  }
  await create("Desk", "local");
  await rename("#projectTitle", "Drawer");
  assert.equal(await page.textContent("#projectTitle"), "Drawer");
  await click("#cardPlate");
  await page.fill("#size0", "9");
  assert.equal(await page.textContent("#partName"), "Baseplate 1");
  await rename("#editPartName", "Top drawer");
  assert.match(await page.textContent(".partButton"), /Top drawer/);
  assert.equal(await page.textContent("#partName"), "Top drawer");
  await click("#next");
  await unfold(page, "#bedSettings");
  await page.fill("#bedX", "222");
  await click("#closePart");
  await click("#cardPlate");
  assert.equal(await page.inputValue("#size0"), "5");
  await page.fill("#size0", "7");
  await click("#closePart");
  await page.waitForSelector(".choices");
  assert.equal(await page.locator(".choices button").count(), 4);
  assert(await page.isHidden("main"));
  await rename(".partRow:last-child .rowRename", "Lower drawer");
  assert(await page.isHidden("main"));
  assert.match(
    await page.textContent(".partRow:last-child .partButton"),
    /Lower drawer/,
  );
  await page.waitForFunction(
    () =>
      document.querySelectorAll('.partButton img[src^="data:image/png"]')
        .length === 2,
  );
  const images = await page
    .locator(".partButton img")
    .evaluateAll((imgs) => imgs.map((img) => img.src));
  assert.notEqual(images[0], images[1]);
  await click(".partRow:first-child .partButton");
  assert.equal(await page.inputValue("#size0"), "9");
  await unfoldRail(page, "#partTools");
  assert(await page.isVisible(".partRow:first-child #partTools"));
  assert.equal(await page.textContent("#partName"), "Top drawer");
  await rename("#editPartName", "Discarded", "Escape");
  await rename("#editPartName", "  ");
  assert.equal(await page.textContent("#partName"), "Top drawer");
  // Clicking another part saves the name and still opens that part.
  await click("#editPartName");
  await page.fill(".nameInput", "Middle drawer");
  await click(".partRow:last-child .partButton");
  assert.equal(await page.textContent("#partName"), "Lower drawer");
  await click(".partRow:first-child .partButton");
  assert.equal(await page.textContent("#partName"), "Middle drawer");
  await rename("#renamePart", "Tool drawer");
  assert.equal(await page.textContent("#partName"), "Tool drawer");
  await click("#next");
  assert.equal(await page.inputValue("#bedX"), "222");
  await saved();
  assert.equal(connections, 0);
  const [backup] = await Promise.all([
    page.waitForEvent("download"),
    click("#downloadProject"),
  ]);
  assert.equal(backup.suggestedFilename(), "Drawer.gridstow");
  await click("#projects");
  // Clicking another action while renaming saves the name first.
  await click('.projectRow button:text("Rename")');
  await page.fill(".nameInput", "Garage");
  await page.keyboard.press("Enter");
  assert.match(await page.textContent(".openProject"), /^Garage/);
  await click('.projectRow button:text("Rename")');
  await page.fill(".nameInput", "Drawer");
  await click('.projectRow button:text("Duplicate")');
  await page.waitForSelector('.openProject:text("Drawer copy")');
  await page
    .locator(".projectRow", { hasText: "Drawer copy" })
    .getByText("Delete")
    .click();
  assert.equal(
    await page.textContent("#confirmTitle"),
    'Delete "Drawer copy"?',
  );
  await click("#confirmAction");
  await page.waitForFunction(
    () => document.querySelectorAll(".projectRow").length === 1,
  );
  // The list saves the same file as the sidebar, under a name still being typed.
  await click('.projectRow button:text("Rename")');
  await page.fill(".nameInput", "Bench");
  const [listed] = await Promise.all([
    page.waitForEvent("download"),
    click('.projectRow button:text("Save to file")'),
  ]);
  assert.equal(listed.suggestedFilename(), "Bench.gridstow");
  const contents = async (d) => JSON.parse(await readFile(await d.path()));
  assert.deepEqual(await contents(listed), {
    ...(await contents(backup)),
    name: "Bench",
  });
  await rename('.projectRow button:text("Rename")', "Drawer");
  await page.setInputFiles("#projectFile", {
    name: "notes.txt",
    mimeType: "text/plain",
    buffer: Buffer.from("hello"),
  });
  await page.waitForSelector(
    '#projectStatus:text("That isn\'t a Grid Stow save file")',
  );
  assert.equal(await page.locator(".projectRow").count(), 1);
  await click(".openProject");
  await page.waitForSelector("#workspace");
  assert.equal(await page.textContent("#projectTitle"), "Drawer");
  await click("#projects");
  await click("#connectDrive");
  await page.waitForSelector("#disconnectDrive");
  assert(!file);
  const move = async (label) => {
    await page.locator(".projectRow").getByText(label, { exact: true }).click();
    await click("#confirmAction");
  };
  await move("Move to Drive");
  await page.waitForSelector('.badge:text("Google Drive")');
  assert.equal(await page.locator(".projectRow").count(), 1);
  assert.equal(file.name, "Drawer.gridstow");
  await rename('.projectRow button:text("Rename")', "Cabinet");
  await click(".openProject");
  await page.waitForSelector("#workspace");
  assert.equal(await page.textContent("#projectTitle"), "Cabinet");
  assert.equal(file.name, "Cabinet.gridstow");
  assert.equal(project.name, "Cabinet");
  await click("#projects");
  // A Drive conflict restores the old name and explains why.
  const { version } = file;
  await page.waitForSelector("#home:not([hidden]) #dashboard:not([inert])");
  await page.waitForSelector(".openProject");
  file.version = "50";
  await rename('.projectRow button:text("Rename")', "Lost");
  await page.waitForSelector('#projectStatus:text("Drive file changed")');
  assert.match(await page.textContent(".openProject"), /^Cabinet/);
  assert.equal(file.name, "Cabinet.gridstow");
  file.version = version;
  assert.equal(project.parts[0].name, "Tool drawer");
  assert.equal(project.parts[0].type, "Baseplate");
  assert.deepEqual(
    project.parts.map((p) => p.design.dimensions[0]),
    [378, 294],
  );
  await click(".openProject");
  await click(".partRow:last-child .partButton");
  await page.fill("#size0", "8");
  await saved();
  assert.equal(project.parts[1].design.dimensions[0], 336);
  await click("#projects");
  await move("Move to local");
  await page.waitForSelector('.badge:text("Local")');
  assert(!file);
  await create("Drive only", "drive");
  await click("#cardBox");
  await saved();
  assert.equal(project.parts[0].type, "Box");
  file.version = "99";
  await page.fill("#box-width", "4");
  await page.waitForSelector("#saveError");
  assert.equal(file.version, "99");
  await click("#recover");
  await page.waitForSelector('#saveState:text("Saved · Local")');
  await click("#projects");
  await click("#disconnectDrive");
  await page.waitForSelector("#connectDrive");
  assert.equal(await page.locator(".projectRow").count(), 2);
  await page.setInputFiles("#projectFile", await backup.path());
  await page.waitForSelector("#workspace");
  assert.equal(await page.locator(".partButton").count(), 2);
  await click(".partRow:first-child .partButton");
  await click("#copyPart");
  assert.equal(await page.locator(".partButton").count(), 3);
  // Only the action button deletes, even after an earlier yes.
  for (const cancel of [
    () => page.keyboard.press("Escape"),
    () => page.keyboard.press("Enter"),
    () => click("#confirm .cancel"),
  ]) {
    await click("#deletePart");
    await cancel();
    await page.waitForSelector("#confirm", { state: "hidden" });
    assert.equal(await page.locator(".partButton").count(), 3);
  }
  await click("#deletePart");
  await click("#confirmAction");
  await page.waitForFunction(
    () => document.querySelectorAll(".partButton").length === 2,
  );
  await click("#projects");
  await page.waitForSelector("#home:not([inert])");
  await page.setInputFiles("#projectFile", {
    name: "legacy.gridstow",
    mimeType: "application/json",
    buffer: Buffer.from(JSON.stringify(project.parts[0])),
  });
  await page.waitForSelector("#workspace");
  assert.equal(await page.locator(".partButton").count(), 1);
  // Cutaways added by hand need no photo and keep their size after a reload.
  await click("#projects");
  await page.waitForSelector("#home:not([inert])");
  await create("By hand", "local");
  await click("#cardCutout");
  // Every button icon has a drawing, and it does not change the button's name.
  assert.deepEqual(
    await page
      .locator("i[data-icon]")
      .evaluateAll((icons) =>
        icons
          .filter((i) => !/^M/.test(i.querySelector("path")?.getAttribute("d")))
          .map((i) => i.dataset.icon),
      ),
    [],
  );
  assert.equal(await page.locator("#addPocket button svg").count(), 7);
  await page
    .locator("#addPocket")
    .getByRole("button", { name: "Add hexagon", exact: true })
    .waitFor();
  await click('#emptyCut [data-shape="rectangle"]');
  await page.fill("#cutWidth", "55");
  await page.fill("#cutLength", "18");
  await click('#cutObjects [data-shape="circle"]');
  assert(await page.isHidden("#cutLength"));
  // The new pocket finds room, even if typing outruns the first layout.
  await page.fill("#cutWidth", "24");
  await page.waitForSelector("#next:enabled");
  await page.fill("#cutWidth", "60");
  await page.waitForSelector("#next:disabled");
  await page.waitForSelector("#next:enabled");
  await page.fill("#cutWidth", "24");
  await page.waitForSelector("#next:disabled");
  await page.waitForSelector("#next:enabled");
  await saved();
  await page.reload();
  await page
    .locator(".projectRow", { hasText: "By hand" })
    .locator(".openProject")
    .click();
  await click(".partButton");
  await page.waitForSelector("#next:enabled");
  assert.equal(await page.inputValue("#cutWidth"), "55");
  assert.equal(await page.inputValue("#cutLength"), "18");
  await page.selectOption("#objects", "1");
  assert.equal(await page.inputValue("#cutWidth"), "24");
  // Adding and sizing pockets leaves the layout alone until Auto arrange.
  const pockets = () =>
    page
      .locator("#layout g[data-index]")
      .evaluateAll((all) => all.map((g) => g.getAttribute("transform")));
  await unfold(page, "#cutPlace");
  await click('#cutAlign [data-align="right"]');
  await page.waitForSelector("#next:enabled");
  const arranged = await pockets();
  const settled = async (count) => {
    await page.waitForFunction(
      (n) => document.querySelectorAll("#layout g[data-index]").length === n,
      count,
    );
    await page.waitForSelector("#next:enabled");
    assert.deepEqual((await pockets()).slice(0, 2), arranged);
  };
  await click('#cutObjects [data-shape="rectangle"]');
  await settled(3);
  for (const width of ["90", "15"]) {
    await page.fill("#cutWidth", width);
    await page.waitForSelector("#next:disabled");
    await settled(3);
  }
  await click("#copyCut");
  await settled(4);
  await click("#pack");
  await page.waitForSelector("#next:disabled");
  await page.waitForSelector("#next:enabled");
  assert.notDeepEqual((await pockets()).slice(0, 2), arranged);
  for (let count = 4; count > 2; count--) {
    await page.selectOption("#objects", String(count - 1));
    await click("#deleteCut");
    await page.waitForSelector("#next:enabled");
  }
  // A hole grid is one object with its own shape, count and wall.
  await click("#cutObjects [data-hole-grid]");
  await page.fill("#cutWidth", "7");
  await page.fill("#hole-columns", "6");
  await page.fill("#hole-rows", "2");
  await page.selectOption("#holeShape", "hexagon");
  await page.waitForFunction(
    () =>
      document.querySelectorAll('#layout g[data-index="2"] polygon').length ===
      13,
  );
  await page.waitForSelector("#next:enabled");
  assert(await page.isHidden("#finger"));
  assert.equal(await page.inputValue("#cutWidth"), "7");
  assert.equal((await pockets()).length, 3);
  await click("#deleteCut");
  await page.waitForSelector("#next:enabled");
  // An STL part is turned onto a clicked face, then keeps its contour on reload.
  const stl = (name, buffer) =>
    page.setInputFiles("#stlFile", { name, mimeType: "model/stl", buffer });
  await stl("broken.stl", Buffer.from("not a model"));
  await page.waitForSelector('#cutError:text("Choose an STL file")');
  const triangles = new BoxGeometry(40, 20, 10).toNonIndexed().attributes
    .position.array;
  const model = Buffer.alloc(84 + (50 * triangles.length) / 9);
  model.writeUInt32LE(triangles.length / 9, 80);
  triangles.forEach((v, i) =>
    model.writeFloatLE(v, 96 + 50 * Math.floor(i / 9) + 4 * (i % 9)),
  );
  await stl("Bracket.stl", model);
  await page.waitForSelector('#stlSize:text("40 × 20 × 10 mm")');
  assert.equal(await page.inputValue("#stlDepth"), "5");
  // Eighteen 5° key presses match the 90° button. Shift spins instead.
  await page.focus("#stlView");
  for (let i = 0; i < 18; i++) await page.keyboard.press("ArrowDown");
  await page.waitForSelector('#stlSize:text("40 × 10 × 20 mm")');
  for (let i = 0; i < 18; i++) await page.keyboard.press("ArrowUp");
  await page.waitForSelector('#stlSize:text("40 × 20 × 10 mm")');
  await click('#stlTurns [data-axis="x"][data-degrees="90"]');
  await page.waitForSelector('#stlSize:text("40 × 10 × 20 mm")');
  // The middle of the view shows the top or a long side of the part.
  await page.locator("#stlView").click();
  await page.waitForSelector('#stlSize:text("40 × 20 × 10 mm")');
  await page.fill("#stlDepth", "7");
  await click("#addStl");
  await page.waitForSelector("#orientStl", { state: "hidden" });
  await page.waitForSelector("#next:enabled");
  assert.equal(await page.inputValue("#cutName"), "Bracket");
  assert.equal(await page.inputValue("#cut-depth"), "7");
  assert(await page.isVisible("#reorientCut"));
  await saved();
  await page.reload();
  await page
    .locator(".projectRow", { hasText: "By hand" })
    .locator(".openProject")
    .click();
  await click(".partButton");
  await page.waitForSelector("#next:enabled");
  await page.selectOption("#objects", "2");
  assert.equal(await page.inputValue("#cut-depth"), "7");
  assert(await page.isHidden("#reorientCut"));
  // Download several parts at once, choosing them in the popup.
  for (const card of ["#cardBox", "#cardPlate", "#cardCutout"]) {
    await click("#closePart");
    await click(card);
  }
  await click("#downloadModels");
  assert.equal(await page.locator("#modelList input:checked").count(), 3);
  assert(await page.isDisabled("#modelList label:last-child input"));
  assert.equal(await page.textContent("#saveModels"), "Download 3 models");
  const download = async () => {
    const [file] = await Promise.all([
      page.waitForEvent("download", { timeout: 30000 }),
      click("#saveModels"),
    ]);
    await page.waitForSelector("#modelPicker", { state: "hidden" });
    return file;
  };
  const zip = await download();
  assert.equal(zip.suggestedFilename(), "By hand models.zip");
  assert.deepEqual(Object.keys(unzipSync(readFileSync(await zip.path()))), [
    "Cutout 1.3mf",
    "Box 1.3mf",
    "Baseplate 1.3mf",
  ]);
  await click("#downloadModels");
  await click("#allModels");
  assert(await page.isDisabled("#saveModels"));
  await page.check("#modelList label:nth-child(2) input");
  await page.check('[name="modelFormat"][value="stl"]');
  const single = await download();
  assert.equal(single.suggestedFilename(), "Box 1.stl");
  // A part that cannot fit its bed is named, and the others still arrive.
  await click(".partRow:nth-child(2) .partButton");
  await page.waitForSelector("#next:enabled");
  await click("#next");
  await unfold(page, "#bedSettings");
  await page.fill("#bedX", "20");
  await click("#downloadModels");
  await page.check("#modelList label:nth-child(2) input");
  const [rest] = await Promise.all([
    page.waitForEvent("download", { timeout: 30000 }),
    click("#saveModels"),
  ]);
  assert.equal(rest.suggestedFilename(), "By hand models.zip");
  await page.waitForSelector("#modelList .error");
  assert.match(await page.textContent("#modelList .error"), /larger bed/);
  assert.equal(await page.locator("#modelList input:checked").count(), 1);
  await click("#cancelModels");
  // A second tab can't overwrite newer edits, and its work can be kept as a copy.
  await page.goto(url);
  await create("Shared", "local");
  await click("#cardPlate");
  await saved();
  const [other] = await Promise.all([
    page.waitForEvent("popup"),
    page.evaluate((url) => void window.open(url), url),
  ]);
  await other.click('.openProject:has-text("Shared")');
  await other.click(".partButton");
  await page.fill("#size0", "8");
  await saved();
  await other.fill("#size0", "3");
  await other.waitForSelector("#saveError:not([hidden])");
  assert.match(
    await other.textContent("#saveError p"),
    /changed in another tab/,
  );
  await other.click("#recover");
  // "Unsaved" also contains "saved", so wait for the error to clear instead.
  await other.waitForSelector("#saveError", { state: "hidden" });
  await other.close();
  await page.goto(url);
  const widths = await page.evaluate(
    () =>
      new Promise((resolve, reject) => {
        const open = indexedDB.open("gridstow", 1);
        open.onerror = () => reject(open.error);
        open.onsuccess = () => {
          const store = open.result.transaction("projects");
          const all = store.objectStore("projects").getAll();
          all.onsuccess = () => {
            open.result.close();
            resolve(
              all.result
                .filter(({ project }) => project.name === "Shared")
                .map(({ project }) => project.parts[0].design.dimensions[0])
                .sort((a, b) => a - b),
            );
          };
        };
      }),
  );
  assert.deepEqual(widths, [3 * 42, 8 * 42]);
  // The privacy page opens beside the app, so a Drive connection survives.
  await page.goto(url);
  const [privacy] = await Promise.all([
    page.waitForEvent("popup"),
    page.click("text=Privacy"),
  ]);
  await privacy.waitForLoadState();
  assert.equal(await privacy.textContent("h1"), "Privacy");
  assert.equal(
    await privacy.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
    true,
  );
  await privacy.click("header a");
  await privacy.waitForSelector("#newProject");
  await privacy.close();
  assert.deepEqual(errors, []);
  console.log(
    "Multi-part editing, migration, moves and simulated Drive recovery passed.",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
