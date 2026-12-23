// Print setup: the printer form, how a part splits into build plates, the
// filament estimate and the download. Every change plans the part again in the
// worker.
import { fieldProblem, focusOn, pageTop, recoverFocus } from "./access.js";
import { job } from "./api.js";
import { amount } from "./estimate.js";
import { printSettings, sampleRequest } from "./models.js";
import * as T from "three";

const $ = (id) => document.getElementById(id);
const presets = { X2D: 256, P1S: 256, "A1 mini": 180 };

// Turn a mesh from the worker into a three.js shape. `box` is set for
// everything but baseplates, and `holeZ` lists the heights of magnet hole
// ceilings.
export function geometry(encoded, box, holeZ = []) {
  const [points, indices] = encoded;
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.BufferAttribute(points, 3));
  geo.setIndex(new T.BufferAttribute(indices, 1));
  // Shade the recessed socket ceiling even when viewed straight from below.
  const positions = geo.getAttribute("position");
  const colors = new Float32Array(positions.count * 3).fill(1);
  if (encoded[2]) {
    let offset = 0;
    for (const [count, hex] of encoded[2]) {
      const rgb = new T.Color(hex);
      for (let i = 0; i < count; i++) rgb.toArray(colors, 3 * (offset + i));
      offset += count;
    }
  } else {
    for (let i = 0; i < positions.count; i++) {
      if (!box && Math.abs(positions.getZ(i) - 2.4) < 0.0001)
        colors.fill(0.43, i * 3, i * 3 + 3);
    }
  }
  // Magnet holes would also vanish when viewed straight on.
  for (const z of holeZ)
    for (let i = 0; i < positions.count; i++)
      if (Math.abs(positions.getZ(i) - z) < 0.0001)
        for (let k = 3 * i; k < 3 * i + 3; k++) colors[k] *= 0.43;
  geo.setAttribute("color", new T.BufferAttribute(colors, 3));
  // CAD uses Z up and Y toward the back.
  return geo.rotateX(-Math.PI / 2);
}

// Save a file through a link that is clicked right away. The address must stay
// valid until the browser has started the download.
export function downloadBlob(blob, name) {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}

