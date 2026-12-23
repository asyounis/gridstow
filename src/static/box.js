// The box editor, and the 3D shape of boxes and risers for previews. The number
// and height fields here are shared with the riser and cutout editors.
import { lipHeight } from "./engine/grid.js";
import { job } from "./api.js";
import { filamentPicker } from "./filaments.js";
import { pictures } from "./engine/labelPictures.js";
import { gaps, lidOf, lidType, lidTypes } from "./engine/lid.js";
import { magnetInputs } from "./magnets.js";
import { current, differs, ownsMagnets } from "./projectSettings.js";
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { geometry } from "./print.js";
import { notch, notchesOf } from "./engine/notch.js";
import { boxSlot, compartment, pitchOf } from "./engine/plan.js";

// How far the editor lifts the lid, so the inside of the box stays visible.
const lift = 25;

const lidNotes = {
  flat: "Lifts off. Lift it by the groove around the edge.",
  stack: "Drops into the stacking lip and has a lip of its own on top.",
  snap: "Clicks onto the left and right sides.",
  hinged:
    "Turns on a piece of 1.75 mm filament, pushed in from the side. Cut it to the width of the box.",
  latch:
    "Turns on a piece of 1.75 mm filament and clicks shut at the front. Pull the bottom of the tab to open it.",
};
// Plan a box or riser for a preview, which has no printer constraint. Print
// setup checks the selected bed.
export const previewPlan = (type, design, channel) =>
  job(
    "plan",
    {
      type,
      [type]: design,
      bedX: 12 * pitchOf(design),
      bedY: 12 * pitchOf(design),
      margin: 0,
      rotate: false,
    },
    channel,
  );
// Models have their origin at a corner. Previews turn around the center.
export const centered = (geo, design) =>
  geo.translate(
    -(design.width * pitchOf(design) - 0.5) / 2,
    0,
    (design.depth * pitchOf(design) - 0.5) / 2,
  );
// Layouts show the lid in place. The editor raises it by `lift`.
export async function boxGeometry(box, channel = "box", raise = 0) {
  const result = await previewPlan("box", box, channel);
  let geo = geometry(result.meshes.box, box, result.holeZ);
  if (result.lid) {
    const { base, rise, flip } = result.lid;
    const cover = geometry(result.meshes.lid, box);
    // Undo the turn that puts a flat lid upside down on the print bed.
    if (flip)
      cover
        .rotateX(Math.PI)
        .translate(0, rise - base, -(box.depth * pitchOf(box) - 0.5));
    cover.translate(0, box.bodyMM + base + raise, 0);
    const parts = [geo, cover];
    geo = mergeGeometries(parts);
    parts.forEach((part) => part.dispose());
  }
  return centered(geo, box);
}

// Height including the lip.
export const overall = (box) =>
  +(box.bodyMM + (box.stackable ? lipHeight : 0)).toFixed(3);

// Height of the design preview, including a raised lid.
export const previewHeight = (box) => {
  const lid = lidOf(box);
  if (!lid) return overall(box);
  return box.bodyMM + lid.rise + (lid.type === "stack" ? lipHeight : 0) + lift;
};
export const editorGeometry = (box) => boxGeometry(box, "box", lift);

export const compartmentSize = (box) =>
  (box.diagonal ? [boxSlot(box)] : compartment(box))
    .map((mm) => +Math.max(0, mm).toFixed(1))
    .join(" × ") + (box.diagonal ? " mm wide" : " mm each");

// The size finger cutouts come out at, and why it differs from the one asked.
export function notchSize(box) {
  let notches = [];
  try {
    notches = notchesOf(box);
  } catch {
    // The editor shows the problem.
  }
  if (!notches.length) return { size: "", note: "" };
  const width = Math.min(...notches.map((n) => n.width)),
    { depth } = notches[0];
  const limits = [
    width < box.notchWidth && "Narrowed to fit the compartments.",
    depth < box.notchDepth && "Kept 3 mm above the floor.",
  ];
  return {
    size: +width.toFixed(1) + " × " + +depth.toFixed(1) + " mm",
    note: limits.filter(Boolean).join(" "),
  };
}

