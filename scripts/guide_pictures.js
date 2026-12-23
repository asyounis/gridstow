// Retake the screenshots in the cutout picture guide after the app changes:
//   node scripts/guide_pictures.js
// The first picture is the example photo that the others are made from.
import { mkdirSync, writeFileSync } from "node:fs";
import manifold from "manifold-3d";
import { chromium } from "playwright";
import { build, preview } from "vite";

const folder = "src/static/guide/";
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
  // Outline the controls a step talks about and save a 4:3 picture.
  async function shoot(name, clip, ...targets) {
    await page.mouse.move(0, 0);
    await page.evaluate((targets) => {
      document.activeElement.blur();
      for (const target of targets)
        document.querySelector(target).style.cssText =
          "outline:3px solid var(--red);outline-offset:3px;border-radius:8px";
    }, targets);
    await page.screenshot({
      path: folder + name + ".jpg",
      type: "jpeg",
      quality: 82,
      clip,
    });
    await page.evaluate((targets) => {
      for (const target of targets)
        document.querySelector(target).style.cssText = "";
    }, targets);
  }
  // The side panel and the tray, scrolled so that one control is near the top.
  async function editor(name, top, ...targets) {
    const { x, y, width } = await page.evaluate((top) => {
      const panel = document.getElementById("design");
      const box = panel.getBoundingClientRect();
      panel.scrollTop +=
        document.querySelector(top).getBoundingClientRect().top - box.top - 20;
      return { x: box.x, y: box.y, width: innerWidth - box.x };
    }, top);
    await shoot(name, { x, y, width, height: width * 0.75 }, ...targets);
  }
  // A whole window with some of the page around it.
  async function popup(name, id) {
    const box = await page.locator(id).boundingBox();
    const height = box.height + 24;
    const width = (height * 4) / 3;
    await shoot(name, {
      x: box.x + box.width / 2 - width / 2,
      y: box.y - 12,
      width,
      height,
    });
  }
  const small = { width: 1060, height: 722 };
  const tall = { width: 1200, height: 880 };

  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#emptyProjects");
  await page.click("#newProject");
  await page.fill("#projectName", "Workshop");
  await page.click("#saveProject");
  await page.click("#cardCutout");

  await page.setViewportSize(tall);
  await page.setInputFiles("#photo", folder + "1-photo.jpg");
  await page.waitForSelector("#calibrate[open]");
  await page.waitForTimeout(500);
  await popup("2-corners", "#calibrate");
  await page.click("#extract");
  await settled();

  await page.setInputFiles("#stlFile", scratch + "Bolt.stl");
  await page.waitForSelector("#orientStl[open]");
  await page.waitForTimeout(500);
  await popup("3-stl", "#orientStl");
  await page.click("#addStl");
  await settled();

  await page.setViewportSize(small);
  await page.click('#addPocket [data-shape="circle"]');
  await page.fill("#cutWidth", "25");
  await settled();
  await editor(
    "4-shape",
    '#addPocket [data-shape="rectangle"]',
    '#addPocket [data-shape="rectangle"]',
    '#addPocket [data-shape="circle"]',
    '#addPocket [data-shape="hexagon"]',
    '#addPocket [data-shape="slot"]',
    "label:has(> #cutWidth)",
  );

  await page.click("#addPocket [data-hole-grid]");
  await settled();
  await editor(
    "5-grid",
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
    "6-pocket",
    "#cutName",
    "label:has(> #cut-depth)",
    "label:has(> #cut-gap)",
    "label:has(> #finger)",
  );
  await page.click("#pack");
  await settled();
  await editor("7-arrange", "#cutObjects", "#pack");

  await page.click("#addCutLabel");
  await page.fill("#cutLabelText", "WORKSHOP");
  await page.fill("#cutLabelSize", "12");
  await page.click("#addLabelRow");
  await settled();
  await editor(
    "8-labels",
    "#cutLabels",
    "#addCutLabel",
    "#cutLabelText",
    "#cutLabelStyle",
  );
  // Click beside the tray to put the rotation handle away.
  await page.mouse.click(1010, 400);
  await editor(
    "9-tray",
    "h2:has(+ #cutOutput)",
    "#cutOutput",
    "#cutHeight",
    "label:has(> #cutAuto)",
  );
  await page.click("#cutView");
  await page.waitForTimeout(800);
  await editor("10-preview", "#next", "#next");
} finally {
  await browser.close();
  server.httpServer.close();
}
