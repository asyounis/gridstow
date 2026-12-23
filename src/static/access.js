// Text and keyboard helpers for people who can't see or drag the previews.
export const cornerNames = [
  "Top left",
  "Top right",
  "Bottom right",
  "Bottom left",
];
const directions = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};
const round = (n) => +n.toFixed(1);
const size = (w, h) => round(w) + " × " + round(h) + " mm";

// Arrow keys move by one unit, or ten with Shift. Other keys return null.
export function arrowMove({ key, shiftKey, altKey, ctrlKey, metaKey }) {
  if (!Object.hasOwn(directions, key) || altKey || ctrlKey || metaKey)
    return null;
  return directions[key].map((n) => n * (shiftKey ? 10 : 1));
}

// Turn a 3D part in 5° steps: tip, roll, or spin with Shift.
export function arrowTurn(e) {
  const move = arrowMove(e);
  if (!move) return null;
  const [x, y] = move.map((n) => 5 * Math.sign(n));
  if (y) return ["x", y];
  return [e.shiftKey ? "z" : "y", x];
}

export function clampPoint(point, [width, height]) {
  return [width, height].map((n, i) => Math.max(0, Math.min(n - 1, point[i])));
}

export function cornerText(index, point, [width, height]) {
  const [x, y] = [point[0] / width, point[1] / height].map((n) =>
    Math.round(n * 100),
  );
  return `${cornerNames[index]} corner, ${x}% across, ${y}% down`;
}

export function fieldProblem(label, { min, max, step, validity }) {
  const name = label.replace(/\s*\((?:mm|X|Y)\)\s*$/, "").trim();
  const steps = validity.stepMismatch ? `, in steps of ${step}` : "";
  return `${name}: enter a number from ${min} to ${max}${steps}.`;
}

export function layoutText(layout, { items, labels }) {
  if (!layout) return "Cutout layout";
  const { cols, rows, widthMM, depthMM, bad = [] } = layout;
  const at = ({ x, y }) =>
    `centered ${round(x)} mm from the left and ${round(y)} mm from the top`;
  return [
    `Cutout layout, ${cols} × ${rows} cells, ${size(widthMM, depthMM)}`,
    ...items.map(
      (item, i) =>
        `${item.name}, ${at(item)}, rotated ${round(item.angle)}°` +
        (bad.includes(i) ? ", too close to another cutout" : ""),
    ),
    ...labels
      .map((label, i) => [label, layout.labels?.[i]?.bad])
      .filter(([{ x }]) => x != null)
      .map(
        ([label, conflict]) =>
          `Label “${label.text}”, ${at(label)}, rotated ${round(label.angle)}°` +
          (conflict ? ", in conflict" : ""),
      ),
  ].join(". ");
}

export function previewText({ type, widthMM, depthMM, height, view }) {
  return (
    `${type} preview, ${size(widthMM, depthMM)}` +
    (height ? `, ${round(height)} mm tall` : "") +
    `, ${view} view`
  );
}

export const cellText = ({ layer, x, y }) =>
  `layer ${layer}, column ${x + 1}, row ${y + 1}`;

export function drawerText({ width, depth }, placed) {
  return [
    `Drawer, ${width} × ${depth} cells`,
    ...(placed.length
      ? placed.map(
          (p) =>
            `${p.spec.name}, ${cellText(p)}` +
            (p.error ? ", does not fit here" : ""),
        )
      : ["No parts placed"]),
  ].join(". ");
}

// Focus something that was just revealed, without moving the page under a mouse.
export function focusOn(el) {
  if (!el.matches("button, input, select, [tabindex]")) el.tabIndex = -1;
  el.focus({ preventScroll: true });
}
const usable = (el) =>
  el?.isConnected &&
  el !== document.body &&
  el.checkVisibility() &&
  !el.closest("[inert]");
// Put focus back after the focused control was hidden, disabled or replaced.
export function recoverFocus(...candidates) {
  if (usable(document.activeElement)) return;
  const el = candidates.find(usable);
  if (el) focusOn(el);
}
