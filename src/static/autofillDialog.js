// The Auto-fill window: measure a drawer, pick parts and preview a layout.
import { element, plural } from "./elements.js";
import { drawerText } from "./access.js";
import { plateGrid, settle } from "./arrangement.js";
import { autofill, headroom } from "./autofill.js";
import { longest } from "./engine/grid.js";
import { current } from "./projectSettings.js";

const $ = (id) => document.getElementById(id);
const dialog = $("autofill");
const scales = { mm: 1, cm: 10, in: 25.4 };
const most = 99;
const sides = ["fillWidth", "fillDepth"];
let parts, specs, done, last, result, timer;
let size = [],
  height = null,
  counts = new Map();

const round = (n) => +n.toFixed(2);
const scale = () => scales[$("fillUnit").value];
const plate = () => parts.find((part) => part.id === $("fillPlate").value);
const newDrawer = () => ({ dimensions: [...size], custom: true });

// What one side of a baseplate can measure. Round inward so that the rounded
// limits are still allowed.
function limits() {
  const [min, max] = [current.pitch, longest(current.pitch)].map(
    (mm) => +((mm / scale()) * 100).toFixed(6),
  );
  return [Math.ceil(min) / 100, Math.floor(max) / 100];
}
function showSizes() {
  const [min, max] = limits();
  const measured = !plate();
  $("fillMeasures").hidden = !measured;
  sides.forEach((id, i) => {
    Object.assign($(id), { min, max, disabled: !measured });
    $(id).value = size[i] ? round(size[i] / scale()) : "";
  });
  $("fillHeight").value = height ? round(height / scale()) : "";
}

function suggest() {
  clearTimeout(timer);
  timer = null;
  result = null;
  const base = plate();
  const wrong = !base && sides.find((id) => !$(id).validity.valid);
  const wanted = [...counts]
    .filter(([, count]) => count)
    .map(([part, count]) => ({ part, count }));
  let grid, text;
  if (wrong) {
    const [min, max] = limits();
    text = `Enter the width and depth of the drawer, from ${min} to ${max} ${$("fillUnit").value} each.`;
  } else if (!$("fillHeight").validity.valid)
    text = "Enter the height of the drawer, or leave it empty.";
  else {
    const design = base?.design ?? {
      ...newDrawer(),
      alignX: 1,
      alignY: 1,
      pitch: current.pitch,
    };
    grid = plateGrid({ design });
    const limit =
      height == null
        ? Infinity
        : headroom(
            height,
            base ? design : { style: "lightweight", magnets: current.magnets },
            base?.print?.tabs,
          );
    const stacking = $("fillStack").checked;
    result = {
      ...autofill(wanted, specs, grid, { stacking, limit }),
      plate: base?.id,
      drawer: base ? null : newDrawer(),
      unit: $("fillUnit").value,
    };
    const left = result.left.reduce((n, l) => n + l.count, 0);
    const placed = result.items.length;
    text = !wanted.length
      ? "Choose how many of each part you want."
      : left
        ? `${placed} of ${plural(placed + left, "part")} fit`
        : placed === 1
          ? "The part fits"
          : `All ${placed} parts fit`;
  }
  $("fillResult").textContent = text;
  for (const id of [...sides, "fillHeight"]) {
    const { value, validity } = $(id);
    // A side that is still empty isn't a mistake yet.
    const bad = !validity.valid && (value || validity.badInput);
    $(id).setAttribute("aria-invalid", String(!!bad));
  }
  $("fillResult").classList.toggle(
    "ok",
    !!result?.items.length && !result.left.length,
  );
  $("fillCells").textContent = grid
    ? `${grid.width} × ${grid.depth} cells`
    : "";
  $("useFill").disabled = !result?.items.length;
  showLeft();
  draw(grid);
}
function showLeft() {
  const left = result?.left ?? [];
  $("fillLeft").hidden = !left.length;
  $("fillLeft")
    .querySelector("ul")
    .replaceChildren(
      ...left.map(({ part, count, reason }) => {
        const row = element("li");
        row.append(
          element("b", specs.get(part).name + (count > 1 ? " ×" + count : "")),
          " " + reason,
        );
        return row;
      }),
    );
  const full = left.some((l) => l.full);
  $("fillTip").textContent = !full
    ? ""
    : $("fillStack").checked
      ? "Only parts with a stacking lip can carry others."
      : "Turn on Stack parts to use the space above parts with a stacking lip.";
}
// Seen from above, with the front of the drawer at the bottom. The tracks are
// half a cell wide, for half-size boxes.
function draw(grid) {
  const map = $("fillMap");
  map.hidden = $("fillFront").hidden = !grid;
  if (!grid) return;
  const placed = result ? settle(result.items, specs, grid) : [];
  map.style.setProperty("--columns", grid.width);
  map.style.setProperty("--rows", grid.depth);
  map.setAttribute("aria-label", drawerText(grid, placed));
  map.replaceChildren(
    ...placed.map((p) => {
      const tile = element("div");
      tile.append(element("span", p.spec.name));
      if (p.layer > 1) tile.append(element("small", "Layer " + p.layer));
      tile.title = p.spec.name + (p.layer > 1 ? " · Layer " + p.layer : "");
      tile.style.gridArea = `${2 * p.y + 1} / ${2 * p.x + 1} / span ${2 * p.d} / span ${2 * p.w}`;
      tile.style.margin = Math.min(2 * p.layer - 1, 9) + "px";
      tile.style.setProperty(
        "--part",
        parts.find((part) => part.id === p.item.part).design.bodyColor,
      );
      return tile;
    }),
  );
}
// Large drawers take a moment, so wait for a pause in typing or clicking.
function changed() {
  clearTimeout(timer);
  timer = setTimeout(suggest, 120);
}

