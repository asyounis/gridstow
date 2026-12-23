// The window for importing an STL model as a pocket. The user turns the part
// the way it should lie and sets how deep it sinks into the tray. The worker
// then traces it.
import { arrowTurn } from "./access.js";
import * as T from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { STLLoader } from "three/addons/loaders/STLLoader.js";
import { job } from "./api.js";

const $ = (id) => document.getElementById(id);
const down = new T.Vector3(0, 0, -1);

// Read a file and reject anything that isn't a usable model.
export function readStl(buffer) {
  let positions;
  try {
    positions = new STLLoader().parse(buffer).getAttribute("position")?.array;
  } catch {
    // Truncated files and other formats fail in the binary reader.
  }
  if (!positions?.length || positions.length % 9)
    throw Error("Cannot open this file. Choose an STL file.");
  if (positions.length / 9 > 1_000_000)
    throw Error("Use an STL file with up to 1 million triangles.");
  if (!positions.every(Number.isFinite))
    throw Error("This STL file has invalid points.");
  return positions;
}
// Extents of a part once turned, in file units.
export function extents(positions, quaternion) {
  const m = new T.Matrix4().makeRotationFromQuaternion(quaternion).elements;
  return [0, 1, 2].map((k) => {
    let lo = Infinity,
      hi = -Infinity;
    for (let i = 0; i < positions.length; i += 3) {
      const v =
        m[k] * positions[i] +
        m[k + 4] * positions[i + 1] +
        m[k + 8] * positions[i + 2];
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    return [lo, hi];
  });
}
// Turn the part so that a face with this normal rests on the pocket floor.
export const layFace = (quaternion, normal) =>
  new T.Quaternion()
    .setFromUnitVectors(normal.clone().applyQuaternion(quaternion), down)
    .multiply(quaternion)
    .normalize();
// Half the part's height, so it is easy to take out.
export const defaultDepth = (height) =>
  Math.max(0.2, Math.min(160, Math.round(height * 5) / 10));

// The 3D view in the window. Dragging turns the camera, the rings turn the part
// and a click on a face lays it flat.
function createView(changed) {
  const canvas = $("stlView");
  const renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.localClippingEnabled = true;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(35, 1, 0.1, 100);
  camera.up.set(0, 0, 1);
  const light = new T.DirectionalLight(0xffffff, 2);
  camera.add(light);
  light.position.set(-1, 2, 3);
  scene.add(camera, new T.HemisphereLight(0xffffff, 0xcfdcff, 1.6));
  // Two clipped copies show what sits inside the tray and what stands above it.
  const above = new T.Plane(new T.Vector3(0, 0, 1)),
    below = new T.Plane(new T.Vector3(0, 0, -1));
  const pivot = new T.Group();
  const material = (color, plane) =>
    new T.MeshStandardMaterial({
      color,
      roughness: 0.65,
      flatShading: true,
      side: T.DoubleSide,
      clippingPlanes: [plane],
    });
  const exposed = new T.Mesh(undefined, material(0xb9b5ae, above)),
    sunk = new T.Mesh(undefined, material(0xd5290b, below));
  pivot.add(exposed, sunk);
  const tray = new T.Mesh(
    new T.PlaneGeometry(1, 1),
    new T.MeshBasicMaterial({
      color: 0x141414,
      transparent: true,
      opacity: 0.13,
      side: T.DoubleSide,
      depthWrite: false,
    }),
  );
  const edge = new T.LineSegments(
    new T.EdgesGeometry(tray.geometry),
    new T.LineBasicMaterial({ color: 0x5c5a57 }),
  );
  tray.add(edge);
  scene.add(pivot, tray);
  const orbit = new OrbitControls(camera, canvas);
  orbit.enablePan = false;
  const turn = new TransformControls(camera, canvas);
  turn.setMode("rotate");
  turn.setSpace("world");
  turn.setSize(1.4);
  turn.attach(pivot);
  const rings = turn.getHelper();
  scene.add(rings);
  // Drop the free-spin handle covering the middle, where faces are clicked.
  const spinners = [];
  rings.traverse((o) => o.name === "XYZE" && spinners.push(o));
  spinners.forEach((o) => o.removeFromParent());
  let queued = false;
  function render() {
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      renderer.render(scene, camera);
    });
  }
  orbit.addEventListener("change", render);
  turn.addEventListener("change", render);
  turn.addEventListener("objectChange", () => {
    moved = true;
    changed();
  });
  turn.addEventListener("dragging-changed", ({ value }) => {
    orbit.enabled = !value;
  });
  // Snap to whole steps unless Alt/Option is held, as in the layout editor.
  canvas.addEventListener(
    "pointermove",
    (e) => (turn.rotationSnap = e.altKey ? null : Math.PI / 36),
    true,
  );
  let start,
    moved = false;
  canvas.addEventListener(
    "pointerdown",
    (e) => {
      start = [e.clientX, e.clientY];
      moved = false;
    },
    true,
  );
  canvas.addEventListener("pointerup", (e) => {
    if (
      !start ||
      moved ||
      e.button !== 0 ||
      Math.hypot(e.clientX - start[0], e.clientY - start[1]) >
        (e.pointerType === "touch" ? 10 : 5)
    )
      return;
    const box = canvas.getBoundingClientRect();
    const ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        (2 * (e.clientX - box.left)) / box.width - 1,
        1 - (2 * (e.clientY - box.top)) / box.height,
      ),
      camera,
    );
    const [hit] = ray.intersectObject(sunk, false);
    if (!hit) return;
    const normal = hit.face.normal.clone();
    // Some files store triangles inside out. The visible side is the outside.
    if (
      normal.clone().applyQuaternion(pivot.quaternion).dot(ray.ray.direction) >
      0
    )
      normal.negate();
    pivot.quaternion.copy(layFace(pivot.quaternion, normal));
    changed();
  });
  function resize() {
    const { clientWidth: w, clientHeight: h } = canvas;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    render();
  }
  new ResizeObserver(resize).observe(canvas);
  return {
    pivot,
    show(positions, quaternion) {
      sunk.geometry.dispose();
      const geometry = new T.BufferGeometry();
      geometry.setAttribute("position", new T.BufferAttribute(positions, 3));
      geometry.computeBoundingSphere();
      // Work at unit size so any file units fit the camera and handles.
      const { center, radius } = geometry.boundingSphere;
      exposed.geometry = sunk.geometry = geometry;
      for (const mesh of [exposed, sunk]) {
        mesh.scale.setScalar(1 / radius);
        mesh.position.copy(center).multiplyScalar(-1 / radius);
      }
      pivot.quaternion.copy(quaternion);
      camera.position.set(2.1, -3.4, 2.3);
      orbit.target.set(0, 0, 0);
      orbit.update();
      resize();
      return { center, radius };
    },
    // Heights are in unit-size view coordinates.
    setTray(level, w, h) {
      above.constant = -level;
      below.constant = level;
      tray.position.z = level;
      tray.scale.set(w + 0.35, h + 0.35, 1);
      render();
    },
    clear() {
      sunk.geometry.dispose();
      exposed.geometry = sunk.geometry = new T.BufferGeometry();
    },
  };
}

