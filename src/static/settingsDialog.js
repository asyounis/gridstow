import { magnetInputs } from "./magnets.js";
import { defaultBox } from "./defaults.js";
import { current, overrides } from "./projectSettings.js";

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
function setup() {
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