function row(part, thumbnail) {
  const spec = specs.get(part.id);
  const li = element("li", "", spec.error ? "unusable" : "");
  const label = element("span", part.name);
  label.append(
    element(
      "small",
      spec.error
        ? spec.error[0].toUpperCase() + spec.error.slice(1)
        : `${spec.width} × ${spec.depth}` + (spec.lip ? " · Lip" : ""),
    ),
  );
  li.append(thumbnail(part), label);
  if (spec.error) return li;
  const step = element("div", "", "step");
  const less = element("button", "−"),
    more = element("button", "+"),
    input = element("input");
  less.type = more.type = "button";
  less.setAttribute("aria-label", "Fewer of " + part.name);
  more.setAttribute("aria-label", "More of " + part.name);
  Object.assign(input, { type: "number", min: 0, max: most, step: 1 });
  input.setAttribute("aria-label", "How many of " + part.name);
  function set(n) {
    counts.set(part.id, n);
    less.disabled = !n;
    more.disabled = n >= most;
    changed();
  }
  const show = () => (input.value = counts.get(part.id));
  less.onclick = () => {
    set(Math.max(0, counts.get(part.id) - 1));
    show();
  };
  more.onclick = () => {
    set(Math.min(most, counts.get(part.id) + 1));
    show();
  };
  input.oninput = () => {
    const n = input.valueAsNumber;
    set(Number.isFinite(n) ? Math.max(0, Math.min(most, Math.round(n))) : 0);
  };
  input.onblur = show;
  set(counts.get(part.id));
  show();
  step.append(less, input, more);
  li.append(step);
  return li;
}

$("fillPlate").onchange = () => {
  showSizes();
  changed();
};
sides.forEach((id, i) => {
  $(id).oninput = () => {
    size[i] = +($(id).valueAsNumber * scale()).toFixed(3) || null;
    changed();
  };
});
$("fillHeight").oninput = () => {
  height = +($("fillHeight").valueAsNumber * scale()).toFixed(3) || null;
  changed();
};
$("fillUnit").onchange = () => {
  showSizes();
  changed();
};
$("fillStack").onchange = changed;
$("cancelFill").onclick = () => dialog.close();
$("fillForm").onsubmit = (e) => {
  e.preventDefault();
  if (timer) suggest();
  if (!result?.items.length) return;
  dialog.close();
  done(result);
};
dialog.addEventListener("close", () => clearTimeout(timer));

// `use` gets the chosen { plate or drawer, unit, items, left }.
export function openAutofill(arrangement, project, thumbnail, use) {
  ({ parts, specs } = project);
  done = use;
  const plates = parts.filter((part) => part.type === "Baseplate");
  const usable = parts.filter((part) => part.type !== "Baseplate");
  // Measurements belong to one layout. Another one may be another drawer.
  if (last !== arrangement) {
    size = [];
    height = null;
    $("fillStack").checked = false;
  }
  last = arrangement;
  $("fillPlate").replaceChildren(
    ...plates.map((part) => {
      const { width, depth } = plateGrid(part);
      return new Option(`${part.name} (${width} × ${depth})`, part.id);
    }),
    new Option("New drawer: enter its size", ""),
  );
  $("fillPlate").value = arrangement.plate ?? plates[0]?.id ?? "";
  // Start from what the layout holds, or one of everything.
  const { items } = arrangement;
  counts = new Map(
    usable
      .filter((part) => !specs.get(part.id).error)
      .map(({ id }) => [
        id,
        items.length
          ? Math.min(most, items.filter((item) => item.part === id).length)
          : 1,
      ]),
  );
  showSizes();
  $("fillParts").replaceChildren(...usable.map((p) => row(p, thumbnail)));
  $("fillNoParts").hidden = !!usable.length;
  $("fillReplaces").hidden = !items.length;
  suggest();
  dialog.showModal();
}
