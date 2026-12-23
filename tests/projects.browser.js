import assert from "node:assert/strict";
import { chromium } from "playwright";
import { build, preview } from "vite";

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
  await page.goto(url);
  await page.click("#choosePlate");
  await page.fill("#size0", "9");
  await page.click("#projects");
  await page.fill("#projectName", "Drawer");
  await page.click("#saveProject");
  await page.waitForSelector("#localFiles strong");
  assert.equal(connections, 0);
  const [backup] = await Promise.all([
    page.waitForEvent("download"),
    page.click("#downloadProject"),
  ]);
  assert.equal(backup.suggestedFilename(), "Drawer.gridstow");
  await page.click("#connectDrive");
  await page.waitForSelector("#uploadProject");
  assert(!file);
  await page.click("#uploadProject");
  await page.waitForSelector("#driveFiles strong");
  assert.equal(file.name, "Drawer.gridstow");
  assert.equal(project.design.dimensions[0], 378);
  await page.click("#uploadProject");
  await page.waitForSelector("#uploadProject:enabled");
  assert.equal(file.version, "2");
  file.version = "3";
  await page.click("#uploadProject");
  await page.waitForSelector("#projectStatus.failed");
  assert.match(await page.textContent("#projectStatus"), /changed/);
  assert.equal(file.version, "3");
  await page.reload();
  await page.click("#projects");
  await page.click("#connectDrive");
  await page.click("#driveFiles button");
  await page.waitForSelector("#library", { state: "hidden" });
  assert.equal(await page.inputValue("#size0"), "9");
  await page.click("#projects");
  await page.click("#disconnectDrive");
  await page.click("#newProject");
  assert.equal(await page.inputValue("#size0"), "5");
  await page.click("#projects");
  await page.waitForSelector("#importProject:enabled");
  await page.setInputFiles("#projectFile", await backup.path());
  await page.waitForSelector("#library", { state: "hidden" });
  assert.equal(await page.inputValue("#size0"), "9");
  await page.click("#projects");
  await page.locator("#localFiles").getByText("Duplicate").first().click();
  await page.click("#projects");
  page.once("dialog", (d) => d.accept());
  await page.locator("#localFiles").getByText("Delete").first().click();
  await page.waitForSelector("#projectStatus:text('Deleted locally')");
  assert.deepEqual(errors, []);
  console.log(
    "Local backups, project management and simulated Drive account passed.",
  );
} finally {
  await browser.close();
  server.httpServer.close();
}