// `design` returns the open part and `view` resizes the 3D view for what is
// shown.
export function setupPrint(scene, model, design, view) {
  const group = new T.Group();
  scene.add(group);
  const inspect = $("inspect"),
    save = $("export"),
    form = $("printer");
  form.onsubmit = (event) => event.preventDefault();
  // Results of an older request are dropped if the revision has moved on.
  let revision = 0,
    timer,
    result,
    request,
    volumes,
    active = false;
  const geometries = new Map();
  for (const axis of ["maxX", "maxY"]) {
    $(axis).add(new Option("Auto", 12));
    for (let i = 1; i < 12; i++) $(axis).add(new Option(i, i));
  }

  function message(text, error = false) {
    $("status").textContent = text;
    $("status").classList.toggle("error", error);
  }
  function clear() {
    for (const child of group.children) {
      child.material.dispose();
      if (child.isLine) child.geometry.dispose();
    }
    group.clear();
  }
  // Show all pieces with gaps between them, or one piece on its printer bed.
  function show() {
    clear();
    const { pieces, columns, rows, bed, rotated } = result;
    const { plate } = design();
    const selected = inspect.selectedIndex - 1;
    const gap = 12;
    const w = (result.widthMM ?? plate.widthMM) + (columns - 1) * gap,
      h = (result.depthMM ?? plate.depthMM) + (rows - 1) * gap;
    pieces.forEach((piece, index) => {
      if (selected >= 0 && selected !== index) return;
      const part = new T.Mesh(
        geometries.get(piece.key),
        new T.MeshStandardMaterial({
          color: model.material.color,
          roughness: 0.65,
          flatShading: true,
          vertexColors: true,
        }),
      );
      if (selected < 0) {
        part.position.set(
          piece.x + gap * piece.col - w / 2,
          0,
          piece.y + piece.height + gap * piece.row - h / 2,
        );
      } else {
        if (rotated) part.rotation.y = Math.PI / 2;
        const center = new T.Box3()
          .setFromObject(part)
          .getCenter(new T.Vector3());
        part.position.set(-center.x, 0, -center.z);
        const [x, z] = bed.map((n) => n / 2);
        const outline = new T.BufferGeometry().setFromPoints(
          [
            [-x, -z],
            [x, -z],
            [x, z],
            [-x, z],
          ].map(([a, b]) => new T.Vector3(a, 0, b)),
        );
        group.add(
          new T.LineLoop(outline, new T.LineBasicMaterial({ color: 0x5c5a57 })),
        );
      }
      group.add(part);
    });
    const total = pieces.length;
    message(
      selected < 0
        ? total === 1
          ? "Fits on one build plate."
          : total + " build plates · One piece per plate."
        : (pieces[selected].name ??
            "Plate " + (selected + 1) + " of " + total) +
            " · " +
            sizeLabel(pieces[selected]) +
            (rotated ? " · Rotated 90°" : ""),
    );
    const dims = selected < 0 ? [w, h] : bed;
    view(...dims, selected < 0 && total > 1);
  }
  const sizeLabel = (piece) =>
    piece.size.map((n) => +n.toFixed(4)).join(" × ") + " mm";
  inspect.onchange = () => {
    show();
    showFilament();
  };

  // The filament for the plate in view, or for all of them.
  function showFilament() {
    $("filament").hidden = !volumes;
    if (!volumes) return;
    const selected = inspect.selectedIndex - 1;
    $("filamentName").textContent =
      selected < 0
        ? "Filament"
        : "Filament for " +
          (result.pieces[selected].name?.toLowerCase() ??
            "plate " + (selected + 1));
    $("filamentAmount").textContent = amount(
      selected < 0 ? volumes.reduce((a, b) => a + b, 0) : volumes[selected],
    );
  }
  async function estimate(token) {
    try {
      const data = await job("estimate", JSON.parse(request), "estimate");
      if (token !== revision) return;
      volumes = data;
      showFilament();
    } catch {
      // The model is still fine to print without an estimate.
    }
  }

  // Check the form, then ask for a new plan once typing pauses.
  function refresh() {
    const token = ++revision;
    clearTimeout(timer);
    volumes = null;
    showFilament();
    clear();
    for (const geo of geometries.values()) geo.dispose();
    geometries.clear();
    inspect.hidden = save.disabled = true;
    $("sample").disabled =
      !$("clearance").value || !$("clearance").validity.valid;
    for (const button of $("fits").children) {
      button.setAttribute(
        "aria-pressed",
        +button.dataset.gap === +$("clearance").value,
      );
    }
    $("fileInfo").textContent = $("splitCount").textContent = "";
    const isBox = ["box", "riser"].includes(design().type);
    const cut = design().type === "cutout";
    const sheet = cut && $("fitSheet").checked;
    const thickness = Number(
      (+$("sheetLayers").value * +$("sheetLayerMM").value).toFixed(2),
    );
    $("fitSheetPanel").hidden = !cut;
    $("sheetOptions").hidden = $("sheetLayerMM").disabled = !sheet;
    $("sheetSize").textContent =
      sheet && $("sheetLayerMM").validity.valid ? thickness + " mm thick" : "";
    $("downloadLabel").textContent = sheet
      ? "Download fit test"
      : "Generate and download";
    const whole = isBox || cut || !!design().walls;
    $("splitting").hidden = whole;
    const colorExport = isBox || (cut && !sheet);
    $("boxPrint").hidden = !isBox;
    $("boxExport").hidden = !colorExport;
    $("jointSettings").hidden = !$("tabs").checked;
    $("clearance").disabled = whole || !$("tabs").checked;
    $("printerModel").disabled = $("make").value === "Custom";
    model.visible = true;
    view();
    if (!active) return;
    const invalid = [...form.elements].filter(
      (field) => field.localName === "input" && !field.checkValidity(),
    );
    for (const field of form.elements) {
      const bad = invalid.includes(field);
      if (bad) {
        field.setAttribute("aria-invalid", "true");
        field.setAttribute("aria-describedby", "status");
      } else {
        field.removeAttribute("aria-invalid");
        field.removeAttribute("aria-describedby");
      }
    }
    $("bedSettings").querySelector("small").textContent =
      $("bedX").value + " × " + $("bedY").value + " mm";
    // A field to correct has to be in view.
    for (const field of invalid) {
      const fold = field.closest("details");
      if (fold) fold.open = true;
    }
    if (invalid.length)
      return message(
        invalid
          .map((field) => fieldProblem(field.labels[0].firstChild.data, field))
          .join(" "),
        true,
      );
    const params = design();
    if (sheet) params.fitSheetMM = thickness;
    const print = { tabs: $("tabs").checked, rotate: $("rotate").checked };
    for (const id of [
      "bedX",
      "bedY",
      "margin",
      "maxX",
      "maxY",
      "clearance",
      "strategy",
    ])
      print[id] = $(id).value;
    Object.assign(params, printSettings(print));
    request = JSON.stringify(params);
    message("Calculating layout…");
    timer = setTimeout(async () => {
      try {
        const data = await job("plan", JSON.parse(request), "print");
        if (token !== revision) return;
        if (sheet && data.fitSheetMM !== thickness)
          throw Error(
            "Unable to prepare this fit test. Please refresh and try again.",
          );
        result = data;
        for (const [key, arrays] of Object.entries(data.meshes))
          geometries.set(
            key,
            geometry(arrays, !!params.type, key === "lid" ? [] : data.holeZ),
          );
        const multi = data.pieces.length > 1;
        inspect.replaceChildren(
          new Option(
            multi
              ? "All pieces · " + data.pieces.length
              : sheet
                ? "Fit test sheet"
                : "Full model",
          ),
        );
        data.pieces.forEach((p, i) =>
          inspect.add(
            new Option((p.name ?? "Plate " + (i + 1)) + " · " + sizeLabel(p)),
          ),
        );
        inspect.hidden = false;
        $("splitCount").textContent = multi
          ? data.columns + " × " + data.rows + " pieces"
          : "One piece";
        $("fileInfo").textContent = multi
          ? "ZIP · " + data.pieces.length + " files · 3MF or STL"
          : "Single file · 3MF or STL";
        model.visible = false;
        show();
        save.disabled = false;
        estimate(token);
      } catch (error) {
        if (token === revision) message(error.message, true);
      }
    }, 180);
  }
  function preset() {
    if ($("printerModel").value === "Custom") $("printerModel").value = "X2D";
    if ($("make").value === "Bambu Lab")
      $("bedX").value = $("bedY").value = presets[$("printerModel").value];
  }
  form.oninput = (e) => {
    if (["bedX", "bedY"].includes(e.target.id)) $("make").value = "Custom";
    if (["make", "printerModel"].includes(e.target.id)) preset();
    if (e.target.id === "make" && e.target.value === "Custom")
      $("bedSettings").open = true;
    if ($("make").value === "Custom") $("printerModel").value = "Custom";
    refresh();
    if (e.target.id === "tabs" && e.target.checked)
      form.scrollTop = form.scrollHeight;
  };
  $("defaults").onclick = () => {
    form.reset();
    preset();
    refresh();
  };
  function switchTab(print) {
    if (!print) $("fitSheet").checked = false;
    active = print;
    $("design").hidden = print;
    $("setup").hidden = !print;
    [...$("steps").children].forEach((button, i) =>
      button.setAttribute("aria-pressed", !!i === print),
    );
    refresh();
  }
  $("steps").children[0].onclick = () => switchTab(false);
  // An undo calls this without an event and keeps its place.
  $("steps").children[1].onclick = (e) => {
    switchTab(true);
    if (e) pageTop();
  };
  $("next").onclick = () => {
    switchTab(true);
    focusOn($("setupTitle"));
    pageTop();
  };
  for (const button of $("fits").children) {
    button.onclick = () => {
      $("clearance").value = button.dataset.gap;
      refresh();
    };
  }
  const picker = $("formatPicker");
  async function chooseFormat(button, sample) {
    const token = revision;
    const colored = !sample && !!result.colors;
    $("formatDetails").textContent = colored
      ? "Named parts and colors"
      : "Model with millimeter units";
    $("stlDetails").textContent = colored
      ? "Geometry only. Colors and flush text disappear."
      : "Geometry only. Import in millimeters.";
    picker.returnValue = "";
    picker.showModal();
    await new Promise((resolve) =>
      picker.addEventListener("close", resolve, { once: true }),
    );
    const format = picker.returnValue;
    if (!["3mf", "stl"].includes(format) || token !== revision) return;

    const params = sample
      ? sampleRequest(design(), +$("clearance").value)
      : JSON.parse(request);
    const multi = !sample && result.pieces.length > 1;
    const name = sample
      ? `dovetail-${params.clearance}mm`
      : result.fitSheetMM
        ? `gridfinity-fit-test-${result.fitSheetMM}mm`
        : `gridfinity-${params.type || "baseplate"}`;
    button.disabled = true;
    try {
      const bytes = await job(sample ? "fit-sample" : "download", {
        ...params,
        format,
      });
      downloadBlob(
        new Blob([bytes], {
          type: multi ? "application/zip" : "model/" + format,
        }),
        multi
          ? result.lid
            ? "gridfinity-box-and-lid.zip"
            : "gridfinity-plates.zip"
          : `${name}.${format}`,
      );
    } catch (error) {
      if (token === revision) message(error.message, true);
    } finally {
      if (sample || token === revision) button.disabled = false;
      recoverFocus(button);
    }
  }
  $("sample").onclick = () => chooseFormat($("sample"), true);
  save.onclick = () => chooseFormat(save, false);
}
