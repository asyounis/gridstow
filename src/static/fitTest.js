// The Fit test window, which makes a small print for trying magnet holes,
// pockets and labels.
import { recoverFocus } from "./access.js";
import { job } from "./api.js";
import { pla } from "./colors.js";
import { pictures } from "./engine/labelPictures.js";
import { pocketRange } from "./engine/fitTest.js";
import { fitTestRequest, magnetChoices, objects } from "./fitTestChoices.js";
import { downloadBlob, geometry } from "./print.js";
import { current } from "./projectSettings.js";
import { picture } from "./thumbnails.js";

const $ = (id) => document.getElementById(id);
const channel = "fit-test";
let ready = false,
  revision = 0,
  timer,
  choices;

// The choices in the form, as a job for the worker.
function read() {
  return fitTestRequest({
    pitch: current.pitch,
    magnets: $("testMagnets").checked
      ? choices[$("testMagnetSize").selectedIndex].magnets
      : null,
    object: $("testPocket").checked ? $("testObject").value : null,
    size: $("testSize").valueAsNumber,
    label: $("testLabel").checked
      ? { text: $("testText").value, picture: $("testPicture").value || null }
      : null,
  });
}
function status(text, error = false) {
  $("fitTestStatus").textContent = text;
  $("fitTestStatus").classList.toggle("error", error);
}
// Check the form and draw a new picture once typing pauses.
function refresh() {
  const token = ++revision;
  clearTimeout(timer);
  for (const id of ["testMagnets", "testPocket", "testLabel"])
    $(id).closest("section").lastElementChild.hidden = !$(id).checked;
  const { size } = objects[$("testObject").value];
  $("testSizeLabel").hidden = !!size;
  // A hidden field must not block the download.
  $("testSize").disabled = !!size || !$("testPocket").checked;
  $("saveFitTest").disabled = true;
  status("");
  timer = setTimeout(async () => {
    let geo;
    try {
      const { meshes } = await job("fit-test", read(), channel);
      if (token !== revision) return;
      geo = geometry(meshes.test, true);
      $("fitTestPicture").src = picture(geo, pla.Turquoise, 960, 480);
      $("saveFitTest").disabled = false;
    } catch (error) {
      if (token === revision) status(error.message, true);
    } finally {
      geo?.dispose();
    }
  }, 200);
}
async function download() {
  const token = revision,
    format = $("testFormat").value;
  $("saveFitTest").disabled = true;
  try {
    const bytes = await job("fit-test", { ...read(), format });
    if (token !== revision) return;
    downloadBlob(
      new Blob([bytes], { type: "model/" + format }),
      "gridstow-fit-test." + format,
    );
  } catch (error) {
    if (token === revision) status(error.message, true);
  } finally {
    if (token === revision) $("saveFitTest").disabled = false;
    recoverFocus($("saveFitTest"));
  }
}
function setup() {
  ready = true;
  $("testObject").append(
    ...Object.entries(objects).map(([id, { name }]) => new Option(name, id)),
  );
  $("testPicture").append(
    ...Object.entries(pictures).map(([id, { name }]) => new Option(name, id)),
  );
  $("testPicture").value = "socket";
  [$("testSize").min, $("testSize").max] = pocketRange;
  $("testSize").value = 10;
  $("fitTestForm").oninput = (e) => {
    if (e.target.id !== "testFormat") refresh();
  };
  $("fitTestForm").onsubmit = (e) => {
    e.preventDefault();
    if (!$("saveFitTest").disabled) download();
  };
  $("closeFitTest").onclick = () => $("fitTest").close();
  $("fitTest").addEventListener("close", () => {
    revision++;
    clearTimeout(timer);
  });
}
export function openFitTest() {
  if (!ready) setup();
  const { list, chosen } = magnetChoices(current.magnets);
  choices = list;
  $("testMagnetSize").replaceChildren(
    ...list.map(({ name }) => new Option(name)),
  );
  $("testMagnetSize").selectedIndex = chosen;
  refresh();
  $("fitTest").showModal();
}
