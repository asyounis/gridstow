// The cutout editor: a tray with pockets for real objects. This file has the
// photo import, the 2D board where objects are dragged and turned, and the
// panel beside it.
//
// The worker lays out the tray after every change (engine/layout.js) and sends
// back where each object goes. The board shows that answer. Three things keep
// fast editing and slow answers apart:
//
// `revision` counts changes. An answer to an older one is dropped.
//
// `pending` is an arrangement that was asked for and not applied yet. If
// another change overtakes the answer, the next request asks for it again.
//
// `fresh` is a shape that was just added and is still being sized. Until
// something else is done, it looks for a new free place every time its size
// changes.
import { lipHeight } from "./engine/grid.js";
import {
  arrowMove,
  clampPoint,
  cornerText,
  layoutText,
  recoverFocus,
} from "./access.js";
import { job } from "./api.js";
import { filamentPicker, pla } from "./filaments.js";
import { defaultCutout, pocket } from "./defaults.js";
import { labelEditor } from "./cutLabels.js";
import { heightInputs } from "./box.js";
import { geometry } from "./print.js";
import { magnified, nearestPoint, touch } from "./touch.js";
import { pitchOf } from "./engine/plan.js";
import { showNotes } from "./foldNotes.js";
import { magnetInputs } from "./magnets.js";
import {
  current as project,
  differs,
  fresh as freshDesign,
  keptHeight,
  ownsMagnets,
} from "./projectSettings.js";
import { stlImporter } from "./stl.js";
import {
  duplicate,
  group,
  groupOf,
  isGroup,
  middle,
  tidy,
  toggle,
  ungroup,
  without,
} from "./groups.js";
import { carry, hasLength, hole, resize, shapes, size } from "./shapes.js";

const $ = (id) => document.getElementById(id);

// The tray as a 3D shape, centered for previews.
export async function cutGeometry(cutout, channel = "cutout") {
  const result = await job(
    "plan",
    {
      type: "cutout",
      cutout,
      bedX: 12 * pitchOf(cutout),
      bedY: 12 * pitchOf(cutout),
      margin: 0,
      rotate: false,
    },
    channel,
  );
  const {
    size: [w, h],
  } = result.pieces[0];
  return geometry(result.meshes.cutout, true, result.holeZ).translate(
    -w / 2,
    0,
    h / 2,
  );
}
// Where the pointer is, in the millimeters of a drawing.
function local(svg, e) {
  return new DOMPoint(e.clientX, e.clientY).matrixTransform(
    svg.getScreenCTM().inverse(),
  );
}

// Open a photo and shrink it to at most 3200 pixels per side.
async function photoCanvas(source) {
  // Some pickers transcode a HEIC to JPEG but preserve its name. Others
  // supply the original HEIF bytes with an empty or misleading MIME type.
  const header = await source.slice(0, 64).text();
  const heif =
    header.slice(4, 8) === "ftyp" &&
    (/he[iv][cxsm]|mif1|msf1/.test(header.slice(8)) ||
      /\.hei[cf]$/i.test(source.name) ||
      /^image\/hei[cf]/i.test(source.type));
  let blob = source;
  if (heif) {
    if (source.size > 40_000_000)
      throw Error("HEIC photos must be 40 MB or smaller.");
    blob = await job("heic", source);
  }
  const image = new Image();
  const url = URL.createObjectURL(blob);
  try {
    image.src = url;
    await image.decode();
    const scale = Math.min(
      1,
      3200 / Math.max(image.naturalWidth, image.naturalHeight),
    );
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(image.naturalWidth * scale);
    canvas.height = Math.round(image.naturalHeight * scale);
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    return canvas;
  } catch {
    throw Error(
      heif
        ? "The browser could not display the converted PNG. Try a fresh tab."
        : "Cannot open this photo. Choose a HEIC, JPEG or PNG file.",
    );
  } finally {
    URL.revokeObjectURL(url);
  }
}

