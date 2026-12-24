// Starts the app and ties it together: the 3D view, the baseplate panel, and
// switching between the editors. The other editors have files of their own
// (box.js, riser.js and cutout.js), and projects.js looks after the parts and
// saving them.
import { projects } from "./projects.js";
import { keepFocus, previewText } from "./access.js";
import { cancelJob, onBusy } from "./api.js";
import { filamentPicker, pla } from "./filaments.js";
import { cutEditor, cutGeometry } from "./cutout.js";
import {
  boxInputs,
  compartmentSize,
  notchSize,
  editorGeometry,
  overall,
  previewHeight,
} from "./box.js";
import { defaultBox, defaultRiser } from "./defaults.js";
import { riserGeometry, riserInputs } from "./riser.js";
import { showNotes } from "./foldNotes.js";
import { explainCorrections } from "./fieldNotes.js";
import { addTips } from "./tips.js";
import { adaptPage } from "./touch.js";
import { magnetInputs } from "./magnets.js";
import {
  current as project,
  differs,
  fresh,
  lifted,
  ownsMagnets,
} from "./projectSettings.js";
import { setupPrint } from "./print.js";
import { pictureGuide } from "./guide.js";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { plateLayout, plateModel } from "./baseplate.js";
import { magnetHole, plateBase } from "./engine/magnets.js";
import { outerSize, trayTop } from "./engine/walls.js";
import { wallInputs } from "./walls.js";
import {
  cellsIn,
  feetHeight,
  lipHeight,
  longest,
  standard,
} from "./engine/grid.js";

const $ = (id) => document.getElementById(id);
// The icons, each as one line drawing on a 24 × 24 grid.
const paths = {
  pencil: "M4 16 16 4a2.83 2.83 0 0 1 4 4L8 20l-5 1ZM14 6l4 4",
  help: "M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M9 9a3 3 0 1 1 4 3l-1 1v1m0 3v.1",
  reset: "M3 4v6h6M3 10a9 9 0 1 1 2 8",
  // Undo and redo are from Lucide (ISC License, see licenses/lucide.txt).
  undo: "M9 14 4 9l5-5M4 9h10a5.5 5.5 0 0 1 0 11h-3",
  redo: "M15 14l5-5-5-5M20 9H10a5.5 5.5 0 0 0 0 11h3",
  download: "M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5",
  cube: "M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5M12 12v10",
  top: "M3 3h18v18H3ZM3 12h18M12 3v18",
  ruler: "M2 16 16 2l6 6-14 14ZM6 12l3 3m1-7 2 2m2-6 3 3",
  fit: "M4 9V4h5m6 0h5v5m0 6v5h-5m-6 0H4v-5",
  image:
    "M3 4h18v16H3ZM3 17l5-5 4 4 3-3 6 6M17.5 8.5a1.5 1.5 0 1 1-3 0 1.5 1.5 0 1 1 3 0",
  rectangle: "M2 6h20v12H2Z",
  circle: "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0",
  hexagon: "M12 2l8.7 5v10L12 22l-8.7-5V7Z",
  slot: "M7 7h10a5 5 0 0 1 0 10H7A5 5 0 0 1 7 7Z",
  holes:
    "M6.5 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M14.5 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M22.5 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M6.5 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M14.5 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0M22.5 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0",
  mouse: "M5 9a7 7 0 0 1 14 0v6a7 7 0 0 1-14 0ZM12 6v4",
};
document
  .querySelectorAll("i")
  .forEach(
    (i) =>
      (i.innerHTML = `<svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[i.dataset.icon]}"/></svg>`),
  );
pictureGuide($("helpGuide"), $("help"), $("firstTutorial"));
$("help").inert = false;
pictureGuide($("cutGuide"), $("openGuide"));

const viewer = $("viewer"),
  scene = new T.Scene();
