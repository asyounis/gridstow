<h1 align="center">
  <img src="src/static/brand/logo_full_red.svg" width="240" alt="Grid Stow">
</h1>

<p align="center"><strong>A place for every part.</strong></p>

<p align="center">
  <a href="https://github.com/asyounis/gridstow/actions/workflows/tests.yml"><img alt="Unit tests on main" src="https://github.com/asyounis/gridstow/actions/workflows/tests.yml/badge.svg?branch=main"></a>
  <a href="https://github.com/asyounis/gridstow/actions/workflows/ci.yml"><img alt="Build on main" src="https://github.com/asyounis/gridstow/actions/workflows/ci.yml/badge.svg?branch=main"></a>
</p>

<p align="center">
  <a href="#quick-start"><img alt="Node.js 22.12 or newer" src="https://img.shields.io/badge/Node.js-22.12%2B-387343?style=flat-square&amp;logo=nodedotjs&amp;logoColor=white"></a>
  <a href="#how-it-works"><img alt="Runs in the browser with WebAssembly" src="https://img.shields.io/badge/browser-WebAssembly-654FF0?style=flat-square&amp;logo=webassembly&amp;logoColor=white"></a>
  <a href="GUIDE.md#print-setup"><img alt="Exports 3MF and STL" src="https://img.shields.io/badge/export-3MF%20%2B%20STL-D5290B?style=flat-square"></a>
  <a href="LICENSE"><img alt="License CC BY-NC 4.0" src="https://img.shields.io/badge/license-CC%20BY--NC%204.0-363532?style=flat-square&amp;logo=creativecommons&amp;logoColor=white"></a>
</p>

<p align="center">
  <strong><a href="https://asyounis.github.io/gridstow/">Open Grid Stow</a></strong> ·
  <a href="#quick-start">Quick start</a> ·
  <a href="GUIDE.md">Printing guide</a> ·
  <a href="DEPLOYMENT.md">Self-hosting</a> ·
  <a href="https://github.com/asyounis/gridstow/issues">Report an issue</a>
</p>

**Grid Stow** turns drawer measurements and photos of your tools into Gridfinity parts you can 3D print. Design in your browser, inspect the fit in 3D, then download a 3MF or STL for your slicer.

