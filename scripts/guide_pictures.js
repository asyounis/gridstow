// Retake the screenshots in both picture guides after the app changes:
//   node scripts/guide_pictures.js
// The first cutout picture is the example photo that the others are made from.
import { mkdirSync, writeFileSync } from "node:fs";
import manifold from "manifold-3d";
import { chromium } from "playwright";
import { build, preview } from "vite";

const cutout = "guide/";
const help = "help/";
const scratch = "output/guide/";
mkdirSync(scratch, { recursive: true });

// A hex bolt lying on its side, for the STL step.
async function bolt() {
  const wasm = await manifold();
  wasm.setup();
  const { Manifold } = wasm;
  const mesh = Manifold.cylinder(9, 11, 11, 6)
    .add(Manifold.cylinder(58, 6, 6, 48))
    .rotate([0, 90, 0])
    .getMesh();
  const { numProp, triVerts, vertProperties } = mesh;
  const stl = Buffer.alloc(84 + (triVerts.length / 3) * 50);
  stl.writeUInt32LE(triVerts.length / 3, 80);
  triVerts.forEach((vertex, i) => {
    for (let axis = 0; axis < 3; axis++)
      stl.writeFloatLE(
        vertProperties[vertex * numProp + axis],
        84 + Math.floor(i / 3) * 50 + 12 + (i % 3) * 12 + axis * 4,
      );
  });
  writeFileSync(scratch + "Bolt.stl", stl);
}
await bolt();

