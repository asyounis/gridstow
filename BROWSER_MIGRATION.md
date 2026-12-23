# Browser migration results

Grid Stow runs from static files. The original migration plan and Python reference are preserved in local commit `6882cd6`. See [deployment](DEPLOYMENT.md) for build, test and release instructions.

## What runs where

- The original editor, Three.js renderer and interaction code stay on the main thread.
- `src/static/api.js` snapshots edits, coalesces waiting previews, and dispatches one job at a time to `engine/worker.js`. Cancellation and timeouts replace the worker without discarding the editor.
- `engine/plan.js` plans bed orientation, cell partitions, clearance and single-piece fit. `engine/solids.js` builds Manifold solids, including dovetails, shelves, lettering and color volumes.
- `engine/layout.js` and `engine/packing.js` use GEOS and JavaScript for 2D offsets, alignment, packing, spacing and label placement.
- `engine/photos.js` loads OpenCV and libheif on demand. Grayscale pixels, calibration and outlines stay local.
- `engine/engine.js` caches owned mesh arrays. `engine/files.js` creates 3MF, binary STL and ZIP files in memory. Preview buffers are copied before transfer to preserve cached geometry.

The migration used the saved Python outputs directly instead of maintaining two runtime adapters. A single local HEIC decoder keeps output handling consistent across browsers.

## Measurements

Local development machine, Apple silicon, headless browsers, loopback static build. Each cell shows the first request for that design and the median of five identical cached requests, in milliseconds. The 5 × 5 case ran first and includes worker and WASM startup. Subsequent first requests used a loaded worker. Browser times include message transfer and exclude Three.js rendering. Python times include planning, preview and JSON serialization in a warm interpreter and exclude HTTP. These measurements describe different paths and should not be interpreted as a direct CPU speed ratio.

| Lightweight plate | Python | Chromium | Firefox | WebKit |
| --- | ---: | ---: | ---: | ---: |
| 5 × 5 | 19.09 / 0.80 | 90.5 / 0.7 | 139 / 1 | 95 / 1 |
| 1 × 1 | 1.30 / 0.06 | 11.4 / 0.1 | 13 / 0 | 10 / 0 |
| 12 × 12, 600 mm bed | 52.08 / 4.36 | 187.5 / 2.1 | 211 / 1 | 166 / 2 |
| 12 × 12, 256 mm bed with dovetails | 82.97 / 5.17 | 268.4 / 1.2 | 283 / 1 | 235 / 2 |

A zero indicates a duration below timer resolution. Changing geometry requires a cache miss. Twenty distinct labeled box edits and 3MF exports in Node measured 78, 80, 84 and 85 MiB resident process memory after garbage collection at five-job intervals. This includes cached meshes. Browser peak memory was not measured.

## Verification and remaining checks

- All 37 original Python tests passed before removal. The 35 JavaScript tests include 20 saved designs with per-part bounds, volume, manifold and overlap checks. Other checks cover packing, labels, fit sheets, calibration, archive contents, STL normals, worker failure and cancellation.
- Chromium, Firefox and WebKit generated a 5 × 5 plate, a labeled multicolor box and cutouts from synthetic PNG and HEIC photos. The production suite restricted requests to static reads and local blob URLs. Chromium also imported synthetic 12 MP and 48 MP HEIC photos during development.
- Bambu Studio's command-line inspector reported manifold meshes for the four sample files, including a 210 × 210 × 5 mm plate. Confirm filament assignments in the slicer before printing.
- Physical dovetail and fit-sheet prints, actual mobile hardware, public hosting and offline installation remain unverified. The build has no service worker.
