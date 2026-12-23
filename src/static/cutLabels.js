// The text labels of a cutout tray: the panel section and dragging them on the
// board. cutout.js passes in what the two share.
import { pitchOf } from "./engine/plan.js";
import { touch } from "./touch.js";

const $ = (id) => document.getElementById(id);
const clamp = (value, min, max) => Math.max(min, Math.min(value, max));

// The middle of a new row of cells in front of the tray.
export const rowCenter = ({ widthMM, depthMM }, design) => ({
  x: widthMM / 2,
  y: depthMM + pitchOf(design) / 2,
});

export function labelEditor({
  config,
  layout,
  refresh,
  liveNumber,
  positionField,
  edit,
  focusLabel,
  drawRing,
}) {
  let index = 0,
    selected = false;
  const labels = () => config().labels;
  const current = () => labels()[index];
  const board = $("layout");
  const text = $("cutLabelText");
  const list = $("cutLabelList");

  const styles = $("cutLabelStyle").children;
  for (const button of styles) {
    button.onclick = () => {
      current().style = button.dataset.style;
      refresh();
    };
  }

  function sync() {
    index = clamp(index, 0, Math.max(0, labels().length - 1));
    $("addCutLabel").disabled = !config().items.length || labels().length >= 32;
    $("addLabelRow").disabled = !layout() || layout().rows >= 12;
    $("labelCount").textContent = labels().length || "None";
    $("cutLabelFields").hidden = !current();
    if (!current()) return;
    list.replaceChildren(
      ...labels().map((label, i) => new Option(label.text, i)),
    );
    list.selectedIndex = index;
    const style = current().style ?? "flush";
    for (const button of styles)
      button.setAttribute("aria-pressed", button.dataset.style === style);
    $("cutLabelHint").textContent = {
      flush: "Text sits level with the surface.",
      engraved: "Text sits 0.6 mm below the surface.",
      extruded: "Text rises 0.6 mm above the surface and may affect stacking.",
    }[style];
    if (document.activeElement !== text) text.value = current().text;
    if (document.activeElement !== $("cutLabelSize"))
      $("cutLabelSize").value = current().size;
    if (document.activeElement !== $("cutLabelAngle"))
      $("cutLabelAngle").value = current().angle;
  }
  function select(i) {
    index = i;
    selected = true;
    focusLabel();
    $("cutLabels").open = true;
    sync();
    const panel = $("design");
    if (panel.scrollHeight > panel.clientHeight) {
      const offset =
        $("cutLabels").getBoundingClientRect().top -
        panel.getBoundingClientRect().top;
      if (offset < 0 || offset + 300 > panel.clientHeight)
        panel.scrollTop += offset - 16;
    }
  }
  $("addCutLabel").onclick = () => {
    labels().push({ text: "Label", size: 5, angle: 0, style: "flush" });
    select(labels().length - 1);
    refresh();
    text.focus();
    text.select();
  };
  $("removeLabel").onclick = () => {
    labels().splice(index, 1);
    refresh();
  };
  $("addLabelRow").onclick = () => {
    const { cols, rows } = layout();
    config().frame = { cols, rows: rows + 1 };
    Object.assign(current(), rowCenter(layout(), config()));
    select(index);
    refresh();
  };
  $("placeLabel").onclick = () => {
    delete current().x;
    delete current().y;
    select(index);
    refresh();
  };
  list.onchange = () => {
    select(list.selectedIndex);
    draw();
  };
  text.oninput = () => {
    if (!text.value.trim()) return;
    current().text = text.value;
    edit();
  };
  text.onblur = () => {
    if (current()) text.value = current().text;
  };
  text.onkeydown = (e) => {
    if (e.key === "Enter") text.blur();
  };
  for (const [id, key] of [
    ["cutLabelSize", "size"],
    ["cutLabelAngle", "angle"],
  ]) {
    liveNumber(
      $(id),
      () => current()?.[key],
      (n) => {
        current()[key] = n;
        if (key === "angle") previewRotation(n);
      },
    );
  }

  for (const [id, key] of [
    ["cutLabelX", "x"],
    ["cutLabelY", "y"],
  ])
    positionField(
      $(id),
      () => current()?.[key],
      (n) => (current()[key] = n),
    );

  function draw() {
    board.querySelectorAll("[data-label]").forEach((g) => g.remove());
    if (!layout()?.labels || !board.clientWidth) return;
    const pixel = 1 / board.getScreenCTM().a;
    layout().labels.forEach(({ width, height, paths, bad }, i) => {
      const label = labels()[i];
      if (!label || label.x == null) return;
      const g = document.createElementNS(board.namespaceURI, "g");
      g.dataset.label = i;
      g.setAttribute("transform", transform(label));
      const active = selected && i === index;
      const color = bad ? "var(--red)" : "var(--ink)";
      const path = paths.map((points) => "M" + points.join("L") + "Z").join("");
      // Use the same vector contours as the printed inlay.
      g.innerHTML = `<rect x="${-width / 2}" y="${-height / 2}" width="${width}" height="${height}" fill="transparent" stroke="${bad || active ? color : "none"}" stroke-width="${pixel * 1.6}" stroke-dasharray="${pixel * 4} ${pixel * 2}"/>
        <path d="${path}" fill="${bad ? color : config().textColor}" fill-rule="evenodd" stroke="var(--ink)" stroke-width="${pixel * 0.55}" paint-order="stroke"/>`;
      if (active) {
        // The clear circle makes the corner big enough for a finger.
        g.innerHTML += `<circle data-resize="true" cx="${width / 2}" cy="${height / 2}" r="${pixel * (touch ? 18 : 6)}" fill="transparent"/>
          <circle data-resize="true" cx="${width / 2}" cy="${height / 2}" r="${pixel * 6}" fill="${color}" stroke="white" stroke-width="${pixel * 1.5}"><title>Resize label</title></circle>`;
      }
      board.append(g);
    });
    if (selected) drawRing();
  }
  function transform(label, scale = 1) {
    return `translate(${label.x} ${label.y}) rotate(${label.angle}) scale(${scale})`;
  }
  function previewRotation(angle) {
    board
      .querySelector(`[data-label="${index}"]`)
      ?.setAttribute("transform", transform({ ...current(), angle }));
    if (selected)
      $("turnHandle")?.setAttribute("transform", `rotate(${angle})`);
  }
  // Start dragging a label or its corner. Returns a function that gives the new
  // position or size for each move, or null if no label was hit.
  function start(e, point) {
    const g = e.target.closest("[data-label]");
    if (!g) return null;
    const resizing = e.target.hasAttribute("data-resize");
    select(+g.dataset.label);
    draw();
    const origin = { ...current() };
    const distance = (p) => Math.hypot(p.x - origin.x, p.y - origin.y);
    const initial = Math.max(0.01, distance(point));
    return (p) => {
      let next;
      if (resizing) {
        next = {
          size: +clamp((origin.size * distance(p)) / initial, 2, 40).toFixed(2),
        };
        $("cutLabelSize").value = next.size;
      } else {
        next = {
          x: clamp(origin.x + p.x - point.x, 0, layout().widthMM),
          y: clamp(origin.y + p.y - point.y, 0, layout().depthMM),
        };
      }
      board
        .querySelector(`[data-label="${index}"]`)
        ?.setAttribute(
          "transform",
          transform(
            { ...origin, ...next },
            (next.size ?? origin.size) / origin.size,
          ),
        );
      return next;
    };
  }
  return {
    sync,
    draw,
    start,
    current,
    previewRotation,
    get active() {
      return selected && current()?.x != null;
    },
    deselect() {
      selected = false;
    },
    reset() {
      index = 0;
      selected = false;
    },
  };
}
