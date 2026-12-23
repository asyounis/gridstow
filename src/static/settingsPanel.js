// The project settings in the sidebar: shared magnets, height and grid size.
import { magnetInputs } from "./magnets.js";
import { defaultBox } from "./defaults.js";
import { largest, smallest, standard } from "./engine/grid.js";
import { settingsNote } from "./foldNotes.js";
import { current, overrides, plateSize } from "./projectSettings.js";

const $ = (id) => document.getElementById(id);

// What a new grid size means for this project.
export function gridWarning(list, pitch, old) {
  const notes = [];
  if (pitch !== standard)
    notes.push(
      `Parts won't fit standard Gridfinity bins and baseplates, which use ${standard} mm.`,
    );
  if (pitch === old) return notes.join(" ");
  const resized = list.filter(
    ({ type, design }) =>
      type === "Baseplate" &&
      design.custom &&
      String(plateSize(design, pitch)) !== String(design.dimensions),
  );
  if (resized.length)
    notes.push(
      `Baseplates hold 1 to 12 cells per side, so ${resized
        .map((part) => "“" + part.name + "”")
        .join(", ")} will no longer match the size you entered.`,
    );
  if (list.some((part) => part.type === "Cutout"))
    notes.push(
      "Cutouts may need more or fewer cells. Check your cutouts and layouts afterwards.",
    );
  return notes.join(" ");
}

// The Project settings section of the sidebar. `parts` returns the open
// project's parts. `apply` takes the settings that changed, and which of them
// also replace the values set on single parts. Magnets and height apply at
// once. A new grid size waits for its button, below what it will affect.
export function settingsPanel(parts, apply) {
  const panel = $("projectSettings"),
    height = $("sharedHeightValue"),
    grid = $("gridSize");
  const scale = () => +$("sharedHeightUnit").value;
  let last = defaultBox.bodyMM;

  const resetMagnets = magnetInputs($("projectMagnets"), {
    read: () => current.magnets,
    write: (magnets) => apply({ magnets }),
  });
  $("allMagnets").onclick = () => {
    apply({}, { magnets: true });
    $("projectMagnets-on").focus();
  };

  $("sharedHeight").onchange = (e) => {
    apply({ height: e.target.checked ? last : null });
    showHeight();
  };
  $("sharedHeightUnit").onchange = () => showHeight();
  height.onchange = () => {
    if (!height.value) return showHeight();
    const mm = +(height.valueAsNumber * scale()).toFixed(3);
    apply({ height: Math.min(168, Math.max(14, mm)) });
    showHeight();
  };
  $("allHeight").onclick = () => {
    apply({}, { height: true });
    $("sharedHeight").focus();
  };
  function showHeight() {
    const on = current.height != null;
    if (on) last = current.height;
    $("sharedHeight").checked = on;
    $("sharedHeightOptions").hidden = !on;
    height.min = 14 / scale();
    height.max = 168 / scale();
    height.value = +(last / scale()).toFixed(6);
  }

  const pitch = () => +grid.valueAsNumber.toFixed(2);
  grid.min = smallest;
  grid.max = largest;
  grid.oninput = showGrid;
  function showGrid() {
    const { valid } = grid.validity;
    $("gridButtons").hidden = valid && pitch() === current.pitch;
    $("applyGrid").disabled = !valid;
    $("gridWarning").textContent = valid
      ? gridWarning(parts(), pitch(), current.pitch)
      : `Enter ${smallest} to ${largest} mm.`;
  }
  function resetGrid() {
    grid.value = current.pitch;
    showGrid();
  }
  function applyGrid() {
    if (!grid.validity.valid || pitch() === current.pitch) return;
    apply({ pitch: pitch() });
    resetGrid();
    grid.focus();
  }
  $("applyGrid").onclick = applyGrid;
  $("cancelGrid").onclick = () => {
    resetGrid();
    grid.focus();
  };
  grid.onkeydown = (e) => {
    if (e.key === "Enter") applyGrid();
    if (e.key === "Escape") resetGrid();
  };

  // Offer to replace the values that single parts have of their own.
  function sync() {
    panel.querySelector("summary small").textContent = settingsNote(current);
    for (const [key, id] of [
      ["magnets", "allMagnets"],
      ["height", "allHeight"],
    ]) {
      const n = parts().filter((part) => overrides(part)[key]).length;
      $(id).hidden = !n || (key === "height" && current.height == null);
      $(id).textContent =
        n === 1
          ? `Also change 1 part with its own ${key}`
          : `Also change ${n} parts with their own ${key}`;
    }
    showGrid();
  }
  return {
    sync,
    // Show the settings of a project that was just opened.
    reset() {
      last = defaultBox.bodyMM;
      resetMagnets();
      showHeight();
      resetGrid();
      sync();
    },
  };
}
