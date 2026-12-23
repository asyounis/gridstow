# Hosting Grid Stow

Grid Stow is a static site. Visitors need a browser with WebGL 2, WebAssembly and module worker support. All computation runs on their device.

## Build and preview

Use Node.js 22.12+ and npm. From the repository root run the following commands.

```sh
npm ci
npm test
npm run build
npm run preview
```

Open the local URL printed by Vite. Serve the build over HTTP or HTTPS so browsers can load modules and workers. Opening the HTML file directly from disk will fail.

## GitHub Actions

[Unit tests](.github/workflows/tests.yml) and [Build](.github/workflows/ci.yml) run independently on Node.js 22 for pushes to `main` and pull requests targeting it. Each installs dependencies with `npm ci`. The README badges track each workflow on `main`. Pull requests never deploy.

To enable public hosting, choose **GitHub Actions** as the source in **Settings → Pages**. Set the repository Actions variable `DEPLOY_PAGES` to `true` under **Settings → Secrets and variables → Actions → Variables**. Run **Actions → Build → Run workflow** on `main` or push to `main`. When deployment is enabled, Build also runs `npm test` before building so a test failure blocks publication. Build also runs the browser suite in Chromium, Firefox and WebKit, and the deploy job waits for it to pass. The deploy job publishes the exact `dist/` artifact from the successful build.

Remove the variable to stop future deployments. This leaves the current site online.

## Optional Google Drive

Local projects work without configuration. The Drive connection button appears only when the build has a public OAuth client ID.

1. In Google Cloud, enable the Google Drive API. Configure OAuth branding, audience and the [per-file Drive scope](https://developers.google.com/workspace/drive/api/guides/api-specific-auth) `https://www.googleapis.com/auth/drive.file`. Add test users if the app is in testing.
2. Create a **Web application** OAuth client for the [Google Identity Services token flow](https://developers.google.com/identity/oauth2/web/guides/use-token-model). Register the exact JavaScript origins, such as `https://asyounis.github.io` and `http://localhost:5173`. Omit paths such as `/gridstow/`.
3. Set the GitHub Actions repository variable `VITE_GOOGLE_CLIENT_ID` to the client ID and rebuild. For local development put `VITE_GOOGLE_CLIENT_ID=your-id.apps.googleusercontent.com` in `src/static/.env.local` and restart Vite. Other hosts can set the same build environment variable. Never put a client secret in the site.
4. Test **Projects → Connect Google Drive** on an authorized origin. Create a project in Google Drive, add two parts, wait for **Saved** and reopen it in another browser. Verify that it appears under **My Drive / Gridstow**. A manually created folder of the same name may be invisible under per-file access, so let the app create the folder.

The Google script loads on connection. Access tokens stay in memory. Projects created in or moved to Drive autosave there. Local projects stay in the browser until moved. A version check detects changes before an update, but simultaneous writes can still race. Use **Duplicate** for independent variants. To remove the app's grant, revoke it in your Google account.

## Publish

For a static host such as Cloudflare Pages, use the project root, build command `npm ci && npm run build` and output directory `dist`. Include development dependencies during the build. For manual deployment, upload the contents of `dist/` together, including the assets directory and third-party notices. The build uses relative paths and works under a subdirectory with a trailing slash.

Serve JavaScript modules as JavaScript and WASM as `application/wasm`. Enable compression. Revalidate the HTML and allow long caching for hashed assets. Keep the previous build available for rollback. If using a content security policy, allow same-origin workers and WebAssembly compilation, the built entry scripts, and blob and data images. No API, secrets, database, background service or persistent disk is needed.

## Verify a release

```sh
npx playwright install chromium firefox webkit
npm run test:browser
```

The browser suite builds the site, serves it locally under a subdirectory and exercises all three generators. It checks for unexpected network requests and writes samples to `output/browser/`. The unit suite uses the original generator's reference bounds and volumes in `tests/fixtures/reference.json`. The two paper photos are synthetic.

Check a cold load, a split plate ZIP, a labeled multicolor box, a calibrated photo and a fit sheet. Inspect dimensions, colors and filament mapping in your slicer. Check physical fit before printing a large project.

## Runtime behavior

The first use of each feature downloads its local assets. OpenCV is the largest chunk at about 15.5 MB before compression. HEIC and the 2D geometry library load separately. Local projects persist in IndexedDB. Original photos and generated meshes stay in memory. There is no offline installation or guaranteed offline cache.

The app runs one job at a time. Cancel stops the current worker. A 60-second timeout also resets it. The next job loads a fresh worker. Geometry caching is limited to 24 entries and 32 MiB of mesh buffers. Large photos may still exceed a device's available memory. Reduce the image size or use a JPEG if decoding fails.
