// Which layout action a key press stands for, if any.
const letters = { r: "rotate", d: "duplicate", h: "hideAbove", t: "view" };
const keys = {
  Delete: "remove",
  Backspace: "remove",
  Escape: "deselect",
  PageUp: "layerUp",
  PageDown: "layerDown",
};
const arrows = {
  ArrowLeft: "left",
  ArrowRight: "right",
  ArrowUp: "back",
  ArrowDown: "front",
};
export const needsSelection = new Set([
  "rotate",
  "duplicate",
  "remove",
  "deselect",
  ...Object.values(arrows),
]);

// Letters count only while the drawer has focus, because speech input can type
// stray letters. Holding a key repeats moves but nothing else.
export function hotkey(e, focused) {
  if (e.altKey) return;
  if (e.ctrlKey || e.metaKey)
    return e.key.toLowerCase() === "z" && !e.shiftKey ? "undo" : undefined;
  if (arrows[e.key]) {
    if (!e.shiftKey) return arrows[e.key];
    return { ArrowUp: "layerUp", ArrowDown: "layerDown" }[e.key];
  }
  if (e.repeat) return;
  return keys[e.key] ?? (focused ? letters[e.key.toLowerCase()] : undefined);
}
