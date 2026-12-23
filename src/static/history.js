// Undo and redo for the open project. Every change is saved through one place,
// so the history keeps a copy of the whole project for each step. Copies share
// everything that didn't change, which keeps long histories small.

const plain = (value) => value !== null && typeof value === "object";

// Return `next`, but reuse every piece of `old` that is equal to it. Unchanged
// parts stay the same objects, so their cached pictures and sizes still apply.
export function share(old, next) {
  if (old === next || !plain(old) || !plain(next)) return next;
  if (Array.isArray(old) !== Array.isArray(next)) return next;
  let same;
  if (Array.isArray(next)) {
    // Look for a moved entry by its id, or by how far the list shifted.
    const ids = new Map(old.filter((x) => x?.id).map((x) => [x.id, x]));
    const shift = old.length - next.length;
    next.forEach((value, i) => {
      const match = value?.id ? ids.get(value.id) : old[i];
      next[i] = share(match, value);
      if (!shift || value?.id || next[i] === match) return;
      const moved = old[i + shift];
      if (plain(moved) && share(moved, value) === moved) next[i] = moved;
    });
    same = !shift && next.every((value, i) => value === old[i]);
  } else {
    const keys = Object.keys(next);
    for (const key of keys) next[key] = share(old[key], next[key]);
    same =
      keys.length === Object.keys(old).length &&
      keys.every((key) => Object.hasOwn(old, key) && next[key] === old[key]);
  }
  return same ? old : next;
}

// One step is everything that follows from one action: a click, a drag, or an
// edit of one field until it is left. Results that arrive later, such as the
// places found for new pockets, belong to the action that asked for them.
export function createHistory(limit = 100) {
  let past = [],
    future = [],
    present,
    fresh = false,
    field = null;
  function travel(from, to) {
    if (!from.length) return null;
    to.push(present);
    present = from.pop();
    fresh = false;
    field = null;
    return structuredClone(present);
  }
  return {
    reset(project) {
      past = [];
      future = [];
      present = structuredClone(project);
      fresh = false;
      field = null;
    },
    // The user starts an action. Actions in the same field continue the last.
    begin(key = null) {
      if (key === null || key !== field) fresh = true;
      field = key;
    },
    // The field was left, so the next edit of it is a new step.
    end() {
      field = null;
    },
    // The action only opened something, so nothing it causes is an edit.
    settle() {
      fresh = false;
    },
    record(project) {
      const next = share(present, structuredClone(project));
      if (next === present) return;
      if (fresh) {
        past.push(present);
        if (past.length > limit) past.shift();
        future = [];
        fresh = false;
      }
      present = next;
    },
    undo: () => travel(past, future),
    redo: () => travel(future, past),
    get canUndo() {
      return past.length > 0;
    },
    get canRedo() {
      return future.length > 0;
    },
  };
}

const notText = ["range", "checkbox", "radio", "color", "file", "button"];
const isField = ({ localName }) =>
  ["input", "select", "textarea"].includes(localName);
const isText = (el) =>
  el.localName === "textarea" ||
  (el.localName === "input" && !notText.includes(el.type));

// Tell the history when the user starts an action. Returns whether a pointer is
// held down, and whether the browser should undo the typing in a field itself.
export function watchActions(history, root) {
  let pressed = false,
    held = false,
    typed = null;
  const listen = (type, fn) => root.addEventListener(type, fn, true);
  const begin = ({ target }) => history.begin(isField(target) ? target : null);
  listen("pointerdown", (e) => {
    pressed = held = true;
    begin(e);
  });
  for (const type of ["pointerup", "pointercancel"])
    listen(type, () => (held = false));
  listen("keydown", (e) => {
    // Holding a key is one action. Shortcuts and Tab don't edit anything.
    if (e.repeat || e.ctrlKey || e.metaKey) return;
    if (["Tab", "Shift", "Control", "Alt", "Meta"].includes(e.key)) return;
    pressed = true;
    begin(e);
  });
  listen("click", (e) => {
    // Assistive technology can click without pressing anything first.
    if (!pressed) begin(e);
    pressed = false;
  });
  listen("input", (e) => {
    if (isText(e.target)) typed = e.target;
    begin(e);
  });
  listen("change", (e) => {
    typed = null;
    begin(e);
    history.end();
  });
  listen("focusout", () => (typed = null));
  return {
    held: () => held,
    typing: (target) => typed !== null && typed === target,
  };
}

// Which way a key press goes through the history, if any.
export function historyKey({ key, ctrlKey, metaKey, shiftKey, altKey }) {
  if (altKey || !(ctrlKey || metaKey)) return;
  const letter = key.toLowerCase();
  if (letter === "z") return shiftKey ? "redo" : "undo";
  if (letter === "y" && ctrlKey && !shiftKey) return "redo";
}

// What to show after a step, so the change is in view. `open` and the result
// hold the id of a part, or the index of a layout, or neither. Both projects
// must share what is unchanged between them.
export function viewAfter(before, after, open) {
  const old = new Map(before.parts.map((part) => [part.id, part]));
  const edited = after.parts.filter((part) => {
    const was = old.get(part.id);
    return !was || was.design !== part.design || was.print !== part.print;
  });
  const [a, b] = [before.arrangements, after.arrangements];
  const first = Array.from({ length: Math.max(a.length, b.length) }).findIndex(
    (_, i) => a[i] !== b[i],
  );
  const added = b.length > a.length,
    removed = b.length < a.length;

  let { part, layout = -1 } = open;
  if (!after.parts.some(({ id }) => id === part)) part = undefined;
  if (removed && layout >= first) layout = layout === first ? -1 : layout - 1;
  const stay = { part, layout };
  if (added) return { part: undefined, layout: first };
  if (before.settings !== after.settings) return stay;
  if (layout >= 0 && a[layout] !== b[layout] && !removed) return stay;
  if (edited.length)
    return edited.length > 1 || edited[0].id === part
      ? stay
      : { part: edited[0].id, layout: -1 };
  const moved =
    first >= 0 &&
    !removed &&
    after.parts.length === before.parts.length &&
    (a[first].items !== b[first].items || a[first].plate !== b[first].plate);
  return moved ? { part: undefined, layout: first } : stay;
}
