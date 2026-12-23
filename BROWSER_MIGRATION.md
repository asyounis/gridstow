# Grid Stow browser-only migration

**Goal** — Serve Grid Stow as static files. Users can design, import photos, preview and download printable models without installing software or sending photos or designs to a server. Keep the current interface and all three generators.

**First decision** — Build one 5 × 5 lightweight baseplate from input to downloadable 3MF in a browser worker. Compare it with Python on the same computer before porting the remaining features. This proves the geometry, UI integration and export path together.

## Architecture

Keep the existing JavaScript modules, HTML, CSS and Three.js renderer. Use JavaScript ES modules with JSDoc types for the new engine. Use npm and a static build tool such as Vite to produce a self-contained `dist/`. Python remains a development reference during migration. It is never a runtime dependency of the static build.

```text
studio.js, box.js, cutout.js, print.js
              ↓
      api.js  ·  job IDs, progress, errors, cancellation
              ↓
      module Web Worker
          ├─ planning and validation
          ├─ solid geometry and lettering
          ├─ photo processing and 2D layout
          └─ 3MF, STL and ZIP writers
              ↓
      typed mesh buffers for Three.js or file bytes for download
```

Start with one worker and one active job to control peak memory. Load tools on demand. Opening Baseplate should never download the photo decoder or OpenCV. Use a single-threaded WASM build initially so the first release does not depend on special cross-origin isolation headers.

| Current operation in `src/jobs.py` | Browser implementation |
| --- | --- |
| `/plan` | Share the planner and solid generator with export. Return piece metadata, mesh keys, indexed triangles and color ranges. |
| `/download` | Serialize the same geometry as 3MF or binary STL. ZIP multiple plates and return a local Blob. |
| `/fit-sample` | Reuse joint geometry and file writers for the two-cell dovetail test. |
| `/layout` | Port packing, spacing, rotation and label placement from `cutout.py` and `printing.py`. |
| `/capture` | Pass grayscale pixels and calibration data to the worker. Return corners or aligned outlines in millimeters. |
| `/heic` | Decode locally, preserve orientation and downscale before calibration. Keep the browser's existing JPEG/PNG path. |