// Resolves files to a traced part. `done` receives the outline, contour, depth
// and the source needed to reopen the same part with `edit`.
export function stlImporter(done, fail) {
  const dialog = $("orientStl"),
    file = $("stlFile"),
    depth = $("stlDepth"),
    units = $("stlUnits");
  let view, part, frame, size, target;
  // Recalculate the size and the level of the tray's surface after a turn or a
  // new depth.
  function update() {
    if (!part) return;
    const { pivot, setTray } = view;
    const spans = extents(part.positions, pivot.quaternion),
      scale = +units.value;
    size = spans.map(([lo, hi]) => (hi - lo) * scale);
    if (!part.depthEdited) depth.value = defaultDepth(size[2]);
    $("stlSize").textContent =
      size.map((n) => +n.toFixed(1)).join(" × ") + " mm";
    const center = frame.center.clone().applyQuaternion(pivot.quaternion);
    const floor = (spans[2][0] - center.z) / frame.radius;
    setTray(
      floor + (depth.valueAsNumber || 0) / scale / frame.radius,
      ...spans.slice(0, 2).map(([lo, hi]) => (hi - lo) / frame.radius),
    );
  }
  function open(source, item) {
    view ??= createView(update);
    target = item;
    part = { ...source, depthEdited: item != null };
    units.value = source.units;
    if (item) depth.value = item.depth;
    $("stlStatus").textContent = "";
    $("addStl").textContent = item ? "Update cutaway" : "Add cutaway";
    dialog.showModal();
    frame = view.show(part.positions, part.quaternion);
    update();
  }
  file.onchange = async () => {
    const source = file.files[0];
    if (!source) return;
    file.value = "";
    fail("");
    try {
      if (source.size > 250_000_000)
        throw Error("STL files must be 250 MB or smaller.");
      open({
        name: source.name.replace(/\.stl$/i, "").slice(0, 60) || "Part",
        positions: readStl(await source.arrayBuffer()),
        quaternion: new T.Quaternion(),
        units: "1",
      });
    } catch (error) {
      fail(error.message);
    }
  };
  for (const button of document.querySelectorAll("[data-stl-upload]"))
    button.onclick = () => file.click();
  function rotate(name, degrees) {
    const axis = new T.Vector3();
    axis[name] = 1;
    view.pivot.quaternion
      .premultiply(
        new T.Quaternion().setFromAxisAngle(axis, (degrees * Math.PI) / 180),
      )
      .normalize();
    update();
  }
  $("stlTurns").onclick = ({ target: { dataset } }) => {
    if (dataset.axis) rotate(dataset.axis, dataset.degrees);
  };
  $("stlView").onkeydown = (e) => {
    const turn = arrowTurn(e);
    if (!turn || !part) return;
    e.preventDefault();
    rotate(...turn);
  };
  depth.oninput = () => {
    part.depthEdited = true;
    update();
  };
  units.onchange = update;
  $("cancelStl").onclick = () => dialog.close();
  dialog.onclose = () => {
    part = null;
    view.clear();
  };
  $("addStl").onclick = async () => {
    if (!depth.reportValidity()) return;
    const current = part,
      item = target,
      quaternion = view.pivot.quaternion.clone(),
      scale = +units.value;
    const source = {
        name: part.name,
        positions: part.positions,
        quaternion,
        units: units.value,
      },
      mm = depth.valueAsNumber;
    $("addStl").disabled = true;
    $("stlStatus").textContent = "Tracing the part…";
    try {
      const matrix = new T.Matrix3().setFromMatrix4(
        new T.Matrix4()
          .makeRotationFromQuaternion(quaternion)
          .scale(new T.Vector3(scale, scale, scale)),
      ).elements;
      const { points, relief } = await job("relief", {
        positions: source.positions,
        matrix,
      });
      // Cancelled or replaced while the worker was busy.
      if (current !== part) return;
      done({ points, relief, depth: mm }, source, item);
      dialog.close();
    } catch (error) {
      if (current === part) $("stlStatus").textContent = error.message;
    } finally {
      $("addStl").disabled = false;
    }
  };
  return { edit: open };
}