const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 3000);
const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.domElement.setAttribute("role", "img");
viewer.append(renderer.domElement);
const controls = new OrbitControls(camera, renderer.domElement);
controls.maxPolarAngle = Math.PI;
controls.minZoom = 0.35;
controls.maxZoom = 8;
const key = new T.DirectionalLight(0xffffff, 2.05);
key.position.set(-3, 7, 4);
const fill = new T.DirectionalLight(0xffffff, 1.45);
fill.position.set(3, -7, -4);
scene.add(fill, key, new T.HemisphereLight(0xffffff, 0xcfdcff, 1.64));
const model = new T.Mesh(
  undefined,
  new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.64 }),
);
scene.add(model);

const dimensions = [5 * standard, 4 * standard];
// Keep physical sizes in millimeters. Rounded display values never feed back
// into the layout when changing units or using the step buttons.
const units = {
  mm: { scale: 1, step: 1, digits: 4 },
  cm: { scale: 10, step: 0.1, digits: 5 },
  m: { scale: 1000, step: 0.001, digits: 6 },
  in: { scale: 25.4, step: 0.125, digits: 5 },
  ft: { scale: 304.8, step: 0.01, digits: 6 },
};
// The state of the open baseplate.
let custom = false,
  halfCells = false,
  alignX = 1,
  alignY = 1,
  plate = plateLayout({ dimensions, custom, alignX, alignY }),
  style = "lightweight",
  magnets = null,
  walls = null,
  ownMagnets = false,
  topView = false,
  bottomView = false;
// What Print setup shows instead of the part itself, if it is open.
let printView = null;
let isBox = false,
  isRiser = false,
  isCut = false,
  modelHeight = 0;
const box = { ...defaultBox };
const riser = { ...defaultRiser };
const partHeight = () =>
  isBox ? overall(box) : isRiser ? lifted(riser) : modelHeight;
const editor = document.querySelector("main");
// Counts shapes asked for. A shape that arrives after a newer request is
// dropped.
let generation = 0,
  pending;

// The part seen from above, including the walls of a tray.
function outline() {
  if (!walls || isBox || isRiser || isCut) return plate;
  const [widthMM, depthMM] = outerSize(plate.widthMM, plate.depthMM, walls);
  return { widthMM, depthMM };
}
// Units apply only to baseplates sized by dimensions.
function unit() {
  if (printView || isBox || isRiser || isCut) return "mm";
  return custom ? $("unit").value : "mm";
}
function display(mm) {
  const { scale, digits } = units[unit()];
  return Number((mm / scale).toFixed(digits));
}
function lengthLabel(mm) {
  return display(mm) + " " + unit();
}
$("unit").onchange = () => update();

