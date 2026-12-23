import { chromium, firefox, webkit } from "playwright";
import { preview } from "vite";
import { readdirSync, readFileSync, mkdirSync } from "node:fs";
import { unzipSync } from "fflate";
import assert from "node:assert/strict";
import { assumptions } from "../src/static/estimate.js";
import refs from "./fixtures/reference.json" with { type: "json" };
const server = await preview({
  base: "/grid/",
  preview: { host: "127.0.0.1", port: 0 },
});
const url = server.resolvedUrls.local[0];
const workerPath =
  "assets/" + readdirSync("dist/assets").find((x) => x.startsWith("worker-"));
mkdirSync("output/browser", { recursive: true });
try {
  for (const type of [chromium, firefox, webkit]) {
    // Headless Firefox has no WebGL on GitHub's GPU-less runners. CI opens a
    // window on a virtual display instead.
    const browser = await type.launch({
      headless: !(process.env.CI && type === firefox),
    });
    try {
      const page = await browser.newPage();
      page.setDefaultTimeout(10000);
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      page.on("console", (m) => {
        if (m.type() === "error") console.error(m.text().slice(0, 200));
      });
      await page.context().route("**/*", (r) => {
        if (
          r
            .request()
            .url()
            .startsWith("blob:" + new URL(url).origin)
        )
          return r.continue();
        if (
          r.request().method() !== "GET" ||
          !r.request().url().startsWith(url)
        ) {
          errors.push(r.request().url());
          return r.abort();
        }
        return r.continue();
      });
      await page.goto(url);
      console.log(
        type.name(),
        await page.evaluate(
          async ([path, fixtures]) => {
            const worker = new Worker(path, { type: "module" });
            const stats = {};
            for (const name of ["5-256", "1-256", "12-600", "12-256"]) {
              const times = [];
              for (let i = 0; i < 6; i++) {
                const start = performance.now();
                await new Promise((resolve, reject) => {
                  worker.onerror = (e) => reject(Error(e.message));
                  worker.onmessage = (e) =>
                    e.data.error ? reject(Error(e.data.error)) : resolve();
                  worker.postMessage({
                    id: i,
                    op: "plan",
                    data: fixtures[name].data,
                  });
                });
                times.push(+(performance.now() - start).toFixed(2));
              }
              stats[name] = times;
            }
            worker.terminate();
            return stats;
          },
          [workerPath, refs],
        ),
      );
      await page.click("#newProject");
      await page.fill("#projectName", "Workshop");
      await page.click("#saveProject");
      await page.click("#cardPlate");
      await page.fill("#size1", "5");
      await page.goBack();
      await page.waitForSelector("#home");
      await page.goForward();
      await page.waitForSelector(".choices");
      await page.click(".partButton");
      await page.waitForSelector("#size1");
      assert.equal(await page.inputValue("#size1"), "5");
      async function reopen(type) {
        await page.waitForSelector('#saveState:text("Saved")');
        await page.reload();
        await page.click(".openProject");
        await page.waitForSelector(".choices");
        const part = page
          .locator(".partButton")
          .filter({ hasText: type })
          .last();
        // Thumbnails are only drawn for rows that are in view.
        await part.scrollIntoViewIfNeeded();
        await part.locator('img[src^="data:image/png"]').waitFor();
        await part.click();
      }
      await reopen("Baseplate");
      assert.equal(await page.inputValue("#size1"), "5");
      await page.click("#next");
      // The estimate follows the design, and goes away while it is redone.
      const filament = async () => {
        await page.waitForSelector("#filament:not([hidden])");
        return parseInt((await page.textContent("#filamentAmount")).slice(6));
      };
      const whole = await filament();
      assert.equal(await page.textContent("#filamentNote"), assumptions);
      await page.selectOption("#maxX", "1");
      await page.waitForSelector(
        '#inspect:not([hidden]) option:text("Plate 2")',
        { state: "attached" },
      );
      const split = await filament();
      assert(
        split > 0.8 * whole && split < 1.3 * whole,
        `${split} g, ${whole} g`,
      );
      await page.selectOption("#inspect", { index: 1 });
      assert.equal(
        await page.textContent("#filamentName"),
        "Filament for plate 1",
      );
      assert((await filament()) < 0.7 * whole);
      await page.selectOption("#maxX", "12");
      await page.waitForSelector("#filament", { state: "hidden" });
      assert.equal(await filament(), whole);
      await page.click("#export");
      const [file] = await Promise.all([
        page.waitForEvent("download"),
        page.click('[value="3mf"]'),
      ]);
      const bytes = readFileSync(await file.path());
      assert(unzipSync(bytes)["3D/3dmodel.model"]);
      console.log(file.suggestedFilename(), bytes.length);
      await file.saveAs("output/browser/plate.3mf");
      for (const mode of ["Box", "png", "heic"]) {
        await page.reload();
        await page.click(".openProject");
        try {
          if (mode === "Box") {
            await page.click("#cardBox");
            await page.click("#labelToggle");
            await page.click('#labelMode [data-mode="raised"]');
            await page.fill("#labelText", "M3 Bolts");
            await page.check("#bandEnabled");
          } else {
            await page.click("#cardCutout");
            await page.setInputFiles("#photo", "tests/fixtures/paper." + mode);
            await page.selectOption("#paper", "210,297");
            await page.click("#extract");
          }
          if (mode === "Box") {
            await reopen("Box");
            assert.equal(await page.inputValue("#labelText"), "M3 Bolts");
            assert(await page.isChecked("#bandEnabled"));
          } else {
            await page.waitForSelector("#next:enabled");
            await reopen("Cutout");
          }
          await page.click("#next");
          await page.click("#export");
          if (mode === "Box")
            assert.match(
              await page.locator("#formatDetails").textContent(),
              /colors/,
            );
          const fmt = mode === "png" ? "stl" : "3mf";
          const [download] = await Promise.all([
            page.waitForEvent("download"),
            page.click('[value="' + fmt + '"]'),
          ]);
          await download.saveAs("output/browser/" + mode + "." + fmt);
          if (mode === "Box")
            assert.match(
              new TextDecoder().decode(
                unzipSync(readFileSync(await download.path()))[
                  "3D/3dmodel.model"
                ],
              ),
              /name="Text"/,
            );
          console.log(mode, download.suggestedFilename());
        } catch (e) {
          console.error(
            await page
              .locator("#cutError,#boxError,#status,#photoStatus")
              .allTextContents(),
            errors,
          );
          throw e;
        }
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser.close();
    }
  }
} finally {
  server.httpServer.close();
}