// The window for tracing a photo. The user marks the corners of the paper,
// whose known size gives the scale.
function photos(add) {
  const dialog = $("calibrate"),
    svg = $("calImage"),
    file = $("photo");
  let photo,
    corners,
    drag,
    landscape = false;
  function paper() {
    const preset = $("paper").value;
    const values = preset
      ? preset.split(",")
      : [$("paperX").value, $("paperY").value];
    if (landscape && preset) values.reverse();
    [$("paperX").value, $("paperY").value] = values;
    $("paperX").readOnly = $("paperY").readOnly = !!preset;
  }
  $("paper").onchange = paper;
  $("swapPaper").onclick = () => {
    landscape = !landscape;
    if (!$("paper").value)
      [$("paperX").value, $("paperY").value] = [
        $("paperY").value,
        $("paperX").value,
      ];
    paper();
  };
  function draw() {
    svg.querySelector("polygon").setAttribute("points", corners.join(" "));
    const group = svg.querySelector("g");
    // Keep the same dots while moving them, so the focused one stays focused.
    if (!group.children.length)
      group.innerHTML = corners
        .map(
          (_, i) =>
            `<circle data-index="${i}" tabindex="0" role="button" aria-roledescription="movable corner"/>`,
        )
        .join("");
    const radius = 12 / svg.getScreenCTM().a;
    corners.forEach(([x, y], i) => {
      const dot = group.children[i];
      for (const [key, value] of Object.entries({ cx: x, cy: y, r: radius }))
        dot.setAttribute(key, value);
      dot.setAttribute("aria-label", cornerText(i, corners[i], photo.size));
    });
  }
  svg.onkeydown = (e) => {
    const move = arrowMove(e);
    const i = e.target.dataset.index;
    if (!move || i == null || !photo) return;
    e.preventDefault();
    const pixel = 1 / svg.getScreenCTM().a;
    corners[i] = clampPoint(
      corners[i].map((n, axis) => n + move[axis] * pixel),
      photo.size,
    );
    draw();
    $("cornerStatus").textContent = cornerText(i, corners[i], photo.size);
  };
  // A finger hides the corner it is moving, so show it enlarged in the half of
  // the window that the finger is not in.
  const zoom = $("cornerZoom");
  function magnify({ clientX }) {
    const diameter = zoom.clientWidth;
    const { a } = svg.getScreenCTM();
    const [x, y, size] = magnified(corners[drag.index], a, diameter);
    zoom.setAttribute("viewBox", [x, y, size, size].join(" "));
    zoom
      .querySelector("path")
      .setAttribute(
        "d",
        `M${x} ${y + size / 2}h${size}M${x + size / 2} ${y}v${size}`,
      );
    zoom.classList.toggle("right", clientX < innerWidth / 2);
  }
  svg.onpointerdown = (e) => {
    if (drag || !e.isPrimary || !photo) return;
    const { x, y } = local(svg, e);
    const reach = (e.pointerType === "mouse" ? 14 : 32) / svg.getScreenCTM().a;
    const index = nearestPoint([x, y], corners, reach);
    if (index < 0) return;
    // Keep the dot where it is until the pointer moves, even if it was grabbed
    // by its edge.
    const [cx, cy] = corners[index];
    drag = { index, id: e.pointerId, from: [cx, cy], offset: [cx - x, cy - y] };
    svg.setPointerCapture(e.pointerId);
    if (e.pointerType === "mouse") return;
    zoom.removeAttribute("hidden");
    magnify(e);
  };
  svg.onpointermove = (e) => {
    if (e.pointerId !== drag?.id) return;
    const { x, y } = local(svg, e);
    const [dx, dy] = drag.offset;
    corners[drag.index] = clampPoint([x + dx, y + dy], photo.size);
    draw();
    if (!zoom.hasAttribute("hidden")) magnify(e);
  };
  // The browser takes over when a second finger zooms the page.
  svg.onpointercancel = () => {
    if (!drag) return;
    corners[drag.index] = drag.from;
    draw();
  };
  svg.onlostpointercapture = () => {
    drag = null;
    zoom.setAttribute("hidden", "");
  };
  $("upload").onclick = $("startCut").onclick = () => file.click();
  $("cancelPhoto").onclick = () => dialog.close();
  dialog.onclose = () => {
    photo = null;
    for (const img of [svg, zoom].map((el) => el.querySelector("image")))
      img.removeAttribute("href");
  };
  file.onchange = async () => {
    const source = file.files[0];
    if (!source) return;
    file.value = "";
    try {
      const canvas = await photoCanvas(source);
      const { width: w, height: h } = canvas;
      const ctx = canvas.getContext("2d");
      const rgba = ctx.getImageData(0, 0, w, h).data,
        gray = new Uint8Array(w * h);
      // Tracing needs only brightness. Green counts double, as it does to the
      // eye.
      for (let i = 0; i < gray.length; i++)
        gray[i] = (rgba[4 * i] + 2 * rgba[4 * i + 1] + rgba[4 * i + 2]) / 4;
      photo = { size: [w, h], pixels: gray };
      const result = await job("capture", photo);
      corners = result.corners;
      const side = (a, b) =>
        Math.hypot(...corners[a].map((n, i) => n - corners[b][i]));
      landscape = side(0, 1) + side(2, 3) > side(1, 2) + side(3, 0);
      paper();
      svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
      const href = canvas.toDataURL("image/jpeg", 0.9);
      for (const img of [svg, zoom].map((el) => el.querySelector("image")))
        for (const [key, value] of Object.entries({
          href,
          width: w,
          height: h,
        }))
          img.setAttribute(key, value);
      $("photoStatus").textContent = result.manual
        ? "Paper not found. Set all four corners manually."
        : "";
      dialog.showModal();
      draw();
    } catch (error) {
      $("cutError").textContent = error.message;
    }
  };
  $("extract").onclick = async () => {
    const current = photo;
    $("extract").disabled = true;
    try {
      const result = await job("capture", {
        ...photo,
        corners,
        paper: [+$("paperX").value, +$("paperY").value],
      });
      if (current !== photo) return;
      add(result.shapes);
      dialog.close();
    } catch (error) {
      $("photoStatus").textContent = error.message;
    } finally {
      $("extract").disabled = false;
    }
  };
}

