// The Download models window, for saving several parts at once.
import { recoverFocus } from "./access.js";
import { job, cancelJob } from "./api.js";
import { buildModels, fileName, isEmpty } from "./models.js";
import { downloadBlob } from "./print.js";

const $ = (id) => document.getElementById(id);
const plural = (n) => n + " model" + (n === 1 ? "" : "s");
const channel = "models";
let project,
  rows = [],
  session = 0,
  busy = false;

// Update the buttons and return the ticked parts.
function sync() {
  const available = rows.filter(({ part }) => !isEmpty(part));
  const chosen = available.filter(({ box }) => box.checked);
  $("allModels").checked =
    !!available.length && chosen.length === available.length;
  $("allModels").indeterminate =
    !!chosen.length && chosen.length < available.length;
  $("allModels").disabled = !available.length;
  $("modelFields").disabled = busy;
  $("saveModels").disabled = busy || !chosen.length;
  $("saveModels").textContent = chosen.length
    ? "Download " + plural(chosen.length)
    : "Download";
  return chosen;
}

export function pickModels(current, thumbnails) {
  project = structuredClone(current);
  rows = project.parts.map((part, index) => {
    const label = document.createElement("label");
    const box = document.createElement("input");
    const img = new Image();
    const text = document.createElement("span");
    const note = document.createElement("small");
    box.type = "checkbox";
    box.disabled = isEmpty(part);
    box.checked = !box.disabled;
    img.alt = "";
    img.src = thumbnails[index];
    text.textContent = part.name;
    note.textContent = box.disabled
      ? "Cutout · Add an object to download this part"
      : part.type;
    text.append(note);
    label.append(box, img, text);
    return { part, box, note, label };
  });
  $("modelList").replaceChildren(...rows.map(({ label }) => label));
  $("modelStatus").textContent = "";
  sync();
  $("modelPicker").showModal();
}

$("modelList").onchange = sync;
$("allModels").onchange = (e) => {
  for (const { box } of rows) if (!box.disabled) box.checked = e.target.checked;
  sync();
};
$("cancelModels").onclick = () => $("modelPicker").close();
// Escape and browser Back close the dialog too, so stop the work here.
$("modelPicker").addEventListener("close", () => {
  session++;
  if (busy) cancelJob(channel);
  busy = false;
});
$("modelForm").onsubmit = async (e) => {
  e.preventDefault();
  const chosen = sync();
  if (busy || !chosen.length) return;
  const token = session;
  const from = document.activeElement;
  const format = $("modelForm").elements.modelFormat.value;
  for (const { part, note } of chosen) {
    note.textContent = part.type;
    note.classList.remove("error");
  }
  busy = true;
  sync();
  const status = $("modelStatus");
  try {
    const result = await buildModels(
      chosen.map(({ part }) => part),
      format,
      (op, data) => job(op, data, channel),
      (index) =>
        (status.textContent =
          "Preparing " + (index + 1) + " of " + chosen.length + "…"),
      () => token !== session,
    );
    if (!result) return;
    const { files, zip, errors } = result;
    if (zip)
      downloadBlob(
        new Blob([zip], { type: "application/zip" }),
        fileName(project.name) + " models.zip",
      );
    else if (files.length)
      downloadBlob(
        new Blob([files[0][1]], { type: "model/" + format }),
        files[0][0],
      );
    if (!errors.size) return $("modelPicker").close();
    for (const { part, note, box } of chosen) {
      const error = errors.get(part);
      // Leave only the failed parts selected for another try.
      box.checked = !!error;
      if (!error) continue;
      note.textContent = error;
      note.classList.add("error");
    }
    status.textContent =
      "Downloaded " +
      (chosen.length - errors.size) +
      " of " +
      plural(chosen.length) +
      ". Check the parts marked above.";
  } catch (error) {
    if (token === session) status.textContent = error.message;
  } finally {
    if (token === session) {
      busy = false;
      sync();
      recoverFocus(from);
    }
  }
};