| [Baseplates](GUIDE.md#baseplates) | [Boxes](GUIDE.md#boxes) | [Risers](GUIDE.md#risers) | [Cutouts](GUIDE.md#cutouts) |
| :---: | :---: | :---: | :---: |
| ![Four-by-three open baseplate](src/static/brand/part_baseplate.png) | ![Red box with a raised M3 BOLTS label](src/static/brand/part_box.png) | ![Red riser with six open sockets](src/static/brand/part_riser.png) | ![Insert with two tool pockets](src/static/brand/part_cutout.png) |
| Size a grid to your drawer and split it into pieces that fit your print bed. | Set the wall thickness, add a stacking lip and label the contents. | Lift short bins to the height of taller ones. | Turn photos of your tools or STL models into fitted pockets. |

## Quick start

Install [Node.js](https://nodejs.org/) 22.12 or newer with npm. Use a browser that supports WebGL 2, WebAssembly and module workers.

```sh
git clone https://github.com/asyounis/gridstow.git
cd gridstow
npm ci
npm run dev
```

Open the local URL printed by Vite. On later runs, use `npm run dev`. Press Ctrl+C to stop the server.

<details>
<summary>Run with the Bash scripts</summary>

Run `./scripts/make_env.bash` after checkout or dependency changes. Start the server with `./scripts/run.bash` and open [127.0.0.1:8765](http://127.0.0.1:8765). Use `PORT=9000 ./scripts/run.bash` to choose another port.

</details>

## Make your first part

New to Grid Stow? Choose **Show tutorial** in the app for a picture tour.

1. Choose **New project**, give it a name and create it. Add a **Box** and set the footprint to 2 × 1 cells.
2. Turn on **Label shelf**, choose **Raised** and enter `M3 BOLTS`. Pick a contrasting text color.
3. Open **Print setup**, select your printer and download the **3MF**. Check the dimensions and filament assignments in your slicer.

## Turn a photo into a tool tray

| 1. Take the photo | 2. Match the paper corners |
| :---: | :---: |
| ![Overhead view of a screwdriver, wrench, hex key, socket and pocket knife spaced apart on white paper, on a dark wooden table](docs/photo-guide/1-photo.jpg) | ![Calibrate photo window with a dot on each corner of the paper and US Letter selected](docs/photo-guide/2-corners.jpg) |
| Space the tools apart on white paper over a darker surface. Shoot from directly above in soft light, with all four corners showing. | Choose **Cutout → Upload image** and select your paper size. Drag any dot that missed its corner, then choose **Import objects**. |
| **3. Arrange the pockets** | **4. Check it in 3D** |
| ![Traced outlines of the five tools packed into a three-by-five tray](docs/photo-guide/3-layout.jpg) | ![3D preview of a turquoise tray with five tool-shaped pockets](docs/photo-guide/4-preview.jpg) |
| Each tool becomes its own pocket. Set its depth, then drag it into place or choose **Auto arrange**. | Choose **Preview in 3D** to inspect the tray, then open **Print setup** to download it. |

The example photo is a computer rendering. The other pictures show Grid Stow processing it.

Print a [two-layer fit sheet](GUIDE.md#fit-test) to check the outlines before printing the full tray. The [cutout guide](GUIDE.md#cutouts) covers clearance, finger recesses, inserts and labels.

## How it works

A Web Worker handles geometry, photo processing and file generation on your device. Original photos stay in memory. A [project](GUIDE.md#projects) holds any combination of baseplates, boxes, risers and cutouts. Select a part in the sidebar to edit it, or [arrange and stack the parts](GUIDE.md#layouts) on a baseplate. [Auto-fill](GUIDE.md#auto-fill-a-drawer) suggests a layout from your drawer’s size. Changes autosave to the project’s location, either this browser or [Google Drive](DEPLOYMENT.md#optional-google-drive).

> [!IMPORTANT]
> Clearing site data removes local projects, and Safari may clear them if you don’t visit for a week. Use **Save to file** in the project sidebar or the project list for a separate editable backup.

## Development

| Command | Purpose |
| --- | --- |
| `npm test` | Check geometry, photo processing, workers and exported files. |
| `npm run test:browser` | Exercise the generators in [Playwright browsers](DEPLOYMENT.md#verify-a-release). |
| `npm run build` | Build the static site in `dist/`. |
| `npm run preview` | Preview the production build locally. |

To self-host Grid Stow, publish the contents of `dist/` to a static web host. See the [deployment guide](DEPLOYMENT.md) for browser installation, hosting settings and release checks.

## License

Grid Stow © 2026 Ali Younis. Unless otherwise noted, the original code, documentation and artwork are licensed under [Creative Commons Attribution-NonCommercial 4.0 International](LICENSE) (CC BY-NC 4.0).

You may share and adapt this material for noncommercial purposes. When sharing, credit Ali Younis, link to [Grid Stow](https://github.com/asyounis/gridstow) and the [license](https://creativecommons.org/licenses/by-nc/4.0/), and indicate any changes.

Third-party work keeps its own license:

| Work | Used for | License |
| --- | --- | --- |
| [three.js](https://github.com/mrdoob/three.js) (`three`) | 3D view and the Helvetiker label font | MIT, plus the font’s own |
| [Manifold](https://github.com/elalish/manifold) (`manifold-3d`) | Solid geometry | Apache 2.0 |
| [GEOS](https://github.com/libgeos/geos) (`geos-wasm`) | Cutout outlines and layout | LGPL |
| [OpenCV.js](https://github.com/TechStark/opencv-js) (`@techstark/opencv-js`) | Tracing photos | Apache 2.0 |
| [libheif](https://github.com/catdad-experiments/libheif-js) (`libheif-js`) | Reading HEIC photos | LGPL 3 |
| [fflate](https://github.com/101arrowz/fflate) (`fflate`) | ZIP and 3MF files | MIT |
| [Lucide](https://github.com/lucide-icons/lucide) | Undo and redo icons | ISC |
| Inter, JetBrains Mono and Saira | Fonts | SIL Open Font License |

The production build includes `LICENSE.txt` and `THIRD_PARTY_NOTICES.txt`, which holds every license in full.

<p align="center">Compatible with Gridfinity by Zack Freedman</p>