// Set up the editor. `change` is called with the finished layout, or with null
// while there is none.
export function cutEditor(units, change) {
  let config = defaultCutout(),
    selected = 0,
    showRing = false,
    // Every selected object, in order. The panel edits `selected` when it is
    // the only one.
    chosen = [0],
    // Whether a click adds to the selection, like holding Shift.
    selecting = false,
    layout,
    revision = 0,
    serial = 0,
    drag,
    preview = false,
    active = false,
    valid = false,
    // An arrangement still to be applied. Edits can supersede its first request.
    pending = false,
    // The shape just added by hand and the tray it was added to. It looks for
    // free space again while it is being sized.
    fresh;
  const board = $("layout"),
    current = () => config.items[selected];
  const height = { bodyMM: 14, stackable: false, insert: false };
  const unit = $("cutHeightUnit");
  for (const option of $("heightUnit").options)
    unit.append(option.cloneNode(true));
  const syncHeight = heightInputs(
    height,
    () => {
      if (config.lip !== $("cutLip").checked) {
        config.lip = $("cutLip").checked;
        if (!$("cutAuto").checked) config.bodyMM = height.bodyMM;
      } else {
        $("cutAuto").checked = false;
        config.bodyMM = height.bodyMM;
      }
      refresh();
    },
    units,
    {
      height: $("cutHeightValue"),
      unit,
      readout: $("cutHeightReadout"),
      note: $("cutHeightNote"),
      stackable: $("cutLip"),
    },
  );
  $("cutAuto").onchange = () => {
    if ($("cutAuto").checked) {
      delete config.bodyMM;
      if (project.height != null) config.baseMM = project.height;
    } else config.bodyMM = height.bodyMM;
    refresh();
  };
  const fields = [];
  let editTimer;
  // A change that is still being typed. Wait for a pause before laying it out.
  function edit() {
    ++revision;
    change(null);
    clearTimeout(editTimer);
    editTimer = setTimeout(() => refresh(), 180);
  }
  // A number field that updates the tray while typing.
  function liveNumber(input, read, write) {
    const sync = () => {
      const value = read();
      if (value != null) input.value = value;
    };
    // A pending layout response must not replace a partially typed decimal.
    fields.push(() => {
      if (document.activeElement !== input) sync();
    });
    input.oninput = () => {
      if (!input.validity.valid || read() == null) return;
      write(input.valueAsNumber);
      // Invalidate stale geometry immediately, but batch successive keystrokes.
      edit();
    };
    input.onblur = () => {
      sync();
      if (editTimer) refresh();
    };
    input.onkeydown = (e) => {
      if (e.key === "Enter") input.blur();
    };
  }
  // Add a labeled number field for one value of the selected object, or of the
  // whole tray with `global`.
  function field(group, key, label, min, max, global = false) {
    const wrapper = document.createElement("label");
    wrapper.textContent = label;
    const input = document.createElement("input");
    Object.assign(input, {
      type: "number",
      min,
      max,
      step: "any",
      required: true,
      id: "cut-" + key,
    });
    wrapper.append(input);
    $(group).append(wrapper);
    const source = () => (global ? config : current());
    liveNumber(
      input,
      () => source()?.[key],
      (value) => {
        if (key === "angle") {
          moveTo({ angle: value });
          pinLayout();
          previewMove();
        } else source()[key] = value;
      },
    );
  }
  field("cutNumbers", "depth", "Depth (mm)", 0.2, 160);
  field("cutNumbers", "gap", "Clearance (mm)", 0, 10);
  // Where the selection is. Several objects turn around their middle.
  function spot() {
    if (!current()) return;
    const { x, y, angle } = current();
    return chosen.length > 1
      ? { ...middle(config.items, chosen), angle }
      : { x, y, angle };
  }
  // Where a move of the selection takes each of its objects.
  function moved(next) {
    const from = spot(),
      to = { ...from, ...next };
    if (chosen.length < 2) return [[selected, to]];
    return chosen.map((i) => [i, carry(from, to, config.items[i])]);
  }
  function moveTo(next) {
    for (const [i, place] of moved(next)) Object.assign(config.items[i], place);
  }
  // The worker already rotated the polygons to the last confirmed angle.
  // Apply just the difference locally until the new layout arrives.
  function previewMove(next) {
    if (!layout) return;
    // The outline around overlapping objects no longer fits.
    for (const path of board.querySelectorAll(".joined")) path.remove();
    for (const [i, { x, y, angle }] of moved(next)) {
      const delta = angle - layout.positions[i].angle;
      board
        .querySelector(`g[data-index="${i}"]`)
        ?.setAttribute("transform", `translate(${x} ${y}) rotate(${delta})`);
      if (i === selected && showRing)
        $("turnHandle")?.setAttribute("transform", `rotate(${angle})`);
    }
  }
  const [width, length] = ["cutWidth", "cutLength"].map((id, axis) => {
    const label = document.createElement("label");
    const input = document.createElement("input");
    Object.assign(input, {
      id,
      type: "number",
      step: "any",
      min: 2,
      max: 700,
      required: true,
    });
    label.append(axis ? "Length (mm)" : "Width (mm)", input);
    $("cutNumbers").append(label);
    liveNumber(
      input,
      () => (current() ? +size(current().points)[axis].toFixed(2) : null),
      (value) => {
        const sides = size(current().points);
        sides[axis] = value;
        resize(current(), ...sides);
        refit();
      },
    );
    return input;
  });
  // Find a new place for the shape that is being sized.
  function refit() {
    if (current() !== fresh?.item) return;
    config.frame = fresh.frame;
    placeFrom(selected);
  }
  // Duplicates share their grid until one of them changes.
  for (const [key, label, min, max, step] of [
    ["wall", "Wall between (mm)", 0.8, 50, "any"],
    ["columns", "Columns", 1, 20, 1],
    ["rows", "Rows", 1, 20, 1],
  ]) {
    const wrapper = document.createElement("label");
    const input = document.createElement("input");
    Object.assign(input, {
      id: "hole-" + key,
      type: "number",
      min,
      max,
      step,
      required: true,
    });
    wrapper.append(label, input);
    $("holeFields").append(wrapper);
    liveNumber(
      input,
      () => current()?.grid?.[key],
      (value) => {
        current().grid = { ...current().grid, [key]: value };
        refit();
      },
    );
  }
  $("holeShape").append(
    ...["circle", "hexagon", "rectangle", "slot"].map(
      (key) => new Option(shapes[key].name, key),
    ),
  );
  $("holeShape").onchange = (e) => {
    const item = current(),
      [w, l] = size(item.points);
    const long = hasLength(item.shape) ? l : 2 * w;
    item.shape = e.target.value;
    item.points = hole(item.shape, w, long);
    refit();
    refresh();
  };
  // Commit positions when the field changes, not on every keystroke. A half
  // typed number would push the other objects around.
  function positionField(input, read, write) {
    const sync = () => {
      const value = read();
      input.value = value == null ? "" : +value.toFixed(2);
    };
    fields.push(() => {
      if (document.activeElement !== input) sync();
    });
    input.onchange = () => {
      if (!layout || !input.value || !input.validity.valid) return;
      write(input.valueAsNumber);
      pinLayout();
      refresh();
    };
    input.onblur = sync;
  }
  for (const [key, text] of [
    ["x", "From left (mm)"],
    ["y", "From top (mm)"],
  ]) {
    const label = document.createElement("label");
    const input = document.createElement("input");
    Object.assign(input, {
      id: "cut-" + key,
      type: "number",
      min: 0,
      max: 504,
      step: "any",
      title: "Position of the center of the object or group",
    });
    label.append(text, input);
    $("cutPosition").append(label);
    positionField(
      input,
      () => spot()?.[key],
      (value) => moveTo({ [key]: value }),
    );
  }
  field("cutPosition", "angle", "Rotation (°)", -360, 360);
  const rotation = $("cut-angle");
  field("fingerNumbers", "diameter", "Diameter (mm)", 4, 80);
  field("fingerNumbers", "fingerDepth", "Recess depth (mm)", 0.2, 160);
  field("fingerPosition", "fx", "Offset X (mm)", -500, 500);
  field("fingerPosition", "fy", "Offset Y (mm)", -500, 500);
  field("insertNumbers", "wall", "Box wall (mm)", 0.8, 3, true);
  field("insertNumbers", "fit", "Side gap (mm)", 0, 5, true);
  field("cutSettings", "floor", "Min. floor (mm)", 0.8, 10, true);
  field("cutSettings", "spacing", "Min. spacing (mm)", 0.5, 20, true);
  fields.push(
    magnetInputs($("cutMagnets"), {
      read: () => config.magnets,
      write(magnets) {
        config.magnets = magnets;
        config.ownMagnets = differs(magnets);
        edit();
      },
      own: () => ownsMagnets(config),
    }),
  );
  const labels = labelEditor({
    config: () => config,
    layout: () => layout,
    refresh,
    liveNumber,
    positionField,
    edit,
    drawRing,
    focusLabel() {
      fresh = null;
      showRing = false;
      drawRing();
      preview = false;
      view();
    },
  });
  const swatches = {
    cutBodyColor: "bodyColor",
    cutTextColor: "textColor",
    cutBandColor: "bandColor",
  };
  for (const [id, key] of Object.entries(swatches)) {
    const sync = filamentPicker($(id), (hex) => {
      config[key] = hex;
      refresh();
    });
    fields.push(() => sync(config[key]));
  }
  let bandHeight = 3;
  $("cutBandEnabled").onchange = (e) => {
    config.bandMM = e.target.checked
      ? Math.min(bandHeight, +$("cutBandHeight").max)
      : 0;
    refresh();
  };
  liveNumber(
    $("cutBandHeight"),
    () => config.bandMM || bandHeight,
    (value) => {
      bandHeight = value;
      config.bandMM = value;
    },
  );
  // List every object, with the ones in a group below it.
  function listObjects() {
    const { items } = config,
      options = [],
      whole = isGroup(items, chosen);
    if (selecting || (chosen.length > 1 && !whole))
      options.push(new Option(`${chosen.length} selected`, "several"));
    items.forEach(({ name, group: id }, i) => {
      if (id == null) options.push(new Option(name, i));
      const list = groupOf(items, i);
      if (id == null || list[0] !== i) return;
      options.push(
        new Option(`Group ${id} (${list.length} objects)`, "group" + id),
        ...list.map((j) => new Option("\u2003" + items[j].name, j)),
      );
    });
    $("objects").replaceChildren(...options);
    $("objects").value =
      options[0]?.value === "several"
        ? "several"
        : whole
          ? "group" + current().group
          : selected;
  }
  // Bring the panel in line with the design.
  function controls() {
    const item = current();
    labels.sync();
    $("cutBandEnabled").checked = !!config.bandMM;
    $("cutBandOptions").hidden = !config.bandMM;
    $("objectFields").hidden = !item;
    $("cutCount").textContent = config.items.length || "";
    listObjects();
    const many = chosen.length > 1,
      whole = isGroup(config.items, chosen);
    $("cutGroup").hidden = config.items.length < 2;
    $("selectCuts").setAttribute("aria-pressed", selecting);
    $("groupHint").hidden = !selecting;
    $("groupCuts").hidden = whole;
    $("groupCuts").disabled = !many;
    $("ungroupCuts").hidden = !whole;
    // These describe a single object.
    $("cutName").parentElement.hidden = $("cutNumbers").hidden = many;
    if (item) {
      if (document.activeElement !== $("cutName"))
        $("cutName").value = item.name;
      const { shape, grid } = item;
      width.labels[0].firstChild.data = shapes[shape]?.size ?? "Width (mm)";
      $("holeFields").hidden = many || !grid;
      if (grid) $("holeShape").value = shape;
      $("finger").parentElement.hidden = many || !!grid;
      width.title = shape
        ? "Size before clearance"
        : "Rescale both axes before rotation and clearance";
      length.title = "Size before clearance";
      length.parentElement.hidden = !hasLength(shape);
      $("reorientCut").hidden = many || !sources.has(item);
      $("finger").value = item.finger;
      $("fingerNumbers").hidden = many || !!grid || item.finger === "off";
      $("fingerPosition").hidden = many || !!grid || item.finger !== "manual";
    }
    $("cutOutput").selectedIndex = +config.insert;
    $("lipLine").hidden = config.insert;
    $("insertNumbers").hidden = !config.insert;
    $("cutMagnets").hidden = config.insert;
    $("cutLip").checked = config.lip;
    height.insert = config.insert;
    const shared = !config.insert && project.height != null;
    $("cutAutoName").textContent = shared
      ? "Use project height"
      : "Automatic height";
    $("cutManual").hidden = $("cutAuto").checked;
    showNotes("Cutout", config);
    $("cutGrown").hidden = !(
      shared &&
      config.bodyMM == null &&
      layout?.height > project.height
    );
    height.stackable = config.lip && !config.insert;
    height.relief = config.labels.some((label) => label.style === "extruded")
      ? 0.6
      : 0;
    height.bodyMM = keptHeight(
      config.bodyMM ??
        layout?.height ??
        (config.insert ? Math.max(1, config.floor) : 14),
    );
    $("cutBandHeight").max = +(
      height.bodyMM +
      (height.stackable ? lipHeight : 0) -
      0.2
    ).toFixed(3);
    if (config.bandMM > +$("cutBandHeight").max)
      config.bandMM = +$("cutBandHeight").max;
    syncHeight(document.activeElement === $("cutHeightValue"));
    fields.forEach((sync) => sync());
  }
  // Show the board, the 3D preview or the empty state.
  function view() {
    const show = active && !$("design").hidden;
    $("cutBoard").hidden = !show || preview;
    // The first steps are taller than the preview on a phone.
    $("viewer").classList.toggle("empty", show && !current());
    // The board covers the 3D view, so keep Tab out of the buttons behind it.
    for (const el of $("viewer").children)
      el.inert =
        !$("cutBoard").hidden && el !== $("cutBoard") && el !== $("cutView");
    $("cutView").hidden = !show || !valid;
    $("cutView").textContent = preview ? "Edit tray" : "Preview in 3D";
    $("emptyCut").hidden = !!current();
    board.toggleAttribute("hidden", !layout);
    $("dragHint").hidden = !layout;
    $("cutArrange").hidden = !current();
  }
  $("cutView").onclick = () => {
    preview = !preview;
    view();
  };
  // Hold the tray at its current size, so moving an object doesn't resize it.
  function keepFrame() {
    if (!layout || layout.cols > 12 || layout.rows > 12) return;
    config.frame = { cols: layout.cols, rows: layout.rows };
  }
  // The user placed something by hand, so stop arranging automatically.
  function pinLayout() {
    if (!layout) return;
    pending = false;
    fresh = null;
    keepFrame();
  }
  // Find space for the items from this index on and leave earlier ones alone,
  // unless those are still waiting for a place themselves.
  function placeFrom(keep, sets = []) {
    pending = {
      ...(pending || { keep }),
      sets: [...((pending && pending.sets) || []), ...sets],
    };
    if ("keep" in pending) pending.keep = Math.min(keep, pending.keep);
  }
  function drawRing() {
    board.querySelector("#rotationRing")?.remove();
    const target = labels.active ? labels.current() : showRing ? spot() : null;
    if (!target || !layout || !board.clientWidth) return;
    const { x, y, angle } = target;
    const matrix = board.getScreenCTM();
    const scale = 1 / matrix.a;
    const center = new DOMPoint(x, y).matrixTransform(matrix);
    const viewport = $("cutBoard").getBoundingClientRect();
    const radius = Math.min(
      68,
      board.clientWidth * 0.22,
      board.clientHeight * 0.23,
      Math.max(
        26,
        Math.min(
          center.x - viewport.left,
          viewport.right - center.x,
          center.y - viewport.top,
          viewport.bottom - center.y,
        ) - 18,
      ),
    );
    // Size the handle in screen pixels so small parts and large trays are equally usable.
    const ring = document.createElementNS(board.namespaceURI, "g");
    ring.id = "rotationRing";
    ring.setAttribute("transform", `translate(${x} ${y}) scale(${scale})`);
    ring.innerHTML = `
      <circle r="${radius}" fill="none" stroke="white" stroke-width="3"/>
      <circle r="${radius}" fill="none" stroke="var(--ink)" stroke-width="1.5" stroke-dasharray="5 4"/>
      ${Array.from({ length: 8 }, (_, i) => `<path transform="rotate(${45 * i})" d="M0 -${radius - 4}v-8" stroke="var(--ink)" stroke-width="2"/>`).join("")}
      <circle r="3" fill="var(--ink)" stroke="white"/>
      <g id="turnHandle" transform="rotate(${angle})">
        <g transform="translate(0 -${radius})">
          <title>Rotate ${labels.active ? "label" : "object"}${touch ? "" : " · Hold Alt/Option to skip snapping"}</title>
          <circle r="18" fill="transparent"/>
          <circle r="12" fill="var(--ink)" stroke="white" stroke-width="2"/>
          <path d="M5 0a5 5 0 1 1-1-3M4 -7v4h-4" stroke="white" stroke-width="1.6" fill="none" stroke-linecap="round"/>
        </g>
      </g>`;
    board.append(ring);
  }
  new ResizeObserver(() => {
    if (!drag) {
      drawRing();
      labels.draw();
    }
  }).observe(board);
  // Let the walls between holes be dragged too.
  function gridArea(polys, { columns, rows }) {
    const corners = [0, rows - 1, columns * rows - 1, (columns - 1) * rows];
    const centers = corners.map((i) =>
      [0, 1].map(
        (axis) =>
          polys[i].reduce((sum, p) => sum + p[axis], 0) / polys[i].length,
      ),
    );
    return `<polygon points="${centers.join(" ")}" fill="transparent" stroke="transparent" stroke-width="4"/>`;
  }
  // Draw the tray and its pockets. Conflicts are red.
  function draw() {
    if (!layout) return;
    const { widthMM: w, depthMM: h, paths, bad, joined, radius } = layout;
    const inGroup = new Set(joined.flatMap(({ items }) => items));
    const span = (i) => {
      const [u, v] = size(paths[i].flat());
      return inGroup.has(i) ? u * v : Infinity;
    };
    board.setAttribute("viewBox", `-6 -6 ${w + 12} ${h + 12}`);
    board.innerHTML =
      `<rect width="${w}" height="${h}" rx="${radius}" fill="white" stroke="var(--muted)" stroke-width=".5"/>` +
      paths
        .map((polys, i) => {
          const { x, y, grid } = config.items[i];
          const color = bad.includes(i)
            ? "var(--red)"
            : chosen.includes(i)
              ? "var(--ink)"
              : "var(--muted)";
          return [
            i,
            `<g data-index="${i}" transform="translate(${x} ${y})" fill="${color}" fill-opacity=".22" stroke="${color}" stroke-width=".55">${grid ? gridArea(polys, grid) : ""}${polys.map((p, j) => `<polygon points="${p.join(" ")}" ${inGroup.has(i) || (j && !grid) ? 'stroke-dasharray="2 1"' : ""}/>`).join("")}</g>`,
          ];
        })
        // Keep small shapes within reach on top of the ones they join.
        .sort(([a], [b]) => (span(a) === span(b) ? a - b : span(b) - span(a)))
        .map(([, group]) => group)
        .join("") +
      joined
        .map(
          ({ items, paths }) =>
            `<path class="joined" d="${paths.map((ring) => `M${ring.join("L")}Z`).join("")}" fill="none" stroke="var(${items.some((i) => bad.includes(i)) ? "--red" : "--ink"})" stroke-width=".9"/>`,
        )
        .join("");
    board.setAttribute("aria-label", layoutText(layout, config));
    drawRing();
    labels.draw();
  }
  // Lay out the tray again. `pack` is true to arrange everything, or { keep }
  // to place only the items after the first `keep`.
  async function refresh(pack = false) {
    clearTimeout(editTimer);
    editTimer = null;
    const token = ++revision;
    pending = pack = pack || pending;
    if ((pack && !pack.keep) || !current()) {
      delete config.frame;
      delete config.wasPitch;
    }
    valid = false;
    change(null);
    controls();
    $("cutError").textContent = "";
    $("cutSize").textContent = "";
    if (!current()) {
      layout = null;
      preview = false;
      view();
      return;
    }
    try {
      const result = await job("layout", { cutout: config, pack }, "layout");
      if (token !== revision) return;
      // Try again after the next change if there was no room.
      pending = result.unplaced && pack;
      if (config.bodyMM != null && result.height !== config.bodyMM)
        throw Error(
          "Unable to apply these changes. Please refresh and try again.",
        );
      if (result.marginMM == null && config.frame)
        throw Error(
          "Unable to apply these changes. Please refresh and try again.",
        );
      if (
        !result.labels &&
        (config.labels.length ||
          config.bandMM ||
          config.bodyColor !== pla.Turquoise)
      )
        throw Error(
          "Unable to apply these changes. Please refresh and try again.",
        );
      if (
        config.labels.some(
          (label, i) =>
            label.style &&
            label.style !== "flush" &&
            result.labels?.[i]?.style !== label.style,
        )
      )
        throw Error(
          "Unable to apply these changes. Please refresh and try again.",
        );
      layout = result;
      layout.labels?.forEach(({ x, y }, i) =>
        Object.assign(config.labels[i], { x, y }),
      );
      if (config.frame || pack?.keep || config.wasPitch) keepFrame();
      // The positions below are made for the current grid.
      delete config.wasPitch;
      if (fresh && config.items.length > 1)
        fresh.frame ??= { cols: layout.cols, rows: layout.rows };
      layout.positions.forEach((pos, i) => Object.assign(config.items[i], pos));
      controls();
      draw();
      $("cutSize").textContent = `${layout.cols} × ${layout.rows} cells`;
      if (result.error) throw Error(result.error);
      valid = true;
      change(layout, config);
    } catch (error) {
      if (token !== revision) return;
      preview = false;
      $("cutError").textContent = error.message;
      // New items still need a place once the error is fixed.
      if (pack && !pack.keep) {
        pending = false;
        return refresh(false);
      }
    }
    view();
  }
  function choose(list, first = list[0], ring = true) {
    labels.deselect();
    fresh = null;
    chosen = list;
    selected = first;
    showRing = ring;
    if (ring && $("design").scrollHeight > $("design").clientHeight)
      $("design").scrollTop = 0;
    controls();
    draw();
  }
  $("cutAlign").onclick = (e) => {
    const align = e.target.dataset.align;
    if (!layout || !align) return;
    if (layout.marginMM == null) {
      $("cutError").textContent =
        "Unable to apply these changes. Please refresh and try again.";
      return;
    }
    const at = spot();
    const points = moved({}).flatMap(([i, { x, y }]) =>
      layout.paths[i].flat().map(([u, v]) => [u + x - at.x, v + y - at.y]),
    );
    // Include finger recesses and clearance in the aligned extents.
    function position(axis, size, side) {
      const coords = points.map((p) => p[axis]);
      const lo = Math.min(...coords),
        hi = Math.max(...coords);
      if (side === 0) return layout.marginMM - lo;
      if (side === 1) return size - layout.marginMM - hi;
      return (size - lo - hi) / 2;
    }
    const horizontal = ["left", "right", "middleX", "center"];
    const vertical = ["top", "bottom", "middle", "center"];
    const next = {};
    if (horizontal.includes(align))
      next.x = position(0, layout.widthMM, horizontal.indexOf(align));
    if (vertical.includes(align))
      next.y = position(1, layout.depthMM, vertical.indexOf(align));
    moveTo(next);
    pinLayout();
    refresh();
  };
  $("fitLayout").onclick = () => {
    fresh = null;
    delete config.frame;
    refresh();
  };
  const bearing = (point, origin) =>
    (Math.atan2(point.y - origin.y, point.x - origin.x) * 180) / Math.PI;
  // The angle for a dragged handle. It snaps to every 45° unless Alt or Option
  // is held.
  function dragAngle(point, free) {
    const delta = bearing(point, drag) - bearing(drag.start, drag);
    const raw = drag.angle + delta;
    const stop = Math.round(raw / 45) * 45;
    // A slightly wider release zone keeps the handle steady near a stop.
    drag.snapped = !free && Math.abs(raw - stop) <= (drag.snapped ? 8 : 5);
    const tenths = Math.round((drag.snapped ? stop : raw) * 10);
    return (((tenths % 3600) + 3600) % 3600) / 10;
  }
  function moveRing(x, y) {
    $("rotationRing")?.setAttribute(
      "transform",
      `translate(${x} ${y}) scale(${1 / board.getScreenCTM().a})`,
    );
  }
  // A drag starts on a label, on the turning handle or on an object.
  board.onpointerdown = (e) => {
    if (drag || e.button !== 0 || !layout) return;
    const moveLabel = labels.start(e, local(board, e));
    if (moveLabel) {
      drag = { id: e.pointerId, moveLabel };
      board.setPointerCapture(e.pointerId);
      return;
    }
    const rotating = !!e.target.closest("#turnHandle");
    const g = e.target.closest("g[data-index]");
    if (!rotating && !g) {
      if (selecting) return;
      choose(groupOf(config.items, selected), selected, false);
      return;
    }
    let click;
    if (g) {
      const i = +g.dataset.index,
        { items } = config;
      if (selecting || e.shiftKey || e.ctrlKey || e.metaKey) {
        pick(i);
        return;
      }
      if (chosen.length > 1 && chosen.includes(i)) {
        // Drag all of them, or click one to pick it out.
        choose(chosen, selected);
        click = () => choose([i]);
      } else if (
        chosen.length === 1 &&
        groupOf(items, selected).length > 1 &&
        groupOf(items, selected).includes(i)
      )
        choose([i]);
      else choose(groupOf(items, i), i);
    }
    const label = rotating && labels.active;
    const item = label ? labels.current() : spot();
    drag = {
      click,
      down: [e.clientX, e.clientY],
      label,
      id: e.pointerId,
      rotating,
      start: local(board, e),
      x: item.x,
      y: item.y,
      angle: item.angle,
    };
    board.setPointerCapture(e.pointerId);
  };
  board.onpointermove = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const p = local(board, e);
    if (drag.moveLabel) {
      drag.next = drag.moveLabel(p);
      if (drag.next.x != null) moveRing(drag.next.x, drag.next.y);
      return;
    }
    if (drag.rotating) {
      const angle = dragAngle(p, e.altKey);
      drag.next = { angle };
      $("turnHandle")?.classList.toggle("snapped", drag.snapped);
      if (drag.label) {
        $("cutLabelAngle").value = angle;
        labels.previewRotation(angle);
      } else {
        rotation.value = angle;
        previewMove({ angle });
      }
    } else {
      // A shaky click is not a move.
      if (
        !drag.next &&
        Math.hypot(e.clientX - drag.down[0], e.clientY - drag.down[1]) < 3
      )
        return;
      const x = drag.x + p.x - drag.start.x,
        y = drag.y + p.y - drag.start.y;
      drag.next = { x, y };
      previewMove({ x, y });
      moveRing(x, y);
    }
  };
  board.onpointerup = (e) => {
    if (!drag || e.pointerId !== drag.id) return;
    const { next, moveLabel, label, click } = drag;
    drag = null;
    if (next) {
      if (moveLabel || label) Object.assign(labels.current(), next);
      else moveTo(next);
      pinLayout();
      refresh();
    } else click?.();
  };
  board.onlostpointercapture = () => {
    if (!drag) return;
    drag = null;
    controls();
    draw();
  };
  // Add an object to the selection or take it out.
  function pick(index) {
    const list = toggle(config.items, chosen, index);
    choose(list, list.includes(selected) ? selected : list[0]);
  }
  $("objects").onchange = ({ target: { value } }) => {
    const { items } = config;
    const index = value.startsWith("group")
      ? items.findIndex(({ group }) => "group" + group === value)
      : +value;
    // "2 selected" is only a heading.
    if (!items[index]) return;
    if (selecting) pick(index);
    else choose(value.startsWith("group") ? groupOf(items, index) : [index]);
  };
  $("selectCuts").onclick = () => {
    selecting = !selecting;
    controls();
  };
  function regroup(change) {
    change(config.items, chosen);
    selecting = false;
    fresh = null;
    refresh();
    recoverFocus($("groupCuts"), $("ungroupCuts"));
  }
  $("groupCuts").onclick = () => regroup(group);
  $("ungroupCuts").onclick = () => regroup(ungroup);
  addEventListener("keydown", (e) => {
    if (!(e.ctrlKey || e.metaKey) || e.altKey || e.key.toLowerCase() !== "g")
      return;
    const button = $(e.shiftKey ? "ungroupCuts" : "groupCuts");
    // Leave the browser's own shortcut alone when there is nothing to group.
    if (
      !active ||
      e.repeat ||
      button.disabled ||
      !button.offsetParent ||
      document.querySelector("dialog[open]")
    )
      return;
    e.preventDefault();
    button.click();
  });
  $("cutName").onchange = (e) => {
    current().name = e.target.value.trim() || current().name;
    controls();
  };
  $("finger").onchange = (e) => {
    const item = current();
    item.finger = e.target.value;
    if (item.finger === "manual") {
      [item.fx, item.fy] = item.points[0];
    }
    refresh();
  };
  $("cutOutput").onchange = (e) => {
    config.insert = !!e.target.selectedIndex;
    if (!config.insert && config.bodyMM != null)
      config.bodyMM = Math.max(14, config.bodyMM);
    refresh();
  };
  $("pack").onclick = () => {
    fresh = null;
    // New objects without a place yet don't overlap anything on purpose.
    const { keep, joined = keep ?? config.items.length, sets } = pending || {};
    refresh({ joined, sets });
  };
  $("deleteCut").onclick = () => {
    config.items = config.items.filter((_, i) => !chosen.includes(i));
    tidy(config.items);
    fresh = null;
    selecting = false;
    pending = without(pending, chosen);
    if (!config.items.length) {
      config.labels = [];
      labels.reset();
    }
    selected = 0;
    chosen = groupOf(config.items, 0);
    layout = null;
    refresh();
    recoverFocus($("upload"), $("startCut"));
  };
  // `together` keeps the new objects the way they are to each other.
  function add(items, together = false) {
    if (config.items.length + items.length > 64)
      throw Error("Use up to 64 objects.");
    showRing = false;
    fresh = null;
    if (current()) keepFrame();
    selected = config.items.length;
    chosen = together ? items.map((_, i) => selected + i) : [selected];
    selecting = false;
    placeFrom(selected, together ? [chosen] : []);
    config.items.push(...items);
    preview = false;
    layout = null;
    refresh();
  }
  photos((shapes) =>
    add(shapes.map((points) => pocket(points, "Object " + ++serial))),
  );
  // Uploaded parts stay in memory for this visit, like photos. Projects keep
  // the traced outline and contour.
  const sources = new WeakMap();
  const importer = stlImporter(
    (traced, source, item) => {
      if (item) {
        if (!config.items.includes(item)) return;
        Object.assign(item, traced);
        sources.set(item, source);
        refresh();
        return;
      }
      add([{ ...pocket(traced.points, source.name), ...traced }]);
      sources.set(current(), source);
      controls();
    },
    (message) => ($("cutError").textContent = message),
  );
  $("reorientCut").onclick = () =>
    importer.edit(sources.get(current()), current());
  // Add a drawn shape or a grid of holes.
  function addShape(shape, grid) {
    if (config.items.length >= 64) {
      $("cutError").textContent = "Use up to 64 objects.";
      return;
    }
    const name = grid ? "Hole grid" : shapes[shape].name;
    const points = grid ? hole(shape, 10) : shapes[shape].outline(20, 40);
    if (current()) keepFrame();
    const { frame } = config;
    add([
      {
        ...pocket(points, `${name} ${++serial}`),
        shape,
        ...(grid && { grid }),
      },
    ]);
    fresh = { item: current(), frame };
    // Go straight to typing the measured size.
    width.focus();
    width.select();
  }
  for (const button of document.querySelectorAll("[data-shape]"))
    button.onclick = () => addShape(button.dataset.shape);
  for (const button of document.querySelectorAll("[data-hole-grid]"))
    button.onclick = () => addShape("circle", { columns: 5, rows: 3, wall: 2 });
  $("copyCut").onclick = () => {
    if (config.items.length + chosen.length > 64) {
      $("cutError").textContent = "Use up to 64 objects.";
      return;
    }
    const originals = chosen.map((i) => config.items[i]);
    const copies = duplicate(config.items, chosen);
    copies.forEach((copy, i) => {
      const source = sources.get(originals[i]);
      if (source) sources.set(copy, source);
    });
    add(copies, copies.length > 1);
  };
  return {
    get config() {
      return config;
    },
    open(enabled, in3d = false) {
      clearTimeout(editTimer);
      active = enabled;
      preview = in3d;
      revision++;
      view();
      if (enabled) refresh();
    },
    reset(saved, savedUnit = "U") {
      showRing = false;
      pending = false;
      fresh = null;
      config = saved ?? freshDesign("Cutout", defaultCutout());
      labels.reset();
      bandHeight = 3;
      layout = null;
      unit.value = savedUnit;
      $("cutAuto").checked = config.bodyMM == null;
      selected = 0;
      chosen = groupOf(config.items, 0);
      selecting = false;
      serial = config.items.length;
      if (active) refresh();
    },
    view,
  };
}
