import { magnetInputs } from "./magnets.js";
import { defaultBox } from "./defaults.js";
import { largest, smallest, standard } from "./engine/grid.js";
import { current, overrides, plateSize } from "./projectSettings.js";

const $ = (id) => document.getElementById(id);
let draft, parts, sync;

function showOwn() {
  for (const [key, line, word] of [
    ["magnets", "allMagnetsLine", "magnets"],
    ["height", "allHeightLine", "height"],
  ]) {
    const n = parts.filter((part) => overrides(part)[key]).length;
    $(line).hidden = !n || (key === "height" && draft.height == null);
    $(line).querySelector("span").textContent =
      `Also change ${n} part${n === 1 ? "" : "s"} with ${n === 1 ? "its" : "their"} own ${word}`;
  }
}
function showHeight() {
  const on = draft.height != null,
    input = $("sharedHeightValue"),
    scale = +$("sharedHeightUnit").value;
  $("sharedHeight").checked = on;
  $("sharedHeightOptions").hidden = !on;
  // A hidden field must not block saving.
  input.disabled = !on;
  input.min = 14 / scale;
  input.max = 168 / scale;
  input.value = +((draft.height ?? defaultBox.bodyMM) / scale).toFixed(6);
  showOwn();
}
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
function showGrid() {
  $("gridWarning").textContent = gridWarning(parts, draft.pitch, current.pitch);
}
function setup() {
  $("gridSize").min = smallest;
  $("gridSize").max = largest;
  $("gridSize").oninput = ({ target }) => {
    if (!target.validity.valid) return;
    draft.pitch = +target.valueAsNumber.toFixed(2);
    showGrid();
  };
  sync = magnetInputs($("projectMagnets"), {
    read: () => draft.magnets,
    write: (magnets) => (draft.magnets = magnets),
  });
  $("cancelSettings").onclick = () => $("projectSettings").close();
  let last = defaultBox.bodyMM;
  $("sharedHeight").onchange = (e) => {
    last = draft.height ?? last;
    draft.height = e.target.checked ? last : null;
    showHeight();
  };
  $("sharedHeightUnit").onchange = showHeight;
  $("sharedHeightValue").oninput = ({ target }) => {
    if (target.validity.valid)
      draft.height = +(
        target.valueAsNumber * +$("sharedHeightUnit").value
      ).toFixed(3);
  };
}

// Resolves to the new settings, or null when cancelled.
export function editSettings(list) {
  if (!sync) setup();
  parts = list;
  draft = structuredClone({ ...current });
  const dialog = $("projectSettings");
  $("allMagnets").checked = $("allHeight").checked = false;
  sync();
  showHeight();
  $("gridSize").value = draft.pitch;
  showGrid();
  dialog.returnValue = "";
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.onclose = () =>
      resolve(
        dialog.returnValue === "save"
          ? {
              settings: draft,
              all: {
                magnets: $("allMagnets").checked,
                height: draft.height != null && $("allHeight").checked,
              },
            }
          : null,
      );
  });
}
