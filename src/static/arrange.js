// The drawer view: drag printed parts around a baseplate and stack them.
import { element, plural } from "./elements.js";
import { lipHeight, maxItems } from "./engine/grid.js";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { openAutofill } from "./autofillDialog.js";
import { cellText, drawerText, focusOn } from "./access.js";
import { job } from "./api.js";
import { baseplate, trayWalls } from "./baseplate.js";
import { outerSize, trayTop } from "./engine/walls.js";
import { modelRequest } from "./models.js";
import { partIcon } from "./partCards.js";
import { watchThumbnail } from "./thumbnails.js";
import {
  carried,
  findRoom,
  footprint,
  plateGrid,
  printList,
  rotate,
  settle,
  step,
  stride,
  turnTo,
} from "./arrangement.js";
import { amount, layoutTotal, weight } from "./estimate.js";
import { hotkey, needsSelection } from "./hotkeys.js";
import { tapOrDrag, touch } from "./touch.js";
import { block, measure, partGeometry, place, seat } from "./layoutModel.js";

const $ = (id) => document.getElementById(id);

function thumbnail(part) {
  const img = new Image();
  img.alt = "";
  img.draggable = false;
  img.dataset.fallback = partIcon(part.type);
  watchThumbnail(img, part);
  return img;
}

// The 3D view of the drawer, with its camera and lights.
function createView(container) {
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 6000);
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.domElement.setAttribute("role", "img");
  container.prepend(renderer.domElement);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.maxPolarAngle = Math.PI / 2;
  controls.minZoom = 0.2;
  controls.maxZoom = 20;
  const key = new T.DirectionalLight(0xffffff, 2.05);
  key.position.set(-3, 7, 4);
  scene.add(key, new T.HemisphereLight(0xffffff, 0xcfdcff, 1.7));
  const render = () => renderer.render(scene, camera);
  controls.addEventListener("change", render);
  // One world millimeter is `zoom` pixels, so resizing keeps the scale.
  function fit(bounds, direction) {
    const w = container.clientWidth,
      h = container.clientHeight;
    if (!w || !h) return;
    const phone = w < 520;
    direction ??= camera.position.clone().sub(controls.target);
    Object.assign(camera, {
      left: -w / 2,
      right: w / 2,
      top: h / 2,
      bottom: -h / 2,
    });
    renderer.setSize(w, h);
    bounds.getCenter(controls.target);
    camera.position.copy(controls.target).add(direction.setLength(2500));
    camera.lookAt(controls.target);
    camera.updateMatrixWorld();
    const size = bounds
      .clone()
      .applyMatrix4(camera.matrixWorldInverse)
      .getSize(new T.Vector3());
    camera.zoom = Math.min(
      // Leave room for the layer controls on both sides to stay centered.
      Math.max(80, w - (phone ? 150 : 220)) / size.x,
      Math.max(80, h - (phone ? 166 : 130)) / size.y,
    );
    // On a phone, the buttons of the selected part cover the bottom of the view.
    if (phone) camera.setViewOffset(w, h, 0, 22, w, h);
    else camera.clearViewOffset();
    controls.update();
    render();
  }
  const raycaster = new T.Raycaster();
  function aim(e) {
    const r = renderer.domElement.getBoundingClientRect();
    raycaster.setFromCamera(
      new T.Vector2(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        1 - ((e.clientY - r.top) / r.height) * 2,
      ),
      camera,
    );
    return raycaster;
  }
  const describe = (text) =>
    renderer.domElement.setAttribute("aria-label", text);
  return { scene, controls, render, fit, aim, describe };
}

