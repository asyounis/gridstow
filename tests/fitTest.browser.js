// Open the fit test, change it, and check the downloaded files.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { chromium } from "playwright";
import { build, preview } from "vite";

const config = {
  build: { outDir: "../../output/browser/fitTest" },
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
    deviceScaleFactor: +(process.env.SCALE ?? 1),
  });
  page.setDefaultTimeout(10000);
  const errors = [];
  page.on("pageerror", (e) => errors.push(e.message));
  const shot = (name) =>
    page.screenshot({ path: `output/browser/fit-test-${name}.png` });
  const ready = () => page.waitForSelector("#saveFitTest:enabled");
  const download = async () => {
    await ready();
    const [file] = await Promise.all([
      page.waitForEvent("download"),
      page.click("#saveFitTest"),
    ]);
    return [file.suggestedFilename(), readFileSync(await file.path())];
  };
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#emptyProjects");
  await page.click("#newProject");
  await page.fill("#projectName", "Workshop");
  await page.click("#saveProject");

  // The test starts from the project's magnets.
  await page.click("#openSettings");
  await page.check("#projectMagnets-on");
  await page.selectOption("#projectMagnets-size", "5x2");
  await page.click('#projectSettings [value="save"]');
  await page.waitForFunction(
    () => document.activeElement.id === "openSettings",
  );
  await page.click("#openFitTest");
  assert.equal(
    await page.$eval("#testMagnetSize", (s) => s.selectedOptions[0].text),
    "5 × 2 mm",
  );
  await ready();
  await shot("dialog");
  const [name, bytes] = await download();
  assert.equal(name, "gridstow-fit-test.3mf");
  assert.equal(bytes.toString("latin1", 0, 2), "PK");

  // Fewer pieces make a smaller file, and the format is respected.
  await page.selectOption("#testFormat", "stl");
  const [stlName, full] = await download();
  assert.equal(stlName, "gridstow-fit-test.stl");
  await page.uncheck("#testMagnets");
  assert(await page.isHidden("#testMagnetSize"));
  await page.selectOption("#testObject", "circle");
  await page.fill("#testSize", "12");
  const [, less] = await download();
  assert(less.length < full.length);

  // Problems are explained and block the download until fixed.
  await page.uncheck("#testPocket");
  await page.uncheck("#testLabel");
  await page.waitForSelector('#fitTestStatus:text("at least one")');
  assert(await page.isDisabled("#saveFitTest"));
  await page.check("#testLabel");
  await page.fill("#testText", "A label that is much too long for this");
  await page.waitForSelector('#fitTestStatus:text("Shorten")');
  await page.fill("#testText", "M4x20");
  await ready();
  await page.click("#closeFitTest");

  // It also fits a phone.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.click("#openFitTest");
  await ready();
  await shot("phone");
  assert.deepEqual(errors, []);
  console.log("Fit test passed");
} finally {
  await browser.close();
  await server.close();
}
