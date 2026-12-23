// The Magnets section, used by every part and by the project settings.
import {
  limits,
  magnetHole,
  measures,
  plateBase,
  sizes,
  standard,
  widest,
} from "./engine/magnets.js";
import { current } from "./projectSettings.js";

const titles = { "6x2": "6 × 2 mm (Gridfinity standard)" };
const fields = [
  ["diameter", "Diameter (mm)"],
  ["thickness", "Thickness (mm)"],
  ["side", "Extra width (mm)"],
  ["extra", "Extra depth (mm)"],
];

// What the holes will look like, in a sentence.
export function magnetNote(magnets, style) {
  const { diameter, depth } = magnetHole(magnets);
  const holes = `Holes are ${diameter} mm wide and ${depth} mm deep, four per cell. `;
  if (!style) return holes + "They open at the bottom of the feet.";
  if (style === "riser")
    return holes + "They open under the feet and in the sockets on top.";
  const added = plateBase(style, { depth }) - plateBase(style, null);
  return (
    holes + `They make the plate ${+added.toFixed(3)} mm thicker underneath.`
  );
}

// Fill a Magnets section. `read` returns the saved choice, or null when off.
// Parts also pass `own`, which tells if they override the project setting.
export function magnetInputs(root, { read, write, own, style }) {
  const id = (name) => root.id + "-" + name;
  // On a part the section folds. The project settings show it open.
  root.innerHTML = `
    ${root.matches("details") ? "<summary>Magnets <small></small></summary>" : "<h2>Magnets</h2>"}
    <label class="line">Magnet holes<input id="${id("on")}" type="checkbox"></label>
    <div class="magnetOptions" hidden>
      <label>Magnet size<select id="${id("size")}">${Object.entries(sizes)
        .map(
          ([key, { diameter, thickness }]) =>
            `<option value="${key}">${titles[key] ?? `${diameter} × ${thickness} mm`}</option>`,
        )
        .join("")}<option value="other">Other</option></select></label>
      <div class="pair" hidden>${fields
        .map(
          ([key, label]) =>
            `<label>${label}<input id="${id(key)}" type="number" min="${limits[key][0]}" max="${limits[key][1]}" step="any" required></label>`,
        )
        .join("")}</div>
      <p></p>
    </div>
    <p id="${id("follows")}" class="follows" hidden>Follows the project settings.</p>
    <button id="${id("follow")}" class="follow" type="button" hidden>Restore project default</button>`;
  const $ = (name) => root.querySelector("#" + id(name));
  const options = root.querySelector(".magnetOptions");
  // Remember the choice while the holes are switched off.
  const initial = () => (own && current.magnets) || { size: standard };
  let last = initial();
  function sync() {
    const magnets = read();
    $("on").checked = !!magnets;
    if (own) {
      $("follow").hidden = !own();
      $("follows").hidden = own() || !current.magnets;
    }
    options.hidden = !magnets;
    if (!magnets) return;
    last = magnets;
    $("size").value = magnets.size;
    options.querySelector(".pair").hidden = magnets.size !== "other";
    const values = measures(magnets);
    $("side").max = Math.min(limits.side[1], widest - values.diameter);
    // Don't replace a partially typed number.
    for (const [key] of fields)
      if (document.activeElement !== $(key)) $(key).value = values[key];
    options.querySelector("p").textContent = magnetNote(magnets, style?.());
  }
  function change(magnets) {
    write(magnets);
    sync();
  }
  $("follow").onclick = () => {
    change(structuredClone(current.magnets));
    $("on").focus();
  };
  $("on").onchange = (e) => change(e.target.checked ? last : null);
  $("size").onchange = (e) => {
    const size = e.target.value;
    // Start from the size that was selected before.
    change(size === "other" ? { size, ...measures(last) } : { size });
  };
  for (const [key] of fields) {
    const input = $(key);
    input.oninput = () => {
      if (!input.validity.valid) return;
      const next = { ...read(), [key]: input.valueAsNumber };
      next.side = Math.min(next.side, +(widest - next.diameter).toFixed(3));
      change(next);
    };
    input.onblur = sync;
    input.onkeydown = (e) => {
      if (e.key === "Enter") input.blur();
    };
  }
  return () => {
    if (!read()) last = initial();
    sync();
  };
}