// The height field with its unit and lip switch. In millimeters it shows the
// height with the lip, and in U without it, as Gridfinity counts.
export function heightInputs(
  box,
  update,
  units,
  { height, unit, readout, note, stackable, onSync = () => {} },
) {
  const minimum = () => (box.insert ? 1 : 14);
  const scale = () => (unit.value === "U" ? 7 : units[unit.value].scale);
  const lip = () => (unit.value !== "U" && box.stackable ? lipHeight : 0);
  const displayed = (mm) => +((mm + lip()) / scale()).toFixed(6);
  function syncHeight(editing = false) {
    onSync();
    height.min = displayed(minimum());
    height.max = displayed(168);
    height.title = "Range " + height.min + "–" + height.max + " " + unit.value;
    if (!editing) height.value = displayed(box.bodyMM);
    height.previousElementSibling.disabled = box.bodyMM <= minimum();
    height.nextElementSibling.disabled = box.bodyMM >= 168;
    const extra = box.stackable ? 0 : (box.relief ?? 0);
    readout.textContent = +(overall(box) + extra).toFixed(3) + " mm overall";
    note.textContent = box.insert
      ? "Insert height excludes feet and lip."
      : unit.value === "U"
        ? box.stackable
          ? "7 mm per U, plus a 3.8 mm lip."
          : "7 mm per U, including the feet."
        : box.stackable
          ? "Overall height includes the 3.8 mm lip."
          : "Overall height includes the feet.";
    if (extra)
      note.textContent = "Extruded labels add 0.6 mm to the entered height.";
  }
  // Cutouts follow the project through their automatic height instead.
  function own() {
    if ("ownHeight" in box) box.ownHeight = box.bodyMM !== current.height;
  }
  function setBody(mm, editing = false) {
    const before = box.bodyMM;
    box.bodyMM = +T.MathUtils.clamp(mm, minimum(), 168).toFixed(3);
    own();
    syncHeight(editing);
    if (before !== box.bodyMM) update();
  }
  function step(sign) {
    const amount = unit.value === "U" ? 7 : units[unit.value].step * scale();
    setBody(box.bodyMM + sign * amount);
  }
  height.oninput = () => {
    if (height.value && height.validity.valid)
      setBody(height.valueAsNumber * scale() - lip(), true);
  };
  height.onblur = () => {
    if (height.value && !height.validity.valid)
      setBody(height.valueAsNumber * scale() - lip());
    else syncHeight();
  };
  height.onkeydown = (e) => {
    if (e.key === "Enter") height.blur();
    if (["ArrowUp", "ArrowDown"].includes(e.key)) {
      e.preventDefault();
      step(e.key === "ArrowUp" ? 1 : -1);
    }
  };
  height.previousElementSibling.onclick = () => step(-1);
  height.nextElementSibling.onclick = () => step(1);
  unit.onchange = () => syncHeight();
  stackable.onchange = () => {
    const total = overall(box);
    box.stackable = stackable.checked;
    // A box that follows the project keeps the project's height below the lip.
    if (unit.value !== "U" && !(box.ownHeight === false && current.height)) {
      box.bodyMM = +T.MathUtils.clamp(total - lip(), minimum(), 168).toFixed(3);
      own();
    }
    syncHeight();
    update();
  };
  return syncHeight;
}

const limits = ({ min, max }) => [min, max];
// Number fields with − and + buttons, for values of a box or riser. Returns
// functions that show the current values.
export function numberInputs(prefix, box, update, rows) {
  const controls = [];
  for (const [id, key, label, low, max, fine] of rows) {
    const div = document.createElement("div");
    div.innerHTML = `<label for="${prefix}-${key}">${label}</label><div class="step"><button aria-label="Decrease ${label}">−</button><input id="${prefix}-${key}" type="number" max="${max}"><button aria-label="Increase ${label}">+</button></div>`;
    document.getElementById(id).append(div);
    const input = div.querySelector("input");
    // Sizes count whole cells until the box uses half cells.
    const whole = () => id === "boxSize" && !box.halfCells;
    const step = () => (whole() ? 1 : fine);
    const min = () => (whole() ? 1 : low);
    const sync = (editing = false) => {
      input.min = min();
      input.step = step();
      if (!editing) input.value = box[key];
      input.previousElementSibling.disabled = box[key] <= min();
      input.nextElementSibling.disabled = box[key] >= max;
    };
    controls.push(sync);
    function change(n) {
      const value =
        Math.round(T.MathUtils.clamp(n, min(), max) / step()) * step();
      const before = box[key];
      box[key] = +value.toFixed(1);
      sync();
      if (box[key] !== before) update();
    }
    input.previousElementSibling.onclick = () => change(box[key] - step());
    input.nextElementSibling.onclick = () => change(box[key] + step());
    input.oninput = () => {
      if (input.value && input.validity.valid) {
        box[key] = input.valueAsNumber;
        sync(true);
        update();
      }
    };
    input.onblur = () => (input.value ? change(input.valueAsNumber) : sync());
    input.onkeydown = (e) => {
      if (e.key === "Enter") input.blur();
    };
    sync();
  }
  return controls;
}