function select(id, index) {
  [...$(id).children].forEach((b, i) =>
    b.setAttribute("aria-pressed", i === index),
  );
}
// Describe the picture for screen readers.
function describe() {
  const { widthMM, depthMM } = printView || outline();
  const text = previewText({
    type: printView
      ? "Print layout"
      : isCut
        ? "Cutout"
        : isBox
          ? "Box"
          : isRiser
            ? "Riser"
            : "Baseplate",
    widthMM,
    depthMM,
    height: printView ? 0 : partHeight(),
    view: bottomView ? "underside" : topView ? "top" : "3D",
  });
  const canvas = renderer.domElement;
  if (canvas.getAttribute("aria-label") !== text)
    canvas.setAttribute("aria-label", text);
}
// Draw the 3D view, then the size lines on top of it.
function render() {
  if (editor.hidden) return;
  renderer.render(scene, camera);
  describe();
  if ($("dims").style.display === "none") return;
  const w = viewer.clientWidth,
    h = viewer.clientHeight;
  function project(x, z) {
    const p = new T.Vector3(x, 0, z).project(camera);
    return [((1 + p.x) * w) / 2, ((1 - p.y) * h) / 2];
  }
  // A size line between two points on screen, with its label upright.
  function measure(a, b, value) {
    // Reverse the projected winding below the plate to keep labels outside.
    if (controls.getPolarAngle() > Math.PI / 2) [a, b] = [b, a];
    const dx = b[0] - a[0],
      dy = b[1] - a[1],
      len = Math.hypot(dx, dy);
    const label = lengthLabel(value);
    const box = Math.max(66, label.length * 7 + 12);
    if (len < box + 10) return "";
    const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
    return `<g transform="translate(${a}) rotate(${angle})">
      <path d="M0 9V38M${len} 9V38M0 31H${len}" stroke="var(--muted)"/>
      <g transform="translate(${len / 2} 31) rotate(${dx < 0 ? 180 : 0})">
      <rect x="${-box / 2}" y="-11" width="${box}" height="22" rx="5" fill="var(--concrete)"/>
      <text text-anchor="middle" y="4" fill="var(--ink)" font-size="12" font-weight="500">${label}</text></g></g>`;
  }
  if (printView?.exploded) {
    $("dims").innerHTML = "";
    return;
  }
  const bounds = printView || outline();
  const x = bounds.widthMM / 2,
    z = bounds.depthMM / 2;
  const points = [
    project(-x, z),
    project(x, z),
    project(x, -z),
    project(-x, -z),
  ];
  // Measure the two sides that face the viewer.
  const front = controls.getAzimuthalAngle();
  const i = Math.cos(front) >= 0 ? 0 : 2,
    j = Math.sin(front) >= 0 ? 1 : 3;
  $("dims").innerHTML =
    measure(points[i], points[i + 1], 2 * x) +
    measure(points[j], points[(j + 1) % 4], 2 * z);
}
// Fit the part into the view with room for the size lines.
function resize() {
  const w = viewer.clientWidth,
    h = viewer.clientHeight;
  if (!w || !h) return;
  const narrow = w < 520;
  const bounds = printView || outline();
  const span = Math.hypot(bounds.widthMM, bounds.depthMM);
  const flat = topView || bottomView;
  const horizontal = flat ? bounds.widthMM : span;
  const height = isBox ? previewHeight(box) : partHeight();
  const vertical = flat ? bounds.depthMM : span * 0.72 + height * 0.8;
  const offset = (height / 2) * Math.sin(controls.getPolarAngle());
  const unit = Math.max(
    horizontal / Math.max(80, w - (narrow ? 112 : 155)),
    vertical / Math.max(80, h - (narrow ? 132 : flat ? 206 : 160)),
  );
  Object.assign(camera, {
    left: (-w * unit) / 2,
    right: (w * unit) / 2,
    top: (h * unit) / 2 + offset,
    bottom: (-h * unit) / 2 + offset,
  });
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  render();
}
// Center the view. `top` picks the view from above or the angled one.
function fit(top) {
  const direction = camera.position.clone().sub(controls.target);
  camera.zoom = 1;
  controls.target.set(0, 0, 0);
  if (top === undefined) camera.position.copy(direction).setLength(760);
  else camera.position.set(...(top ? [0, 700, 0.001] : [340, 495, 515]));
  if (printView)
    camera.position.setLength(
      Math.max(760, printView.widthMM, printView.depthMM),
    );
  controls.update();
  resize();
}
controls.addEventListener("change", () => {
  const wasFlat = topView || bottomView;
  topView = controls.getPolarAngle() < 0.001;
  bottomView = controls.getPolarAngle() > Math.PI - 0.001;
  if (wasFlat !== (topView || bottomView) || isBox || isRiser || isCut)
    resize();
  $("underside").setAttribute(
    "aria-pressed",
    controls.getPolarAngle() > Math.PI / 2,
  );
  select("views", bottomView ? -1 : +topView);
  render();
});
$("underside").onclick = () => {
  const sign = controls.getPolarAngle() > Math.PI / 2 ? 1 : -1;
  camera.position.set(0, sign * 760, 0.001).add(controls.target);
  fit();
};
[...$("views").children].forEach((b, i) => (b.onclick = () => fit(!!i)));
[...$("zoom").children].forEach(
  (b, i) =>
    (b.onclick = () => {
      if (i === 2) return fit();
      camera.zoom = T.MathUtils.clamp(
        camera.zoom * (i === 1 ? 0.8 : 1.25),
        controls.minZoom,
        controls.maxZoom,
      );
      camera.updateProjectionMatrix();
      render();
    }),
);
$("measure").onclick = () => {
  const show = $("dims").style.display === "none";
  $("dims").style.display = show ? "" : "none";
  $("measure").setAttribute("aria-pressed", show);
  render();
};

