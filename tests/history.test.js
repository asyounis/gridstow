import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createHistory,
  historyKey,
  share,
  viewAfter,
  watchActions,
} from "../src/static/history.js";

const part = (id, width = 1) => ({
  id,
  name: id,
  design: {
    width,
    points: [
      [0, 0],
      [width, 1],
    ],
  },
  print: { bed: 220 },
});
const layout = (name, ...items) => ({ name, plate: "p", items });
const project = () => ({
  name: "Desk",
  settings: { pitch: 42 },
  parts: [part("a"), part("b"), part("c")],
  arrangements: [layout("One"), layout("Two"), layout("Three")],
});
// Change a copy, then share what stayed the same, as the app does.
function change(before, edit) {
  const next = structuredClone(before);
  edit(next);
  return share(before, next);
}

test("sharing keeps equal content and reuses unchanged pieces", () => {
  const before = project();
  assert.equal(share(before, structuredClone(before)), before);
  const next = change(before, (p) => (p.parts[1].design.width = 5));
  assert.equal(next.parts[1].design.width, 5);
  assert.equal(before.parts[1].design.width, 1);
  assert.equal(next.parts[0], before.parts[0]);
  assert.equal(next.parts[1].print, before.parts[1].print);
  assert.equal(next.arrangements, before.arrangements);
});
test("sharing follows entries that moved in a list", () => {
  const before = project();
  const less = change(before, (p) => {
    p.parts.shift();
    p.arrangements.shift();
  });
  assert.deepEqual(less.parts, before.parts.slice(1));
  assert.equal(less.parts[0], before.parts[1]);
  assert.equal(less.arrangements[0], before.arrangements[1]);
  const more = share(less, structuredClone(before));
  assert.deepEqual(more, before);
  assert.equal(more.arrangements[2], less.arrangements[1]);
  // An entry that also changed must not turn into the one it came from.
  const edited = change(before, (p) => {
    p.arrangements.shift();
    p.arrangements[0].name = "New";
  });
  assert.deepEqual(
    edited.arrangements.map(({ name }) => name),
    ["New", "Three"],
  );
});
test("sharing notices removed keys, null and changed types", () => {
  for (const [old, next] of [
    [{ a: 1, b: 2 }, { a: 1 }],
    [{ a: 1 }, { b: 1 }],
    [{ a: { b: 1 } }, { a: null }],
    [{ a: null }, { a: { b: 1 } }],
    [{ a: [] }, { a: {} }],
    [[1, 2], [2]],
    [[], [undefined]],
  ]) {
    const copy = structuredClone(next);
    const result = share(old, next);
    assert.notEqual(result, old);
    assert.deepEqual(result, copy);
  }
});