Candidate libraries are [Manifold WASM](https://manifoldcad.org/docs/jsapi/) for solids, [GEOS WASM](https://chrispahm.github.io/geos-wasm/) for Shapely operations, [OpenCV.js](https://docs.opencv.org/4.x/d0/d84/tutorial_js_usage.html) for photo processing and [libheif-js](https://github.com/catdad-experiments/libheif-js) for HEIC fallback. Evaluate a ZIP library such as fflate. Verify required functions, browser worker compatibility, redistribution terms and bundle sizes before pinning versions. Bundle all runtime assets locally.

## Implementation sequence

### 1. Establish the reference and isolate the UI

- [ ] Run `.venv/bin/python -m unittest discover -s tests`. All 37 tests passed when this plan was written. Keep the suite running while both implementations exist.
- [ ] Add a fixture generator under `tests/` using the inputs from `test_printing.py`, `test_colors.py` and `test_cutout.py`. Save small JSON inputs and expected measurements. Generate large reference files on demand. Use synthetic photos only.
- [ ] Move direct requests in `box.js`, `cutout.js` and `print.js` behind six functions in `src/static/api.js`. Initially use the existing HTTP implementation. Normalize responses here so UI code no longer reads HTTP status, base64 or response headers.
- [ ] Add a development-only engine selector for side-by-side comparisons. Select the engine explicitly. A browser job must never silently retry over HTTP.

**Done when** the existing Python-backed app still passes preview, photo import and download smoke tests through the shared interface.

### 2. Prove browser generation with one baseplate

- [ ] Create a static build and worker entry point. Replace the server-provided Three.js and OrbitControls paths in `index.html` and `studio.js` with package imports. Include the Helvetiker Bold JSON used by `printing.label_font()`.
- [ ] Port the 5 × 5 case first, including the rounded recess, rim and through-openings. Keep the fast design preview in `baseplate.js`. Use actual solids for Print setup and export.
- [ ] Transfer owned vertex and index buffers to the UI. Copy out of WASM memory before freeing objects. Preserve mesh reuse for repeated pieces. Implement a single-color 3MF writer and inspect the output in a slicer.
- [ ] Give jobs increasing IDs. Discard stale previews, combine queued edits and keep explicit exports tied to the settings at click time. Handle a stalled worker by terminating and recreating it with a clear retry message. Preserve the design.

**Decision point** — Compare geometry and timing using the checks below. If it is slow, measure WASM startup, solid construction, mesh transfer and ZIP creation separately. Resolve any incorrect geometry or UI freezes before expanding scope.

### 3. Finish baseplates and shared exports

- [ ] Port sizing, padding, alignment, solid and ultralight variants, bed margins, rotation, split strategies, dovetails, clearances and the joint fit sample.
- [ ] Add binary STL and multi-plate ZIP downloads. Preserve units, orientation, plate order and filenames. Revoke download URLs and release replaced preview geometry.
- [ ] Run the full baseplate benchmark matrix below. Compare split pieces in assembled coordinates and inspect both sides of a joint.

**Done when** all baseplate cases in `test_printing.py` have browser equivalents and exported files load at the intended size without mesh repairs.

### 4. Port boxes, lettering and colors

- [ ] Recreate feet, walls, floor, stacking lip, shelf and height rules. Reuse the original glyph outlines, winding and scale. Test counters in letters such as A, B and O.
- [ ] Implement raised and engraved text, contrasting inlays and top bands. Keep color parts in a common coordinate system and merge identical filament slots.
- [ ] Verify rotated and unrotated 3MF assemblies, preview ranges and single-material STL. Check against the box tests and `test_colors.py`.

**Done when** a labeled multicolor box opens in the slicer as one aligned assembly with the expected filament assignments.

### 5. Port cutouts using saved outlines first

- [ ] Start with known polygons so image recognition cannot obscure a geometry error. Verify polygon repair, offsets, line intersections, minimum distances and containment against Shapely before committing to the 2D library.
- [ ] Port manual placement, rotation, automatic packing, finger recesses, edge spacing and collision warnings. Preserve user positions unless an explicit packing action changes them.
- [ ] Add blocks, inserts, floor protection, variable depths, lips, fit sheets and all three cutout label styles. Reuse the box color and file writers.
- [ ] Exercise near-touching outlines, diagonal tools, invalid shapes, detached recesses and the existing limits of 64 objects and 32 labels.

**Done when** the non-photo cases in `test_cutout.py` pass and invalid layouts still block export.

### 6. Connect local photo import

- [ ] Port corner detection, perspective correction, thresholding, contour extraction and axis alignment from `capture.py`. Preserve manual corner correction and physical calibration.
- [ ] Use native HEIC decoding where verified and load the WASM fallback otherwise. Test portrait rotation, malformed files, large images and repeated imports. Release bitmaps, OpenCV matrices and decoder allocations on success and error.
- [ ] Check image dimensions before large allocations where possible. Test the existing 40 MB and 64 MP HEIC limits on desktop and mobile. If a device cannot handle them, give a local resize or JPEG conversion suggestion. Document any changed limits.
- [ ] Compare detected object counts and dimensions using the same synthetic images in both engines. Test the full photo-to-3MF workflow with network requests blocked after assets load.

**Done when** supported photos produce calibrated printable cutouts locally, and failed imports preserve the current layout.

### 7. Release the static build

- [ ] Build from a clean checkout with `npm ci` and the new `npm run build`. Serve only `dist/`. Check the site at the root and under a subdirectory, including worker URLs, WASM MIME types, fonts, icons and lazy chunks.
- [ ] Run browser tests in Chromium, Firefox and WebKit. Check mobile Safari and Android Chrome on actual devices before claiming mobile support. Replace HTTP-specific tests with worker cancellation, recovery, validation and static asset tests.
- [ ] Confirm the production build contains no Python adapter. Record network requests during all workflows. Allow only static asset reads from the host. No design data, photos or generated files should leave the device.
- [ ] Update `README.md`, `DEPLOYMENT.md`, launch scripts and privacy copy. Publish a preview on a static host such as Cloudflare Pages. Keep the last working release available for rollback until the checks pass.
- [ ] After acceptance, retire the Python service from normal operation. Retain reference fixtures and archive the Python implementation in version control. Treat installable offline support as a separate follow-up requiring an asset cache and update tests.

## Performance and correctness checks

Use the same machine, settings and input for both engines. Measure the existing local Python app and the static build from the user action to visible preview or completed file. Also time computation separately. Record device, browser, cold first use, median of five warm runs, peak memory where measurable, and downloaded asset sizes. Record unsupported measurements explicitly.

| Workload | Primary check |
| --- | --- |
| 1 × 1 and 5 × 5 lightweight plates | Startup cost and common preview speed |
| 12 × 12 plate on a large custom bed | Single-solid time and peak memory |
| 12 × 12 on a 256 mm bed with dovetails | Splitting, joint fit and ZIP time |
| Multicolor box with engraved text | Glyph quality, color alignment and export time |
| Packed cutout with labels and a fit sheet | Collision checks, depth and repeated edits |
| 12 MP and 48 MP HEIC photos | Decode memory, orientation and recovery |

**Proposed acceptance criteria** — Refine after the first benchmark. These are targets, not measured browser results.

- Preserve all existing test tolerances. For new solid comparisons start with bounding dimensions within 0.01 mm and volume within 0.1% of Python. Check local features such as recess depth, floor thickness and dovetail clearance separately. Require closed, consistently oriented meshes. Triangle counts and ZIP bytes may differ.
- For calibrated synthetic photos, preserve object count and start with a one-pixel tolerance converted to millimeters on the rectified image. Investigate larger deviations.
- Aim for a warm 5 × 5 preview within twice the local Python time. Report absolute times as well. Keep orbit, editing and cancellation responsive during generation. Investigate sustained memory growth over 20 edit and export cycles.
- Open representative 3MF, STL and ZIP contents in the target slicer. Print a dovetail sample and a cutout fit sheet before claiming physical fit.

**First deliverable** — A static preview URL or local static build that generates the 5 × 5 plate, a downloadable 3MF and a short Python-versus-browser benchmark. Use that result to decide whether optimization is needed before phase 3.