const syncBox = boxInputs(box, updateBox, units);
// Show the size of a box or riser, then its shape once it is ready.
function updateSolid(design, build, error) {
  const token = ++generation;
  clearTimeout(pending);
  const { pitch } = project;
  const widthMM = design.width * pitch - 0.5,
    depthMM = design.depth * pitch - 0.5;
  plate = { widthMM, depthMM };
  $("footprint").textContent = widthMM + " × " + depthMM + " mm";
  error.textContent = "";
  $("next").disabled = $("steps").children[1].disabled = true;
  pending = setTimeout(async () => {
    try {
      const geo = await build({ ...design });
      if (token !== generation) return geo.dispose();
      model.geometry.dispose();
      model.geometry = geo;
      $("next").disabled = $("steps").children[1].disabled = false;
      resize();
    } catch (e) {
      if (token === generation) error.textContent = e.message;
    }
  }, 90);
}
function updateBox() {
  $("cells").textContent =
    +(box.tilt?.depth ?? box.bodyMM - feetHeight - box.floor).toFixed(2) +
    " mm";

  $("cellSize").textContent = project.pitch + " mm per cell";
  $("compartmentSize").textContent = compartmentSize(box);
  const notches = notchSize(box);
  $("notchSize").textContent = notches.size;
  $("notchNote").textContent = notches.note;
  showNotes("Box", box);
  updateSolid(box, editorGeometry, $("boxError"));
}
const syncRiser = riserInputs(riser, updateRiser, units);
function updateRiser() {
  $("cells").textContent = riser.bodyMM + " mm";
  $("riserCellSize").textContent = project.pitch + " mm per cell";
  showNotes("Riser", riser);
  updateSolid(riser, riserGeometry, $("riserError"));
}

const showPlateNotes = () =>
  showNotes("Baseplate", { walls, magnets, color: $("plateColor").value });