function setup(limit) {
  const history = createHistory(limit);
  history.reset({ n: 0 });
  const edit = (n, key) => {
    history.begin(key);
    history.record({ n });
  };
  return { history, edit };
}
test("undo and redo walk through the steps", () => {
  const { history, edit } = setup();
  assert.equal(history.undo(), null);
  edit(1);
  edit(2);
  assert.deepEqual(history.undo(), { n: 1 });
  assert.deepEqual(history.undo(), { n: 0 });
  assert.equal(history.undo(), null);
  assert(!history.canUndo && history.canRedo);
  assert.deepEqual(history.redo(), { n: 1 });
  assert.deepEqual(history.redo(), { n: 2 });
  assert.equal(history.redo(), null);
  assert(history.canUndo && !history.canRedo);
});
test("a new edit drops the steps that were undone", () => {
  const { history, edit } = setup();
  edit(1);
  history.undo();
  edit(5);
  assert(!history.canRedo);
  assert.deepEqual(history.undo(), { n: 0 });
});
test("edits of one field are one step until it is left", () => {
  const { history, edit } = setup();
  const field = {};
  edit(1, field);
  edit(12, field);
  history.end();
  edit(3, field);
  assert.deepEqual(history.undo(), { n: 12 });
  assert.deepEqual(history.undo(), { n: 0 });
});
test("late results join the step that caused them and keep redo", () => {
  const { history, edit } = setup();
  edit(1);
  history.record({ n: 1, placed: true });
  edit(2);
  assert.deepEqual(history.undo(), { n: 1, placed: true });
  history.record({ n: 1, placed: true, checked: true });
  assert.deepEqual(history.redo(), { n: 2 });
  assert.deepEqual(history.undo(), { n: 1, placed: true, checked: true });
});
test("saving without a change adds nothing", () => {
  const { history, edit } = setup();
  edit(0);
  assert(!history.canUndo);
  edit(1);
  history.undo();
  edit(0);
  assert(history.canRedo);
});
test("opening something is not a step", () => {
  const { history, edit } = setup();
  edit(1);
  history.begin();
  history.settle();
  history.record({ n: 1, tidied: true });
  assert.deepEqual(history.undo(), { n: 0 });
});
test("steps are copies, are limited, and end with the project", () => {
  const { history, edit } = setup(2);
  const live = { n: 1, list: [1] };
  history.begin();
  history.record(live);
  live.list.push(2);
  edit(2);
  const back = history.undo();
  assert.deepEqual(back, { n: 1, list: [1] });
  back.list.push(3);
  history.redo();
  assert.deepEqual(history.undo(), { n: 1, list: [1] });
  edit(3);
  edit(4);
  edit(5);
  assert(history.undo() && history.undo());
  assert.equal(history.undo(), null);
  history.reset({ n: 9 });
  assert(!history.canUndo && !history.canRedo);
});

function page() {
  const root = new EventTarget();
  const { history } = setup();
  const actions = watchActions(history, root);
  let n = 0;
  return {
    history,
    actions,
    save: () => history.record({ n: ++n }),
    fire(type, target = { localName: "button" }, props = {}) {
      const e = new Event(type);
      Object.defineProperty(e, "target", { value: target });
      root.dispatchEvent(Object.assign(e, props));
    },
    steps() {
      let count = 0;
      while (history.undo()) count++;
      return count;
    },
  };
}
const slider = { localName: "input", type: "range" };
const number = { localName: "input", type: "number" };
test("dragging a slider is one step, and the next drag another", () => {
  const p = page();
  for (let drag = 0; drag < 2; drag++) {
    p.fire("pointerdown", slider);
    assert(p.actions.held());
    for (let i = 0; i < 3; i++) {
      p.fire("input", slider);
      p.save();
    }
    p.fire("pointerup", slider);
    p.fire("change", slider);
    p.fire("click", slider);
    p.save();
    assert(!p.actions.held());
  }
  assert.equal(p.steps(), 2);
});
test("typing a number is one step and the click that ends it another", () => {
  const p = page();
  for (const key of ["1", "2"]) {
    p.fire("keydown", number, { key });
    p.fire("input", number);
    p.save();
  }
  assert(p.actions.typing(number));
  p.fire("pointerdown");
  p.fire("change", number);
  p.fire("focusout", number);
  assert(!p.actions.typing(number));
  p.fire("pointerup");
  p.fire("click");
  p.save();
  assert.equal(p.steps(), 2);
});
test("each button press is a step, but late results are not", () => {
  const p = page();
  p.fire("pointerdown");
  p.fire("pointerup");
  p.save();
  p.fire("click");
  p.history.settle();
  p.save();
  p.fire("click");
  p.save();
  p.save();
  assert.equal(p.steps(), 2);
});
test("a held key is one step and shortcuts are none", () => {
  const p = page();
  p.fire("keydown", undefined, { key: "ArrowLeft" });
  p.save();
  p.fire("keydown", undefined, { key: "ArrowLeft", repeat: true });
  p.save();
  p.fire("keydown", undefined, { key: "z", ctrlKey: true });
  p.fire("keydown", undefined, { key: "Tab" });
  p.save();
  assert.equal(p.steps(), 1);
});
test("only typed text is left to the browser", () => {
  const p = page();
  p.fire("pointerdown", number);
  assert(!p.actions.typing(number));
  p.fire("input", slider);
  assert(!p.actions.typing(slider));
  p.fire("input", number);
  assert(p.actions.typing(number) && !p.actions.typing(slider));
  p.fire("change", number);
  assert(!p.actions.typing(number));
});

