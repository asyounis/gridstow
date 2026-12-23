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

To enable public hosting, choose **GitHub Actions** as the source in **Settings → Pages**. Set the repository Actions variable `DEPLOY_PAGES` to `true` under **Settings → Secrets and variables → Actions → Variables**. Run **Actions → Build → Run workflow** on `main` or push to `main`. When deployment is enabled, Build also runs `npm test` before building so a test failure blocks publication. The deploy job publishes the exact `dist/` artifact from the successful build.

Remove the variable to stop future deployments. This leaves the current site online.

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
