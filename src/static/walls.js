// The Walls and handles section of the baseplate panel.
import { defaults, fits, gripWidth, limits, margins } from "./engine/walls.js";
import { current } from "./projectSettings.js";

const fields = [
  ["height", "Wall height (mm)"],
  ["thickness", "Wall thickness (mm)"],
];
const mm = (n) => +n.toFixed(2) + " mm";

export function wallNote({ walls, style }, w, h) {
  const { height, handles } = walls,
    [x, y] = margins(walls);
  const notes = [
    `The walls are level with a box ${mm(height)} high` +
      (height % 7 ? "." : ` (${height / 7} U).`),
    x === y
      ? `They add ${mm(x)} on each side, outside the grid.`
      : `They add ${mm(x)} on the left and right and ${mm(y)} on the front and back, outside the grid.`,
  ];
  if (!fits(handles, w, h))
    notes.push(
      "This side is too short for a handle. Choose another side or none.",
    );
  else if (handles)
    notes.push(
      "Next to a handle, use boxes no higher than the walls, so your fingers fit.",
    );
  if (style !== "solid")
    notes.push(
      "A Lightweight floor bends under load. Use Solid for anything heavy.",
    );
  notes.push("A tray prints in one piece.");
  return notes.join(" ");
}

// A new tray has walls as high as the project's boxes, and handles on its
// shorter sides if a hand fits there.
export function newWalls(w, h) {
  const order = w >= h ? ["sides", "ends"] : ["ends", "sides"];
  return {
    ...defaults,
    height: current.height ?? defaults.height,
    handles: order.find((handles) => fits(handles, w, h)) ?? null,
  };
}

// `read` returns { walls, style } with walls null when off. `size` returns the
// plate without its walls.
export function wallInputs(root, { read, write, size }) {
  const id = (name) => root.id + "-" + name;
  root.innerHTML = `
    <summary>Walls and handles <small></small></summary>
    <label class="line">Carrying tray<input id="${id("on")}" type="checkbox"></label>
    <div class="wallOptions" hidden>
      <div class="pair">${fields
        .map(
          ([key, label]) =>
            `<label>${label}<input id="${id(key)}" type="number" min="${limits[key][0]}" max="${limits[key][1]}" step="any" required></label>`,
        )
        .join("")}</div>
      <h2>Handles</h2>
      <div class="segments" id="${id("handles")}" role="group" aria-label="Handles">
        <button type="button" data-handles="">None</button>
        <button type="button" data-handles="sides">Left, right</button>
        <button type="button" data-handles="ends">Front, back</button>
      </div>
      <p></p>
    </div>`;
  const $ = (name) => root.querySelector("#" + id(name));
  const options = root.querySelector(".wallOptions");
  // Remember the choice while the walls are switched off.
  let last;
  function sync() {
    const { walls, style } = read();
    $("on").checked = !!walls;
    options.hidden = !walls;
    if (!walls) return;
    last = walls;
    // Don't replace a partially typed number.
    for (const [key] of fields)
      if (document.activeElement !== $(key)) $(key).value = walls[key];
    const [w, h] = size();
    for (const button of $("handles").children) {
      const handles = button.dataset.handles || null,
        chosen = handles === walls.handles;
      button.setAttribute("aria-pressed", chosen);
      button.disabled =
        !chosen && !!handles && !gripWidth(handles === "sides" ? h : w);
    }
    options.querySelector("p").textContent = wallNote({ walls, style }, w, h);
  }
  $("on").onchange = (e) =>
    write(e.target.checked ? (last ?? newWalls(...size())) : null);
  for (const button of $("handles").children)
    button.onclick = () =>
      write({ ...read().walls, handles: button.dataset.handles || null });
  for (const [key] of fields) {
    const input = $(key);
    input.oninput = () => {
      if (input.validity.valid)
        write({ ...read().walls, [key]: input.valueAsNumber });
    };
    input.onblur = sync;
    input.onkeydown = (e) => {
      if (e.key === "Enter") input.blur();
    };
  }
  return () => {
    if (!read().walls) last = undefined;
    sync();
  };
}