// Redraw the baseplate and its panel. `editing` is the field being typed in,
// which is left alone.
function update(editing) {
  const { pitch } = project;
  plate = plateLayout({ dimensions, custom, halfCells, alignX, alignY, pitch });
  const size = [plate.widthMM, plate.depthMM];
  const { width, depth, left, right, back, front } = plate;
  model.geometry.dispose();
  model.geometry = plateModel(plate, { style, magnets, walls });
  modelHeight = walls
    ? trayTop(walls) + plateBase(style, magnetHole(magnets))
    : 0;
  const outer = outline();
  $("footprint").textContent =
    display(outer.widthMM) + " × " + lengthLabel(outer.depthMM);
  $("cells").textContent = width * depth;
  $("unitRow").hidden = $("alignment").hidden = !custom;
  $("pitch").textContent = lengthLabel(pitch) + " per cell";
  $("fitSize").textContent = width + " × " + depth + " cells";
  $("padding").innerHTML = `
    <div>X padding <b>Left ${lengthLabel(left)} · Right ${lengthLabel(right)}</b></div>
    <div>Y padding <b>Back ${lengthLabel(back)} · Front ${lengthLabel(front)}</b></div>`;
  $("description").textContent = {
    solid: "Closed bottom beneath every grid cell.",
    lightweight: "Open frame for lower filament use.",
    ultralight:
      "A shallow 2.2 mm rim saves filament but gives bins less side support.",
  }[style];
  for (const button of $("styles").children) {
    button.setAttribute("aria-pressed", button.dataset.style === style);
    // An Ultralight floor would sag under the boxes.
    button.disabled = !!walls && button.dataset.style === "ultralight";
  }
  syncWalls();
  syncMagnets();
  showPlateNotes();
  select("mode", +custom);
  $("plateHalves").checked = halfCells;
  const room =
    custom && [left + right, back + front].some((mm) => mm >= pitch / 2);
  $("plateHalvesNote").hidden = !halfCells && !room;
  $("plateHalvesNote").textContent = halfCells
    ? "Half cells sit along the right and front. Only boxes with Half-cell sizes fit in them."
    : "The leftover space has room for half cells, for half-size boxes.";
  select("alignX", alignX);
  select("alignY", alignY);

  document.querySelectorAll("#sizes input").forEach((input, i) => {
    input.min = custom ? display(pitch) : 1;
    input.max = custom ? display(longest(pitch)) : halfCells ? 12.5 : 12;
    input.step = custom ? "any" : halfCells ? 0.5 : 1;
    input.labels[0].textContent =
      (i ? "Depth (Y)" : "Width (X)") + (custom ? " · " + unit() : "");
    if (editing !== input)
      input.value = custom
        ? display(size[i])
        : cellsIn(size[i], pitch, halfCells);
    input.previousElementSibling.disabled = size[i] <= pitch;
    input.nextElementSibling.disabled =
      size[i] >= (custom ? longest(pitch) : +input.max * pitch);
  });
  resize();
}
for (const id of ["mode", "alignX", "alignY"]) {
  [...$(id).children].forEach((button, i) => {
    button.onclick = () => {
      if (id === "mode") custom = !!i;
      if (id === "alignX") alignX = i;
      if (id === "alignY") alignY = i;
      update();
    };
  });
}
const unitCells = () => (halfCells ? 0.5 : 1);
$("plateHalves").onchange = () => {
  halfCells = $("plateHalves").checked;
  update();
};
["Width (X)", "Depth (Y)"].forEach((name, i) => {
  const div = document.createElement("div");
  div.innerHTML = `<label for="size${i}">${name}</label><div class="step"><button aria-label="Decrease ${name}">−</button><input id="size${i}" type="number"><button aria-label="Increase ${name}">+</button></div>`;
  $("sizes").append(div);
  const input = div.querySelector("input");
  function setMM(mm, editing) {
    const { pitch } = project;
    const max = custom ? longest(pitch) : (halfCells ? 12.5 : 12) * pitch;
    dimensions[i] = Math.round(T.MathUtils.clamp(mm, pitch, max) * 1000) / 1000;
    update(editing);
  }
  function commit(editing) {
    const n = input.valueAsNumber;
    if (!Number.isFinite(n)) return update();
    const cells = Math.round(n / unitCells()) * unitCells();
    setMM(custom ? n * units[unit()].scale : cells * project.pitch, editing);
  }
  function step(direction) {
    const { step, scale } = units[unit()];
    const { pitch } = project;
    const current = custom
      ? dimensions[i]
      : cellsIn(dimensions[i], pitch, halfCells) * pitch;
    setMM(current + direction * (custom ? step * scale : pitch * unitCells()));
  }
  input.oninput = () => {
    if (input.value && input.validity.valid) commit(input);
  };
  input.onblur = () => {
    if (!input.validity.valid) commit();
    else update();
  };
  input.onkeydown = (e) => {
    if (e.key === "Enter") input.blur();
    if (e.key === "ArrowUp" || e.key === "ArrowDown") {
      e.preventDefault();
      step(e.key === "ArrowUp" ? 1 : -1);
    }
  };
  input.previousElementSibling.onclick = () => step(-1);
  input.nextElementSibling.onclick = () => step(1);
});
[...$("styles").children].forEach(
  (b) =>
    (b.onclick = () => {
      style = b.dataset.style;
      update();
    }),
);
const syncWalls = wallInputs($("plateWalls"), {
  read: () => ({ walls, style }),
  write(value) {
    // A tray starts with the stiffest floor.
    if (value && !walls) style = "solid";
    walls = value;
    update();
    resize();
  },
  size: () => [plate.widthMM, plate.depthMM],
});
const syncMagnets = magnetInputs($("plateMagnets"), {
  read: () => magnets,
  write(value) {
    magnets = value;
    ownMagnets = differs(value);
    update();
  },
  own: () => ownMagnets,
  style: () => style,
});
const syncPlateColor = filamentPicker($("plateColor"), (hex) => {
  model.material.color.set(hex);
  showPlateNotes();
  render();
});
let library;
const cuts = cutEditor(units, (layout, config) => {
  if (!isCut) return;
  library?.changed();
  const token = ++generation;
  clearTimeout(pending);
  $("next").disabled = $("steps").children[1].disabled = true;
  $("footprint").textContent = $("cells").textContent = "—";
  if (!layout) return;
  const { widthMM, depthMM, height, lip } = layout;
  plate = { widthMM, depthMM };
  modelHeight =
    height +
    (lip
      ? lipHeight
      : config.labels.some((label) => label.style === "extruded")
        ? 0.6
        : 0);
  $("footprint").textContent =
    +widthMM.toFixed(2) + " × " + +depthMM.toFixed(2) + " mm";
  $("cells").textContent = +modelHeight.toFixed(2) + " mm";
  pending = setTimeout(async () => {
    try {
      const geo = await cutGeometry(config);
      if (token !== generation) return geo.dispose();
      model.geometry.dispose();
      model.geometry = geo;
      $("next").disabled = $("steps").children[1].disabled = false;
      resize();
    } catch (error) {
      if (token === generation) $("cutError").textContent = error.message;
    }
  }, 90);
});
$("reset").onclick = () => {
  if (isCut) {
    cuts.reset();
    fit(false);
    return;
  }
  if (isBox) {
    // A sloped holder stays one. Only its colors and magnets reset.
    const { tilt, width, depth, bodyMM } = box;
    const shape = tilt ? { tilt, width, depth, bodyMM } : {};
    Object.assign(box, fresh("Box", { ...defaultBox, ...shape }));
    syncBox();
    model.material.color.set(0xffffff);
    updateBox();
    fit(false);
    return;
  }
  if (isRiser) {
    Object.assign(riser, fresh("Riser", defaultRiser));
    syncRiser();
    updateRiser();
    fit(false);
    return;
  }
  dimensions[0] = 5 * project.pitch;
  dimensions[1] = 4 * project.pitch;
  custom = halfCells = false;
  $("unit").value = "mm";
  alignX = alignY = 1;
  style = "lightweight";
  walls = null;
  magnets = structuredClone(project.magnets);
  ownMagnets = false;
  $("dims").style.display = "";
  $("measure").setAttribute("aria-pressed", true);
  syncPlateColor(pla["Cobalt Blue"]);
  model.material.color.set($("plateColor").value);
  update();
  fit(false);
};
$("reset").click();
new ResizeObserver(resize).observe(viewer);