// Set up the drawer view. `changed` saves, and the other callbacks add a
// baseplate, open a part in its editor and start Auto-fill.
export function arranger(changed, addPlate, openPart, addDrawer) {
  const root = $("arrange"),
    stage = $("arrangeView"),
    slider = $("layer");
  let view,
    arrangement,
    parts,
    grid,
    specs,
    placed = [],
    active = 1,
    hideAbove = false,
    topView = false,
    selected,
    drag,
    notice = "",
    token = 0;
  // Plastic per part in mm³, kept until the part is edited. Null means it
  // can't be generated with its print setup.
  const measured = new WeakMap();
  let measuring;
  // Meshes are shared by every copy of a part and rebuilt once it is edited.
  const models = new Map();
  const group = new T.Group();
  const plateMesh = new T.Mesh(
    undefined,
    new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.64 }),
  );
  // See-through, so the walls of a tray never hide the parts inside.
  const wallMesh = new T.Mesh(
    undefined,
    new T.MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.64,
      transparent: true,
      opacity: 0.35,
      depthWrite: false,
    }),
  );
  wallMesh.visible = false;

  const partOf = (id) => parts.find((p) => p.id === id);
  const find = (item) => placed.find((p) => p.item === item);
  const layers = () => Math.max(0, ...placed.map((p) => p.layer));
  function say(text, error = false) {
    $("arrangeStatus").textContent = text;
    $("arrangeStatus").classList.toggle("error", error);
  }

  async function readSpecs() {
    const result = new Map();
    for (const part of parts) {
      if (part.type === "Baseplate") continue;
      const spec = await measure(part);
      result.set(part.id, { ...spec, name: part.name });
    }
    return result;
  }
  async function loadModels(current) {
    for (const [id, model] of models)
      if (partOf(id) !== model.part) {
        model.geo?.dispose();
        models.delete(id);
      }
    for (const { part: id } of [...arrangement.items]) {
      if (token !== current) return;
      await loadModel(id);
    }
  }
  async function loadModel(id) {
    if (models.has(id)) return;
    const part = partOf(id);
    const model = { part };
    models.set(id, model);
    try {
      const geo = await partGeometry(part, "arrange-" + id);
      if (models.get(id) !== model) return geo.dispose();
      model.geo = geo;
      if (arrangement) draw();
    } catch {
      // Keep the plain block. Allow another attempt after a cancelled job.
      if (models.get(id) === model) models.delete(id);
    }
  }

  // Measure one part at a time, so other work gets its turn in between.
  async function measureFilament() {
    const current = token;
    if (measuring === current) return;
    measuring = current;
    while (token === current) {
      const next = printList(arrangement, parts).find(
        ({ part }) => !measured.has(part),
      );
      if (!next) break;
      try {
        const pieces = await job(
          "estimate",
          modelRequest(next.part),
          "layout-estimate",
        );
        measured.set(
          next.part,
          pieces.reduce((a, b) => a + b, 0),
        );
      } catch {
        measured.set(next.part, null);
      }
      if (token === current) showFilament();
    }
    if (measuring === current) measuring = null;
  }
  function showFilament() {
    const list = printList(arrangement, parts);
    const volumes = new Map(
      list.map(({ part }) => [part.id, measured.get(part)]),
    );
    for (const row of $("printList").children) {
      const mm3 = volumes.get(row.dataset.part);
      row.querySelector("small").textContent = mm3
        ? weight(mm3) + (row.dataset.count > 1 ? " each" : "")
        : "";
    }
    const { pending, missing, mm3 } = layoutTotal(list, volumes);
    $("layoutFilamentAmount").textContent = pending
      ? "Estimating…"
      : mm3
        ? amount(mm3)
        : "—";
    $("layoutFilamentNote").textContent = missing.length
      ? "Leaves out " +
        missing.map((name) => "“" + name + "”").join(", ") +
        ". Check the print setup. "
      : "";
  }

  function clear() {
    for (const child of group.children) {
      child.material.dispose();
      if (!child.userData.shared) child.geometry.dispose();
    }
    group.clear();
  }
  // Where the grid starts, measured from the center of the plate.
  const corner = () => [
    grid.left - grid.widthMM / 2,
    grid.back - grid.depthMM / 2,
  ];
  // Draw the parts. `moving` are the ones being dragged, which are shown
  // see-through on top.
  function draw(list = placed, moving = new Set()) {
    clear();
    const limit = Math.max(active, ...[...moving].map((p) => p.layer));
    for (const p of list) {
      const above = p.layer > limit && !moving.has(p);
      if (above && hideAbove) continue;
      const { spec, item } = p;
      const geo = models.get(item.part)?.geo;
      const mesh = new T.Mesh(
        geo ?? block(spec, grid.pitch),
        new T.MeshStandardMaterial({
          color: geo ? 0xffffff : partOf(item.part).design.bodyColor,
          vertexColors: !!geo,
          flatShading: true,
          roughness: 0.64,
        }),
      );
      mesh.userData = { item, shared: !!geo };
      mesh.position.set(...place(grid, p));
      mesh.rotation.y = (-item.turn * Math.PI) / 2;
      const held = moving.has(p);
      // Solid red and green read clearly whatever filament color a part has.
      if (p.error || held || item === selected) {
        mesh.material.vertexColors = false;
        mesh.material.color.set(p.error ? 0xc21f0c : 0x3f9a55);
      }
      if (held)
        Object.assign(mesh.material, { transparent: true, opacity: 0.8 });
      if (above) {
        // Show what sits higher as grey glass that clicks pass through.
        mesh.material.vertexColors = false;
        mesh.material.color.set(0x77736d);
        Object.assign(mesh.material, {
          transparent: true,
          opacity: 0.22,
          depthWrite: false,
        });
      }
      mesh.userData.above = above;
      group.add(mesh);
      // Outline every part so neighbors of the same color stay distinct.
      const marked = held || item === selected;
      const height = spec.height + (spec.lip ? lipHeight : 0) + 0.6;
      const outline = new T.LineSegments(
        new T.EdgesGeometry(
          new T.BoxGeometry(p.w * grid.pitch, height, p.d * grid.pitch),
        ),
        new T.LineBasicMaterial({
          color: p.error ? 0xd5290b : marked ? 0x1d5c2c : 0x141414,
          transparent: !marked,
          opacity: marked ? 1 : 0.3,
        }),
      );
      outline.position.copy(mesh.position);
      outline.position.y += height / 2;
      group.add(outline);
    }
    view.render();
  }
  function bounds() {
    const { walls } = partOf(arrangement.plate).design;
    const [w, d] = outerSize(grid.widthMM, grid.depthMM, walls);
    const top = Math.max(
      walls ? trayTop(walls) : 20,
      ...placed.map((p) => p.top + lipHeight),
    );
    return new T.Box3(
      new T.Vector3(-w / 2, 0, -d / 2),
      new T.Vector3(w / 2, top, d / 2),
    );
  }
  function fit(top) {
    if (!grid || !view) return;
    view.fit(
      bounds(),
      top === undefined
        ? undefined
        : new T.Vector3(...(top ? [0, 1, 0.00001] : [340, 560, 515])),
    );
  }

  function showLayer(n) {
    // Only layers that hold something. Stacking on the top one adds the next.
    const top = Math.max(1, layers());
    active = Math.max(1, Math.min(top, n));
    slider.max = top;
    slider.value = active;
    slider.disabled = top === 1;
    slider.setAttribute("aria-valuetext", "Layer " + active);
    $("layerUp").disabled = active === top;
    $("layerDown").disabled = active === 1;
    $("layerName").textContent = active;
    $("layerCount").textContent = plural(
      placed.filter((p) => p.layer === active).length,
      "part",
    );
    if (find(selected)?.layer > active) selected = null;
  }
  function describe(spec) {
    const units = spec.height / 7;
    return (
      spec.width +
      " × " +
      spec.depth +
      " · " +
      (Number.isInteger(units)
        ? units + " U"
        : +spec.height.toFixed(2) + " mm") +
      (spec.lip ? " · Lip" : "")
    );
  }
  function pick(p) {
    selected = p?.item ?? null;
    if (p) showLayer(p.layer);
    refresh();
  }
  function panel() {
    view.describe(drawerText(grid, placed));
    $("placedPicker").hidden = !placed.length;
    $("placedParts").replaceChildren(
      new Option("None selected", -1),
      ...placed.map((p, i) => new Option(p.spec.name + " · " + cellText(p), i)),
    );
    $("placedParts").value = placed.findIndex((p) => p.item === selected);
    const list = printList(arrangement, parts);
    const counts = new Map(list.map(({ part, count }) => [part.id, count]));
    for (const card of $("arrangeParts").children) {
      const n = counts.get(card.dataset.part);
      card.querySelector("b").textContent = n ? "×" + n : "";
    }
    const current = find(selected);
    $("arrangeSelected").hidden = !current;
    if (current) {
      $("selectedName").textContent = current.spec.name;
      const above = carried(placed, selected).length - 1;
      $("selectedInfo").textContent =
        "Layer " +
        current.layer +
        " · Base at " +
        +current.z.toFixed(2) +
        " mm · Column " +
        (current.x + 1) +
        ", row " +
        (current.y + 1) +
        (above ? " · Carrying " + plural(above, "part") : "");
    }
    const issues = placed.filter(
      (p) => p.error || p.slides.length || p.magnetsOff,
    );
    // Copies of a part often share a problem. List it once.
    const checks = new Map();
    for (const p of issues) {
      const text =
        p.error ??
        "“" +
          p.spec.name +
          "”" +
          (p.slides.length
            ? " can slide toward the " +
              p.slides.join(" and ") +
              ". Fill the space beside it to lock it in."
            : " has magnets that don’t face the ones below it here. Try rotating it.");
      checks.set(text, [...(checks.get(text) ?? []), p]);
    }
    $("arrangeChecks").replaceChildren(
      ...[...checks].map(([text, [p, ...more]]) => {
        const button = element(
          "button",
          text + (more.length ? " (×" + (more.length + 1) + ")" : ""),
          p.error ? "error" : "",
        );
        button.onclick = () => {
          pick(p);
          stage.focus();
        };
        return button;
      }),
    );
    $("printList").replaceChildren(
      ...list.map(({ part, count }) => {
        const row = element("li");
        const button = element("button", part.name);
        button.title = "Open this part to print it";
        button.onclick = () => openPart(part.id);
        row.dataset.part = part.id;
        row.dataset.count = count;
        row.append(button, element("small"), element("b", "×" + count));
        return row;
      }),
    );
    showFilament();
    $("printTotal").textContent =
      list.reduce((n, { count }) => n + count, 0) + " total";
    const ok = placed.length && !issues.length;
    $("checksSummary").textContent = !placed.length
      ? ""
      : ok
        ? "All locked in"
        : plural(issues.length, "part") + " to check";
    $("checksSummary").classList.toggle("ok", !!ok);
    $("placedCount").textContent = placed.length;
    $("stackHeight").textContent = placed.length
      ? +Math.max(
          ...placed.map((p) => p.top + (p.spec.lip ? lipHeight : 0)),
        ).toFixed(2) + " mm"
      : "—";
  }
  function refresh() {
    placed = settle(arrangement.items, specs, grid);
    showLayer(active);
    panel();
    draw();
    measureFilament();
  }
  function commit(change) {
    Object.assign(arrangement, change);
    changed();
  }

  // Accept a move only if everything that moved still seats properly.
  function attempt({ items, moved }, done) {
    const next = settle(items, specs, grid);
    const bad = next.find((p) => moved.includes(p.item) && p.error);
    if (bad) {
      say(bad.error, true);
      return false;
    }
    commit({ items });
    selected = moved[0];
    active = next.find((p) => p.item === selected).layer;
    refresh();
    const { layer, below, slides } = find(selected);
    say(
      done ??
        (slides.length
          ? "Placed on layer " + layer + ", but it can still slide."
          : layer > 1
            ? "Locked onto “" + below[0].spec.name + "” on layer " + layer + "."
            : "Placed on the baseplate."),
    );
    return true;
  }
  function full() {
    if (arrangement.items.length < maxItems) return false;
    say("Use up to " + maxItems + " parts in one layout.", true);
    return true;
  }
  function add(id, turn) {
    const spec = specs.get(id);
    if (spec.error) return say("“" + spec.name + "” " + spec.error + ".", true);
    if (full()) return;
    const { item, reason } = findRoom(
      arrangement.items,
      id,
      active,
      specs,
      grid,
      turn,
    );
    if (!item)
      return say(
        "No room for “" +
          spec.name +
          "” from layer " +
          active +
          " up. " +
          (reason ?? "Choose a larger baseplate."),
        true,
      );
    loadModel(id);
    attempt({ items: [...arrangement.items, item], moved: [item] });
  }
  function turn() {
    if (find(selected))
      attempt(rotate(arrangement.items, selected, specs, grid), "Rotated 90°.");
  }
  function remove() {
    const current = find(selected);
    if (!current) return;
    const items = arrangement.items.filter((i) => i !== selected);
    const stuck = settle(items, specs, grid).find(
      (p) => p.error && !find(p.item).error,
    );
    if (stuck)
      return say(
        "Move “" + stuck.spec.name + "” first. It rests on this part.",
        true,
      );
    commit({ items });
    selected = null;
    refresh();
    stage.focus({ preventScroll: true });
    say("Removed “" + current.spec.name + "”.");
  }
  function nudge(dx, dy) {
    if (!find(selected)) return;
    const { move, reason } = step(
      arrangement.items,
      selected,
      dx,
      dy,
      specs,
      grid,
    );
    if (!move)
      return say(reason ?? "Already at the edge of the baseplate.", !!reason);
    attempt(move);
    const { x, y } = find(selected);
    const text = $("arrangeStatus").textContent;
    say(text + " Column " + (x + 1) + ", row " + (y + 1) + ".");
  }

  // Preview the landing spot while the pointer moves, then commit on release.
  // Parts with whole feet snap to half cells only where they would seat there.
  const snap = (n, unit) => Math.round(n / unit) * unit;
  function seated(id, units, move) {
    const [fine, whole] = units.map(move);
    if (!whole || specs.get(id).foot === 0.5) return fine;
    const list = settle(fine.items, specs, grid);
    return list.some((p) => p.error && fine.moved.includes(p.item))
      ? whole
      : fine;
  }
  const units = (id) =>
    stride(arrangement.items, id, specs) === 1 ? [1] : [0.5, 1];
  // The spot that centers a footprint on a point, kept within the plate.
  function under(p, [w, d], unit) {
    const [left, back] = corner();
    const cell = (n, start, size, limit) =>
      Math.max(
        0,
        Math.min(
          (unit === 1 ? Math.floor(limit) : limit) - size,
          snap((n - start) / grid.pitch - size / 2, unit),
        ),
      );
    return [cell(p.x, left, w, grid.width), cell(p.z, back, d, grid.depth)];
  }
  function hover(move) {
    drag.move = move;
    const list = move ? settle(move.items, specs, grid) : placed;
    const moving = new Set(
      move ? list.filter((p) => move.moved.includes(p.item)) : [],
    );
    draw(list, moving);
    if (!move) return say("");
    const [base] = moving;
    const bad = [...moving].find((p) => p.error);
    say(
      bad?.error ??
        "Layer " +
          base.layer +
          (base.slides.length
            ? " · Can slide toward the " + base.slides.join(" and ")
            : " · Locks in") +
          (touch ? "" : " · Press R to rotate"),
      !!bad,
    );
  }
  function drop() {
    const { move } = drag;
    drag = null;
    view.controls.enabled = true;
    stage.focus({ preventScroll: true });
    if (!move || !attempt(move)) draw();
  }
  function cancelDrag() {
    if (!drag) return;
    drag = null;
    view.controls.enabled = true;
    draw();
    say("");
  }
  function pointOn(e, height) {
    const point = new T.Vector3();
    const plane = new T.Plane(new T.Vector3(0, 1, 0), -height);
    return view.aim(e).ray.intersectPlane(plane, point);
  }
  // A second finger turns a drag into a pinch. The orbit controls ignored the
  // first finger while it held a part, so tell them about it now.
  let pinching = false;
  function pinch(first) {
    cancelDrag();
    pinching = true;
    first.target.dispatchEvent(new PointerEvent("pointerdown", first));
    pinching = false;
  }
  stage.addEventListener(
    "pointerdown",
    (e) => {
      if (drag?.start && !e.isPrimary && e.pointerType === "touch")
        return pinch(drag.first);
      // Only the first finger picks up a part, so a pinch never grabs one.
      if (
        drag ||
        pinching ||
        !e.isPrimary ||
        e.button !== 0 ||
        e.target.localName !== "canvas" ||
        !grid
      )
        return;
      stage.focus({ preventScroll: true });
      const [hit] = view
        .aim(e)
        .intersectObjects(
          group.children.filter((c) => c.isMesh && !c.userData.above),
        );
      selected = hit?.object.userData.item ?? null;
      panel();
      draw();
      if (!hit) return say("");
      // Keep the orbit controls from also reacting to this pointer.
      view.controls.enabled = false;
      const { x, y } = find(selected);
      drag = { id: e.pointerId, start: hit.point, x, y, turns: 0, last: e };
      drag.first = e;
      drag.rotate = () => {
        drag.turns = (drag.turns + 1) % 4;
        dragSelected();
      };
      stage.setPointerCapture(e.pointerId);
    },
    true,
  );
  stage.onpointermove = (e) => {
    if (!drag?.start || e.pointerId !== drag.id) return;
    drag.last = e;
    dragSelected();
  };
  function dragSelected() {
    const p = pointOn(drag.last, drag.start.y);
    if (!p) return;
    const { turns } = drag;
    const spot = (unit) => {
      if (!turns)
        return [
          drag.x + snap((p.x - drag.start.x) / grid.pitch, unit),
          drag.y + snap((p.z - drag.start.z) / grid.pitch, unit),
        ];
      // The part turned under the pointer, so center it there again.
      const { spec } = find(selected);
      const turn = selected.turn + turns;
      return under(p, footprint({ turn }, spec), unit);
    };
    const steps = units(selected.part);
    const still = ([x, y]) => !turns && x === drag.x && y === drag.y;
    const key = [steps.map(spot), turns].join();
    if (key === drag.key || (!drag.key && steps.map(spot).every(still))) return;
    drag.key = key;
    if (still(spot(steps[0]))) return hover(null);
    const move = seated(selected.part, steps, (unit) =>
      turnTo(arrangement.items, selected, turns, ...spot(unit), specs, grid),
    );
    const [{ x, y }] = move.moved;
    hover(still([x, y]) ? null : move);
  }
  stage.onpointerup = (e) => {
    if (drag?.start && e.pointerId === drag.id) drop();
  };
  stage.onpointercancel = stage.onlostpointercapture = (e) => {
    if (drag?.start && e.pointerId === drag.id) cancelDrag();
  };

  function card(part) {
    const spec = specs.get(part.id);
    const button = element("button", "", "arrangePart");
    button.dataset.part = part.id;
    button.title = "Click to add, or drag it onto the baseplate";
    const label = element("span", part.name);
    label.append(
      element(
        "small",
        spec.error
          ? spec.error[0].toUpperCase() + spec.error.slice(1)
          : describe(spec),
      ),
    );
    button.append(thumbnail(part), label, element("b"));
    button.classList.toggle("unusable", !!spec.error);
    let dragged = false;
    button.onclick = (e) => {
      if (!dragged) add(part.id);
      // After a click, the drawer takes the shortcuts for the new part.
      // Keyboard users stay in the list. Their click has no pointer count.
      if (e.detail) stage.focus({ preventScroll: true });
      dragged = false;
    };
    // Touch scrolls the list instead, and a tap adds the part.
    button.onpointerdown = (down) => {
      dragged = false;
      if (drag || down.button || down.pointerType === "touch" || spec.error)
        return;
      let last = down;
      const move = (e) => {
        if (e.pointerId !== down.pointerId) return;
        last = e;
        if (!dragged) {
          if (
            Math.hypot(e.clientX - down.clientX, e.clientY - down.clientY) < 6
          )
            return;
          dragged = true;
          if (full()) return stop();
          selected = null;
          drag = {
            turn: 0,
            rotate() {
              drag.turn = (drag.turn + 1) % 4;
              move(last);
            },
          };
          loadModel(part.id);
          panel();
        }
        if (!drag) return stop();
        const over = document.elementFromPoint(e.clientX, e.clientY);
        const p = stage.contains(over) && pointOn(e, seat);
        if (!p) {
          if (drag.key) hover(null);
          drag.key = null;
          return;
        }
        const { turn } = drag;
        const steps = units(part.id);
        const spot = (unit) => under(p, footprint({ turn }, spec), unit);
        const key = [steps.map(spot), turn].join();
        if (key === drag.key) return;
        drag.key = key;
        hover(
          seated(part.id, steps, (unit) => {
            const [x, y] = spot(unit);
            const item = { part: part.id, x, y, turn };
            return { items: [...arrangement.items, item], moved: [item] };
          }),
        );
      };
      const stop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("pointercancel", cancel);
      };
      const up = (e) => {
        if (e.pointerId !== down.pointerId) return;
        stop();
        if (drag && dragged) drop();
      };
      const cancel = (e) => {
        if (e.pointerId !== down.pointerId) return;
        stop();
        if (dragged) cancelDrag();
      };
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("pointercancel", cancel);
    };
    return button;
  }

  const plates = () => parts.filter((p) => p.type === "Baseplate");
  function plateSize(part) {
    const { width, depth } = plateGrid(part);
    return width + " × " + depth;
  }
  function setPlate() {
    const part = partOf(arrangement.plate);
    plateMesh.geometry.dispose();
    plateMesh.geometry = baseplate(
      grid,
      part.design.style,
      part.design.magnets,
    );
    const walls = trayWalls(grid, part.design);
    wallMesh.visible = !!walls;
    if (walls) {
      wallMesh.geometry.dispose();
      wallMesh.geometry = walls;
      wallMesh.material.color.set(part.design.color);
    }
    plateMesh.material.color.set(part.design.color);
    $("arrangePlate").value = part.id;
    topView = false;
    fit(false);
  }
  function choosePlate(id) {
    commit({ plate: id });
    show();
  }
  $("arrangePlate").onchange = (e) => choosePlate(e.target.value);
  function show() {
    const ready = !!arrangement.plate;
    $("plateChoice").hidden = ready;
    $("arrangeBody").hidden = !ready;
    if (!ready) {
      grid = null;
      $("plateChoiceHint").textContent = plates().length
        ? "Pick the baseplate that sits in your drawer."
        : "This project has no baseplate yet. Add one sized to your drawer first.";
      const create = element("button", "+ New baseplate", "newPlate");
      create.onclick = addPlate;
      $("plateCards").replaceChildren(
        ...plates().map((part) => {
          const button = element("button");
          const label = element("span", part.name);
          label.append(element("small", plateSize(part) + " cells"));
          button.append(thumbnail(part), label);
          button.onclick = () => {
            choosePlate(part.id);
            focusOn(stage);
          };
          return button;
        }),
        create,
      );
      return;
    }
    if (!view) {
      view = createView(stage);
      view.scene.add(plateMesh, group, wallMesh);
      new ResizeObserver(() => fit()).observe(stage);
    }
    $("arrangePlate").replaceChildren(
      ...plates().map(
        (p) => new Option(p.name + " (" + plateSize(p) + ")", p.id),
      ),
    );
    const usable = parts.filter((p) => p.type !== "Baseplate");
    $("arrangeParts").replaceChildren(...usable.map(card));
    $("noParts").hidden = !!usable.length;
    grid = plateGrid(partOf(arrangement.plate));
    placed = settle(arrangement.items, specs, grid);
    active = Math.max(1, layers());
    setPlate();
    refresh();
    say(placed.length ? notice : tapOrDrag);
    notice = "";
    loadModels(token);
  }
  $("fillNew").onclick = $("fillDrawer").onclick = () =>
    openAutofill(arrangement, { parts, specs }, thumbnail, fill);
  function fill({ plate, drawer, unit, items, left }) {
    const missing = left.reduce((n, { count }) => n + count, 0);
    notice =
      "Placed " +
      plural(items.length, "part") +
      ". " +
      (missing ? missing + " didn’t fit. " : "") +
      "Move anything you like.";
    // A new drawer adds its baseplate to the project and opens this again.
    if (drawer) plate = addDrawer(drawer, unit);
    commit({ plate, items });
    if (!drawer) show();
    focusOn(stage);
  }

  for (const id of ["layerUp", "layerDown"])
    $(id).onclick = () => {
      showLayer(active + (id === "layerUp" ? 1 : -1));
      layerChanged();
    };
  $("hideAbove").onclick = () => {
    hideAbove = !hideAbove;
    $("hideAbove").firstChild.data = hideAbove
      ? "Show layers above"
      : "Hide layers above";
    draw();
    tell(hideAbove ? "Layers above are hidden" : "All layers are shown");
  };
  slider.onpointerup = () => stage.focus({ preventScroll: true });
  slider.oninput = () => {
    showLayer(slider.valueAsNumber);
    layerChanged();
  };
  function layerChanged() {
    panel();
    draw();
    say("");
    tell("Layer " + active + ", " + $("layerCount").textContent);
  }
  // The page already shows these changes, so only screen readers need them.
  function tell(text) {
    $("announcer").textContent = text;
  }
  $("placedParts").onchange = (e) => pick(placed[e.target.value]);
  $("turnItem").onclick = turn;
  $("copyItem").onclick = () => add(selected.part, selected.turn);
  $("removeItem").onclick = remove;
  $("arrange3d").onclick = () => fit((topView = false));
  $("arrangeTop").onclick = () => fit((topView = true));
  const actions = {
    left: () => nudge(-1, 0),
    right: () => nudge(1, 0),
    back: () => nudge(0, -1),
    front: () => nudge(0, 1),
    rotate: turn,
    duplicate: () => $("copyItem").click(),
    remove,
    deselect() {
      selected = null;
      panel();
      draw();
      say("");
      tell("Nothing selected");
    },
    layerUp: () => $("layerUp").click(),
    layerDown: () => $("layerDown").click(),
    hideAbove: () => $("hideAbove").click(),
    view() {
      fit((topView = !topView));
      tell(topView ? "Top view" : "3D view");
    },
  };
  document.addEventListener("keydown", (e) => {
    if (!grid || document.querySelector("dialog[open]")) return;
    if (drag) {
      // The pointer is holding a part, so R can only mean that part.
      if (e.key === "Escape") cancelDrag();
      else if (hotkey(e, true) === "rotate") {
        e.preventDefault();
        drag.rotate();
      }
      return;
    }
    if (e.target.closest("input, select")) return;
    const action = hotkey(e, stage.contains(e.target));
    if (!action || (needsSelection.has(action) && !find(selected))) return;
    e.preventDefault();
    actions[action]();
  });
  if (/Mac|iPhone|iPad/.test(navigator.platform))
    for (const [name, text] of [
      ["undo", "⌘Z"],
      ["redo", "⇧⌘Z"],
    ])
      root.querySelector("kbd." + name).textContent = text;

  return {
    // Show the open layout after an undo or redo. The camera stays put unless
    // the plate or the parts changed too.
    async restored(next, list, notice) {
      const same =
        grid &&
        next.plate === arrangement.plate &&
        list.length === parts.length &&
        list.every((part, i) => part === parts[i]);
      if (same) {
        arrangement = next;
        parts = list;
        selected = null;
        refresh();
        loadModels(token);
      } else await this.open(next, list);
      if (arrangement === next) say(notice);
    },
    async open(next, list) {
      const current = ++token;
      arrangement = next;
      parts = list;
      selected = null;
      drag = null;
      root.hidden = false;
      $("plateChoice").hidden = $("arrangeBody").hidden = true;
      const result = await readSpecs();
      if (token !== current) return;
      specs = result;
      show();
    },
    renamed() {
      if (!arrangement || !specs) return;
      for (const [id, spec] of specs) spec.name = partOf(id)?.name ?? spec.name;
      show();
    },
    close() {
      token++;
      if (drag) cancelDrag();
      arrangement = null;
      grid = null;
      root.hidden = true;
      if (view) clear();
    },
  };
}