export function boxInputs(box, update, units) {
  const controls = numberInputs("box", box, update, [
    ["boxSize", "width", "Width (X)", 0.5, 12, 0.5],
    ["boxSize", "depth", "Depth (Y)", 0.5, 12, 0.5],
    ["boxThickness", "wall", "Wall", 0.8, 3, 0.1],
    ["boxThickness", "floor", "Floor", 0.8, 3, 0.1],
    ["boxCompartments", "columns", "Columns (X)", 1, 12, 1],
    ["boxCompartments", "rows", "Rows (Y)", 1, 12, 1],
    ["boxSlots", "slots", "Compartments", 2, 12, 1],
    ["boxSlots", "angle", "Angle (°)", 15, 75, 5],
    ["notchOptions", "notchWidth", "Width (mm)", ...limits(notch.width), 1],
    ["notchOptions", "notchDepth", "Depth (mm)", ...limits(notch.depth), 1],
  ]);
  const $ = (id) => document.getElementById(id);
  $("halfCells").onchange = () => {
    box.halfCells = $("halfCells").checked;
    if (!box.halfCells)
      for (const key of ["width", "depth"]) box[key] = Math.ceil(box[key]);
    controls.forEach((sync) => sync());
    update();
  };
  const unit = $("heightUnit");
  const syncHeight = heightInputs(box, update, units, {
    height: $("box-height"),
    unit,
    readout: $("heightReadout"),
    note: $("heightNote"),
    stackable: $("stackable"),
    onSync() {
      syncBand();
      syncLid();
      const set = current.height != null;
      $("followHeight").hidden = !set || box.ownHeight === false;
      $("followsHeight").hidden = !set || box.ownHeight !== false;
    },
  });
  $("followHeight").onclick = () => {
    box.ownHeight = false;
    box.freeMM ??= box.bodyMM;
    box.bodyMM = current.height;
    syncHeight();
    update();
    $("box-height").focus();
  };
  // Remember the choice while the lid is switched off.
  let lastLid;
  $("lidType").append(
    ...Object.entries(lidTypes).map(([key, name]) => new Option(name, key)),
  );
  const syncLid = () => {
    const { lid, stackable } = box;
    $("lidToggle").checked = !!lid;
    $("lidOptions").hidden = !lid;
    if (!lid) return;
    lastLid = lid;
    $("lidType").value = lid.type;
    // Don't replace a partially typed number.
    if (document.activeElement !== $("lidGap")) $("lidGap").value = lid.gap;
    $("lidNote").textContent =
      (lidType(box) === lid.type
        ? lidNotes[lid.type]
        : stackable
          ? "This lid needs a box without a stacking lip. You get a flat lid until you turn the lip off."
          : "This lid needs a box with a stacking lip. You get a flat lid until you turn the lip on.") +
      ` Adds ${lidOf(box).rise} mm to the height.`;
  };
  function changeLid(lid) {
    box.lid = lid;
    syncLid();
    update();
  }
  $("lidToggle").onchange = (e) =>
    changeLid(
      e.target.checked
        ? (lastLid ?? { type: "flat", gap: gaps.standard })
        : null,
    );
  $("lidType").onchange = (e) =>
    changeLid({ ...box.lid, type: e.target.value });
  Object.assign($("lidGap"), { min: gaps.min, max: gaps.max });
  $("lidGap").oninput = () => {
    if ($("lidGap").validity.valid)
      changeLid({ ...box.lid, gap: $("lidGap").valueAsNumber });
  };
  $("lidGap").onblur = () => ($("lidGap").value = box.lid?.gap ?? "");
  function syncDividers() {
    $("boxCompartments").hidden = box.diagonal;
    $("diagonalOptions").hidden = !box.diagonal;
    for (const button of $("dividerStyle").children)
      button.setAttribute(
        "aria-pressed",
        (button.dataset.style === "diagonal") === box.diagonal,
      );
    for (const button of $("dividerLean").children)
      button.setAttribute("aria-pressed", button.dataset.lean === box.lean);
  }
  controls.push(syncDividers);
  controls.push(() => {
    $("boxShape").hidden = $("boxDetails").hidden = !!box.tilt;
    $("tiltNote").hidden = !box.tilt;
  });
  function syncNotches() {
    $("notchOptions").hidden = !box.notchSides.length;
    for (const button of $("notchSides").children)
      button.setAttribute(
        "aria-pressed",
        box.notchSides.includes(button.dataset.side),
      );
  }
  controls.push(syncNotches);
  for (const button of $("notchSides").children)
    button.onclick = () => {
      const { side } = button.dataset,
        on = box.notchSides.includes(side);
      box.notchSides = notch.sides.filter((name) =>
        name === side ? !on : box.notchSides.includes(name),
      );
      syncNotches();
      update();
    };
  for (const button of $("dividerStyle").children)
    button.onclick = () => {
      box.diagonal = button.dataset.style === "diagonal";
      syncDividers();
      update();
    };
  for (const button of $("dividerLean").children)
    button.onclick = () => {
      box.lean = button.dataset.lean;
      syncDividers();
      update();
    };
  $("scoop").onchange = () => {
    box.scoop = $("scoop").checked;
    update();
  };
  function syncLabel() {
    const enabled = $("labelToggle").checked;
    $("labelOptions").hidden = !enabled;
    $("lettering").hidden = box.labelMode === "blank";
    $("textSwatch").hidden = box.tilt
      ? !box.tilt.rows.flat().some((hole) => hole.text)
      : !enabled || $("lettering").hidden;
    for (const button of $("labelMode").children)
      button.setAttribute(
        "aria-pressed",
        button.dataset.mode === box.labelMode,
      );
    // Keep the draft in the input when switching to a blank shelf.
    box.label = enabled
      ? $("lettering").hidden
        ? ""
        : $("labelText").value
      : null;
  }
  function changeLabel() {
    syncLabel();
    update();
  }
  $("labelToggle").onchange = changeLabel;
  $("labelText").oninput = changeLabel;
  $("labelPicture").append(
    ...Object.entries(pictures).map(([key, { name }]) => new Option(name, key)),
  );
  $("labelPicture").onchange = (e) => {
    box.picture = e.target.value || null;
    update();
  };
  for (const button of $("labelMode").children) {
    button.onclick = () => {
      box.labelMode = button.dataset.mode;
      changeLabel();
    };
  }
  const colorKeys = ["bodyColor", "bandColor", "textColor"];
  for (const key of colorKeys) {
    const sync = filamentPicker($(key), (hex) => {
      box[key] = hex;
      update();
    });
    controls.push(() => sync(box[key]));
  }
  controls.push(
    magnetInputs($("boxMagnets"), {
      read: () => box.magnets,
      write(magnets) {
        box.magnets = magnets;
        box.ownMagnets = differs(magnets);
        update();
      },
      own: () => ownsMagnets(box),
    }),
  );
  function syncBand() {
    const enabled = $("bandEnabled").checked;
    $("bandOptions").hidden = !enabled;
    const input = $("bandHeight");
    input.max = +(overall(box) - 0.2).toFixed(3);
    if (input.value && input.valueAsNumber > +input.max)
      input.value = input.max;
    box.bandMM = enabled ? Math.max(0.2, input.valueAsNumber || 0.2) : 0;
  }
  $("bandEnabled").onchange = $("bandHeight").oninput = () => {
    syncBand();
    update();
  };
  $("bandHeight").onblur = () => {
    $("bandHeight").value = box.bandMM || 3;
  };
  function reset(savedUnit = "U") {
    controls.forEach((sync) => sync());
    unit.value = savedUnit;
    $("halfCells").checked = box.halfCells;
    $("bandEnabled").checked = !!box.bandMM;
    $("bandHeight").value = box.bandMM || 3;
    $("stackable").checked = box.stackable;
    $("scoop").checked = box.scoop;
    $("labelToggle").checked = box.label !== null;
    $("labelText").value = box.label ?? "";
    $("labelPicture").value = box.picture ?? "";
    syncLabel();
    lastLid = undefined;
    syncHeight();
  }
  reset();
  return reset;
}