// Print setup asks for the open part each time, because it can change in
// between.
setupPrint(
  scene,
  model,
  () =>
    isCut
      ? { type: "cutout", cutout: cuts.config, plate }
      : isBox
        ? { type: "box", box, plate }
        : isRiser
          ? { type: "riser", riser, plate }
          : { plate, style, magnets, walls },
  (widthMM, depthMM, exploded) => {
    cuts.view();
    printView = widthMM ? { widthMM, depthMM, exploded } : null;
    $("measure").hidden = !!exploded;
    fit();
  },
);

// Switch to the editor for this type of part.
function showPart(type, in3d) {
  generation++;
  clearTimeout(pending);
  isBox = type === "Box";
  isRiser = type === "Riser";
  isCut = type === "Cutout";
  for (const id of ["cutError", "boxError", "riserError"])
    $(id).textContent = "";
  for (const group of document.querySelectorAll("#design > [data-part]"))
    group.hidden = group.dataset.part !== type;
  const isPlate = type === "Baseplate";
  modelHeight = 0;
  $("cellLabel").textContent = isCut
    ? "Overall height"
    : isBox
      ? "Inside depth"
      : isRiser
        ? "Lifts bins by"
        : "Grid cells";
  $("next").disabled = $("steps").children[1].disabled = false;
  model.material.flatShading = !isPlate;
  model.material.needsUpdate = true;
  if (!isPlate) model.material.color.set(0xffffff);
  else model.material.color.set($("plateColor").value);
  editor.hidden = $("steps").hidden = false;
  $("design").scrollTop = 0;

  cuts.open(isCut, in3d);
  if (isCut) return fit(false);
  if (isBox) updateBox();
  else if (isRiser) updateRiser();
  else update();
  fit(false);
}
const activity = document.createElement("div");
activity.className = "workerActivity";
activity.hidden = true;
activity.innerHTML =
  '<span role="status"></span><button type="button">Cancel</button>';
