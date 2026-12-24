// Text and keyboard helpers for people who can't see or drag the previews.
const cornerNames = ["Top left", "Top right", "Bottom right", "Bottom left"];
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
  const steps = validity.stepMismatch ? `, in steps of ${step || 1}` : "";
  const range =
    min && max
      ? ` from ${min} to ${max}`
      : min
        ? ` of ${min} or more`
        : max
          ? ` up to ${max}`
          : "";
  return `${name}: enter a number${range}${steps}.`;
}
// The label's own words, without the controls or the ? button inside it.
export function fieldName(input) {
  const text = [...(input.labels[0]?.childNodes ?? [])]
    .filter((node) => node.nodeType === 3)
    .map((node) => node.data.trim());
  return input.getAttribute("aria-label") ?? text.find(Boolean) ?? "This field";
}

export function layoutText(layout, { items, labels }) {
  if (!layout) return "Cutout layout";
  const { cols, rows, widthMM, depthMM, bad = [], joined = [] } = layout;
  const at = ({ x, y }) =>
    `centered ${round(x)} mm from the left and ${round(y)} mm from the top`;
  const partners = (i) =>
    (joined.find((group) => group.items.includes(i))?.items ?? [])
      .filter((j) => j !== i)
      .map((j) => items[j].name);
  return [
    `Cutout layout, ${cols} × ${rows} cells, ${size(widthMM, depthMM)}`,
    ...items.map(
      (item, i) =>
        `${item.name}, ${at(item)}, rotated ${round(item.angle)}°` +
        (item.group == null ? "" : `, in group ${item.group}`) +
        (partners(i).length
          ? `, joined with ${partners(i).join(" and ")}`
          : "") +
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
// Go back to the top where the page scrolls as a whole, which is where the
// folded sidebar shows. On larger screens each panel scrolls by itself.
export function pageTop() {
  if (document.getElementById("railBar").checkVisibility()) scrollTo(0, 0);
}
const usable = (el) =>
  el?.isConnected &&
  el !== document.body &&
  !el.disabled &&
  el.checkVisibility() &&
  !el.closest("[inert]");
// Put focus back after the focused control was hidden, disabled or replaced.
export function recoverFocus(...candidates) {
  if (usable(document.activeElement)) return;
  const el = candidates.find(usable);
  if (el) focusOn(el);
}
// A button can switch itself off, such as − at the smallest size. Then go to the
// number beside it, or else to the nearest control that still works.
export function keepFocus() {
  document.addEventListener(
    "click",
    ({ detail, target }) => {
      // Only for the keyboard. A tap must not open a phone's keyboard.
      const button = detail === 0 && target.closest?.("button");
      if (!button) return;
      const around = [];
      for (let el = button.parentElement; el; el = el.parentElement)
        around.push(el);
      const recover = () => {
        if (!button.disabled) return;
        for (const el of around)
          recoverFocus(
            ...el.querySelectorAll(
              el.matches(".step") ? "input" : "button, input, select, summary",
            ),
          );
      };
      // Judge right after the button's own handler. A timer alone can run so
      // late that it finds a button that is only off while it makes a file.
      window.addEventListener(
        "click",
        () => {
          if (button.disabled) setTimeout(recover);
        },
        { once: true },
      );
    },
    true,
  );
}