const config = {
  build: { outDir: "../../output/guide/site" },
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
    viewport: { width: 1060, height: 722 },
    deviceScaleFactor: 1.6,
  });
  page.setDefaultTimeout(60000);
  const settled = async () => {
    await page.waitForSelector("#next:enabled");
    await page.waitForTimeout(600);
  };
  // Outline the controls a step talks about and save a 4:3 picture. In the
  // tutorial they also get the numbers of the step's list, in the same order.
  async function shoot(name, clip, ...targets) {
    await page.mouse.move(0, 0);
    await page.evaluate(
      ({ targets, clip, numbered }) => {
        document.activeElement.blur();
        const size = clip.width / 34;
        targets.forEach((target, i) => {
          const control = document.querySelector(target);
          control.style.cssText =
            "outline:3px solid var(--red);outline-offset:3px;border-radius:8px";
          if (!numbered) return;
          const { left, top, height } = control.getBoundingClientRect();
          // Beside the control, so that its label stays readable.
          const x = Math.max(left - size * 0.95, clip.x + 2);
          const y = top + Math.min(height / 2, size / 3) - size / 2;
          const mark = document.createElement("b");
          mark.className = "pictureMark";
          mark.textContent = i + 1;
          mark.style.cssText = `position:fixed;z-index:99;left:${x}px;top:${Math.max(y, clip.y + 2)}px;width:${size}px;font:600 ${size * 0.55}px/${size}px var(--mono);text-align:center;color:white;background:var(--red);border-radius:50%`;
          // A window covers everything outside it.
          (control.closest("dialog") ?? document.body).append(mark);
        });
      },
      { targets, clip, numbered: name.startsWith(help) },
    );
    await page.screenshot({
      path: "src/static/" + name + ".jpg",
      type: "jpeg",
      quality: 82,
      clip,
    });
    await page.evaluate((targets) => {
      for (const target of targets)
        document.querySelector(target).style.cssText = "";
      for (const mark of document.querySelectorAll(".pictureMark"))
        mark.remove();
    }, targets);
  }
  // The side panel and the tray, scrolled so that one control is near the top.
  async function editor(name, top, ...targets) {
    const { x, y, width } = await page.evaluate((top) => {
      const panel = document.querySelector(top).closest("aside");
      const box = panel.getBoundingClientRect();
      panel.scrollTop +=
        document.querySelector(top).getBoundingClientRect().top - box.top - 20;
      return { x: box.x, y: box.y, width: innerWidth - box.x };
    }, top);
    await shoot(name, { x, y, width, height: width * 0.75 }, ...targets);
  }
  // A whole window with some of the page around it.
  async function popup(name, id, ...targets) {
    const box = await page.locator(id).boundingBox();
    const height = box.height + 24;
    const width = (height * 4) / 3;
    const x = box.x + box.width / 2 - width / 2;
    await shoot(name, { x, y: box.y - 12, width, height }, ...targets);
  }
  const unfold = (id) =>
    page.evaluate((id) => (document.querySelector(id).open = true), id);
  const small = { width: 1060, height: 722 };
  const tall = { width: 1200, height: 880 };

  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#emptyProjects");
  await page.click("#newProject");
  await page.fill("#projectName", "Workshop");
  await page.click("#saveProject");
  await page.click("#cardCutout");

  await page.setViewportSize(tall);
  await page.setInputFiles("#photo", "src/static/guide/1-photo.jpg");
  await page.waitForSelector("#calibrate[open]");
  await page.waitForTimeout(500);
  await popup(cutout + "2-corners", "#calibrate");
  await page.click("#extract");
  await settled();

  await page.setInputFiles("#stlFile", scratch + "Bolt.stl");
  await page.waitForSelector("#orientStl[open]");
  await page.waitForTimeout(500);
  await popup(cutout + "3-stl", "#orientStl");
  await page.click("#addStl");
  await settled();

  await page.setViewportSize(small);
  await page.click('#addPocket [data-shape="circle"]');
  await page.fill("#cutWidth", "25");
  await settled();
  await editor(
    cutout + "4-shape",
    '#addPocket [data-shape="rectangle"]',
    '#addPocket [data-shape="rectangle"]',
    '#addPocket [data-shape="circle"]',
    '#addPocket [data-shape="hexagon"]',
    '#addPocket [data-shape="slot"]',
    ".pair > :has(#cutWidth)",
  );

  await page.click("#addPocket [data-hole-grid]");
  await settled();
  await editor(
    cutout + "5-grid",
    "#addPocket [data-hole-grid]",
    "#addPocket [data-hole-grid]",
    "#holeFields",
  );
  // The other pictures are clearer without the grid.
  await page.click("#deleteCut");
  await settled();

  await page.click("#pack");
  await settled();
  await page.locator('#layout g[data-index="1"]').click();
  await page.selectOption("#finger", "auto");
  await settled();
  await editor(
    cutout + "6-pocket",
    "#cutName",
    ".pair > :has(#cut-depth)",
    ".pair > :has(#cut-gap)",
    ".field:has(> #finger)",
  );
  await page.click("#pack");
  await settled();
  await editor(cutout + "7-arrange", "#cutObjects", "#pack");

  await unfold("#cutLabels");
  await page.click("#addCutLabel");
  await page.fill("#cutLabelText", "WORKSHOP");
  await page.fill("#cutLabelSize", "12");
  await page.click("#addLabelRow");
  await settled();
  await editor(
    cutout + "8-labels",
    "#cutLabels",
    "#addCutLabel",
    "#cutLabelText",
    "#cutLabelStyle",
  );
  // Click beside the tray to put the rotation handle away.
  await page.mouse.click(1010, 400);
  await editor(
    cutout + "9-tray",
    "#outputTitle",
    "#cutOutput",
    ".line:has(> #cutAuto)",
  );
  await page.click("#cutView");
  await page.waitForTimeout(800);
  await editor(cutout + "10-preview", "#next", "#next");

  // The tutorial. The tool tray above becomes one of the parts.
  async function rename(name) {
    await page.click("#editPartName");
    await page.fill(".nameInput", name);
    await page.keyboard.press("Enter");
  }
  async function box(name, width, depth, height) {
    await page.click("#closePart");
    await page.click("#cardBox");
    await page.fill("#box-width", String(width));
    await page.fill("#box-depth", String(depth));
    await page.fill("#box-height", String(height));
    await rename(name);
    await settled();
  }
  await page.click("#cutView");
  await editor(help + "cutout", "#openGuide", "#openGuide", "#addPocket");
  await rename("Tool tray");

  await page.click("#closePart");
  await page.click("#cardPlate");
  await rename("Drawer");
  await page.click('#mode button:text("Dimensions")');
  await page.fill("#size0", "220");
  await page.fill("#size1", "300");
  await settled();
  await page.setViewportSize({ width: 1240, height: 850 });
  await settled();
  await editor(
    help + "baseplate",
    "#plateControls h2",
    "#mode",
    "#sizes",
    "#alignment",
    "#styles",
  );
  await page.setViewportSize(small);
  await page.click("#next");
  await page.waitForSelector("#export:enabled");
  await page.waitForTimeout(800);
  await editor(
    help + "print",
    "#printer",
    "label:has(> #printerModel)",
    "#export",
  );
  await page.click('#steps button:text("Design")');
  await unfold("#plateMagnets");
  await page.check("#plateMagnets-on");
  await settled();
  await editor(help + "magnets", "#plateWalls", "#plateMagnets");

  await box("Bolts", 2, 1, 3);
  await box("Screws", 2, 3, 6);
  await page.fill("#box-columns", "2");
  await unfold("#boxFingers");
  await page.check("#scoop");
  await page.click("#boxFingers > summary");
  await page.check("#stackable");
  await page.check("#labelToggle");
  await page.click('#labelMode [data-mode="raised"]');
  await page.fill("#labelText", "Screws");
  await settled();
  await editor(
    help + "box",
    "#compartmentsTitle",
    "#boxCompartments",
    ".line:has(> #stackable)",
    ".line:has(> #labelToggle)",
    "#boxFingers > summary",
  );
  await editor(help + "view", "#design .title", "#views", "#measure", "#zoom");

  const wide = { x: 0, y: 78, width: 1060, height: 795 };
  await page.setViewportSize({ width: 1060, height: 873 });
  await page.click("#closePart");
  await shoot(help + "parts", wide, ".choices", "#addFromLibrary", "#parts");

  await page.click("#newArrangement");
  await page.click("#plateCards button");
  for (const name of ["Tool tray", "Screws", "Bolts"])
    await page.click(`.arrangePart:has-text("${name}")`);
  // Carry a second box of bolts onto the box of screws.
  await page.click('.arrangePart:has-text("Bolts")');
  for (const key of ["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft"]) {
    if ((await page.textContent("#layerName")) !== "1") break;
    await page.keyboard.press(key);
  }
  await page.waitForSelector('#layerName:text("2")');
  await page.waitForTimeout(800);
  await shoot(
    help + "layout",
    wide,
    "#newArrangement",
    "#arrangeParts",
    "#layers",
  );

  // Only the drawer, without the controls around it.
  await page.focus("#arrangeView");
  await page.keyboard.press("Escape");
  const bare = await page.addStyleTag({
    content:
      "#rail, #arrange > aside, #arrangeView > :not(canvas) { display:none !important } #workspace, #arrange { display:block !important } #arrangeView { height:795px }",
  });
  await page.waitForTimeout(800);
  await shoot(help + "drawer", wide);
  await bare.evaluate((style) => style.remove());

  await page.click("#closeArrangement");
  await page.click("#addFromLibrary");
  await page.fill("#librarySearch", "M3");
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".libraryCards li:not([hidden]) img")]
      .slice(0, 6)
      .every((img) => img.src.startsWith("data:")),
  );
  await popup(
    help + "library",
    "#partLibrary",
    "#librarySearch",
    "#libraryTree",
    ".libraryCards li:not([hidden])",
  );
  await page.click("#libraryDone");

  await page.click("#projects");
  await page.waitForSelector(".projectRow");
  // This only says that a local build has no Google Drive.
  await page.evaluate(
    () => (document.getElementById("driveBar").hidden = true),
  );
  await page.setViewportSize({ width: 860, height: 645 });
  await shoot(
    help + "projects",
    { x: 0, y: 0, width: 860, height: 645 },
    "#newProject",
    "#importProject",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