activity.querySelector("button").onclick = () => cancelJob();
onBusy((message) => {
  if (message)
    (document.querySelector("dialog[open]") || document.body).append(activity);
  activity.querySelector("span").textContent = message;
  activity.hidden = !message;
});

const printerFields = [
  ...document.querySelectorAll("#printer input[id], #printer select[id]"),
].filter((field) => field.id !== "fitSheet");
// The open part as it is saved in a project.
function snapshot(name) {
  const print = Object.fromEntries(
    printerFields.map((field) => [
      field.id,
      field.type === "checkbox" ? field.checked : field.value,
    ]),
  );
  const design = isCut
    ? cuts.config
    : isBox
      ? box
      : isRiser
        ? riser
        : {
            dimensions,
            custom,
            ...(halfCells ? { halfCells } : {}),
            alignX,
            alignY,
            style,
            magnets,
            walls,
            ownMagnets,
            ...(project.pitch === standard ? {} : { pitch: project.pitch }),
            color: $("plateColor").value,
          };
  return {
    version: 1,
    type: isCut ? "Cutout" : isBox ? "Box" : isRiser ? "Riser" : "Baseplate",
    name,
    design,
    print,
    unit: $(
      isCut
        ? "cutHeightUnit"
        : isBox
          ? "heightUnit"
          : isRiser
            ? "riserUnit"
            : "unit",
    ).value,
  };
}
function restorePrint(print) {
  for (const field of printerFields) {
    const value = print[field.id];
    if (field.type === "checkbox") field.checked = value === true;
    else if (typeof value === "string") field.value = value;
  }
}
const defaultPrint = snapshot("").print;
// Open a saved part, or a new one if it has no design yet. Without a part,
// close the editor.
function restore(part, in3d) {
  generation++;
  clearTimeout(pending);
  $("steps").firstElementChild.click();
  cuts.open(false);
  if (!part) {
    editor.hidden = $("steps").hidden = true;
    return;
  }
  const { type, design, unit, print } = part;
  restorePrint(print ?? defaultPrint);
  if (type === "Cutout") cuts.reset(design, unit);
  else if (type === "Box") {
    Object.assign(
      box,
      design ? { ...defaultBox, ...design } : fresh("Box", defaultBox),
    );
    syncBox(unit);
  } else if (type === "Riser") {
    Object.assign(
      riser,
      design ? { ...defaultRiser, ...design } : fresh("Riser", defaultRiser),
    );
    syncRiser(unit);
  } else {
    dimensions.splice(
      0,
      2,
      ...(design?.dimensions ?? [5 * project.pitch, 4 * project.pitch]),
    );
    custom = design?.custom ?? false;
    halfCells = design?.halfCells ?? false;
    alignX = design?.alignX ?? 1;
    alignY = design?.alignY ?? 1;
    style = design?.style ?? "lightweight";
    walls = design?.walls ?? null;
    magnets = design
      ? (design.magnets ?? null)
      : structuredClone(project.magnets);
    ownMagnets = !!design && ownsMagnets(design);
    $("unit").value = unit ?? "mm";
    syncPlateColor(design?.color ?? pla["Cobalt Blue"]);
  }
  showPart(type, in3d);
}
library = projects(snapshot, restore);
adaptPage();
addTips();
keepFocus();
explainCorrections();
// Any use of the panels may have changed the part. projects.js compares it and
// saves it if it did.
for (const event of ["input", "change", "click", "focusout"])
  document.addEventListener(event, (e) => {
    if (
      !editor.hidden &&
      !e.target.closest("#library") &&
      (e.target.closest("aside") || e.target.closest("#filamentPalette"))
    )
      library.changed();
  });
