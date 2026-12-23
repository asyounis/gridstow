// The editor for risers, which lift short bins to the height of taller ones.
import { centered, numberInputs, previewPlan } from "./box.js";
import { filamentPicker } from "./filaments.js";
import { magnetInputs } from "./magnets.js";
import {
  current,
  differs,
  lifted,
  ownsMagnets,
  riserNote,
  sharedHeight,
} from "./projectSettings.js";
import { geometry } from "./print.js";
import { lowest } from "./engine/plan.js";

export async function riserGeometry(riser, channel = "riser") {
  const { meshes, holeZ } = await previewPlan("riser", riser, channel);
  return centered(geometry(meshes.riser, true, holeZ), riser);
}

export function riserInputs(riser, update, units) {
  const $ = (id) => document.getElementById(id);
  const controls = numberInputs("riser", riser, update, [
    ["riserSize", "width", "Width (X)", 1, 12, 1],
    ["riserSize", "depth", "Depth (Y)", 1, 12, 1],
    ["riserThickness", "wall", "Wall", 0.8, 3, 0.1],
  ]);
  const unit = $("riserUnit");
  const scale = () => (unit.value === "U" ? 7 : units[unit.value].scale);
  const shared = () => sharedHeight("Riser", riser, current.height);
  const heights = [
    ["bodyMM", "Riser", lowest],
    ["binMM", "Bin on top", 14],
  ].map(([key, label, min]) => {
    const div = document.createElement("div");
    div.innerHTML = `<label for="riser-${key}">${label}</label><div class="step"><button aria-label="Decrease ${label} height">−</button><input id="riser-${key}" type="number" step="any"><button aria-label="Increase ${label} height">+</button></div>`;
    $("riserHeights").append(div);
    const input = div.querySelector("input");
    const shown = (mm) => +(mm / scale()).toFixed(6);
    function sync(editing) {
      input.min = shown(min);
      input.max = shown(168);
      if (editing !== input) input.value = shown(riser[key]);
      input.previousElementSibling.disabled = riser[key] <= min;
      input.nextElementSibling.disabled = riser[key] >= 168;
    }
    function set(mm, editing) {
      const value = +Math.min(168, Math.max(min, mm)).toFixed(3);
      const changed = value !== riser[key];
      if (changed) {
        riser[key] = value;
        if (key === "bodyMM") riser.ownHeight = value !== shared();
        // While it follows the project, the riser makes up the difference.
        else if (riser.ownHeight === false)
          riser.bodyMM = shared() ?? riser.bodyMM;
      }
      syncHeights(editing);
      if (changed) update();
    }
    const step = (sign) =>
      set(
        riser[key] +
          sign * (unit.value === "U" ? 7 : units[unit.value].step * scale()),
      );
    input.oninput = () => {
      if (input.value && input.validity.valid)
        set(input.valueAsNumber * scale(), input);
    };
    input.onblur = () => {
      if (input.value && !input.validity.valid)
        set(input.valueAsNumber * scale());
      else syncHeights();
    };
    input.onkeydown = (e) => {
      if (e.key === "Enter") input.blur();
      if (["ArrowUp", "ArrowDown"].includes(e.key)) {
        e.preventDefault();
        step(e.key === "ArrowUp" ? 1 : -1);
      }
    };
    input.previousElementSibling.onclick = () => step(-1);
    input.nextElementSibling.onclick = () => step(1);
    return sync;
  });
  function syncHeights(editing) {
    heights.forEach((sync) => sync(editing));
    $("riserReadout").textContent = lifted(riser) + " mm with rim";
    $("riserNote").textContent = riserNote(riser, current.height);
    const set = current.height != null;
    $("riserFollow").hidden = !set || riser.ownHeight === false;
    $("riserFollows").hidden = !set || riser.ownHeight !== false;
  }
  unit.onchange = () => syncHeights();
  $("riserFollow").onclick = () => {
    riser.ownHeight = false;
    riser.freeMM ??= riser.bodyMM;
    riser.bodyMM = shared();
    syncHeights();
    update();
    $("riser-bodyMM").focus();
  };
  controls.push(
    magnetInputs($("riserMagnets"), {
      read: () => riser.magnets,
      write(magnets) {
        riser.magnets = magnets;
        riser.ownMagnets = differs(magnets);
        update();
      },
      own: () => ownsMagnets(riser),
      style: () => "riser",
    }),
  );
  const syncColor = filamentPicker($("riserColor"), (hex) => {
    riser.bodyColor = hex;
    update();
  });
  return (savedUnit = "U") => {
    unit.value = savedUnit;
    controls.forEach((sync) => sync());
    syncColor(riser.bodyColor);
    syncHeights();
  };
}