test("the shortcuts for undo and redo", () => {
  for (const [event, action] of [
    [{ key: "z", metaKey: true }, "undo"],
    [{ key: "z", ctrlKey: true }, "undo"],
    [{ key: "Z", ctrlKey: true, shiftKey: true }, "redo"],
    [{ key: "Z", metaKey: true, shiftKey: true }, "redo"],
    [{ key: "y", ctrlKey: true }, "redo"],
    // Cmd+Y opens the browser's history.
    [{ key: "y", metaKey: true }, undefined],
    [{ key: "z" }, undefined],
    [{ key: "z", ctrlKey: true, altKey: true }, undefined],
    [{ key: "x", ctrlKey: true }, undefined],
  ])
    assert.equal(historyKey(event), action);
});

test("the changed part or layout is shown", () => {
  const before = project();
  const view = (edit, open = {}) =>
    viewAfter(before, change(before, edit), open);
  const none = { part: undefined, layout: -1 };
  const width = (p) => (p.parts[1].design.width = 3);
  assert.deepEqual(view(width), { part: "b", layout: -1 });
  assert.deepEqual(view(width, { part: "a" }), { part: "b", layout: -1 });
  assert.deepEqual(view(width, { layout: 0 }), { part: "b", layout: -1 });
  const items = (p) => p.arrangements[1].items.push({ part: "a" });
  assert.deepEqual(view(items, { part: "a" }), { part: undefined, layout: 1 });
  const first = (p) => p.arrangements[0].items.push({ part: "a" });
  assert.deepEqual(view(first), { part: undefined, layout: 0 });
  // An open layout that changed stays, even if a part changed too.
  const both = (p) => {
    first(p);
    width(p);
  };
  assert.deepEqual(view(both, { layout: 0 }), { part: undefined, layout: 0 });
  // Several changed parts can't all be shown.
  const several = (p) => p.parts.forEach(({ design }) => design.width++);
  assert.deepEqual(view(several, { part: "c" }), { part: "c", layout: -1 });
  // Names show in the sidebar, whatever is open.
  const names = (p) => {
    p.name = p.parts[1].name = "New";
  };
  assert.deepEqual(view(names), none);
  assert.deepEqual(view(names, { part: "a" }), { part: "a", layout: -1 });
  assert.deepEqual(
    view((p) => (p.arrangements[1].name = "New")),
    none,
  );
});
test("settings that change many parts keep the view", () => {
  const before = project();
  const after = change(before, (p) => {
    p.settings.pitch = 50;
    for (const { design } of p.parts) design.pitch = 50;
  });
  for (const open of [
    { part: "b", layout: -1 },
    { part: undefined, layout: 2 },
    { part: undefined, layout: -1 },
  ])
    assert.deepEqual(viewAfter(before, after, open), open);
});
test("parts and layouts that come back open, and removed ones close", () => {
  const full = project();
  full.arrangements[0].items.push({ part: "b" });
  const less = change(full, (p) => {
    p.parts.splice(1, 1);
    p.arrangements[0].items = [];
  });
  const back = share(less, structuredClone(full));
  const none = { part: undefined, layout: -1 };
  assert.deepEqual(viewAfter(less, back, { part: "a" }), {
    part: "b",
    layout: -1,
  });
  assert.deepEqual(viewAfter(full, less, { part: "b" }), none);
  assert.deepEqual(viewAfter(full, less, { part: "a" }), {
    part: "a",
    layout: -1,
  });
  assert.deepEqual(viewAfter(full, less, { layout: 0 }), {
    part: undefined,
    layout: 0,
  });

  const fewer = change(full, (p) => p.arrangements.splice(1, 1));
  const again = share(fewer, structuredClone(full));
  assert.equal(viewAfter(full, fewer, { layout: 1 }).layout, -1);
  assert.equal(viewAfter(full, fewer, { layout: 2 }).layout, 1);
  assert.equal(viewAfter(full, fewer, { layout: 0 }).layout, 0);
  assert.equal(viewAfter(fewer, again, { layout: 0 }).layout, 1);
});
