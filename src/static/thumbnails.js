import * as T from "three";
import { baseplate, plateLayout } from "./baseplate.js";
import { boxGeometry } from "./box.js";
import { cutGeometry } from "./cutout.js";
import { layoutGeometry } from "./layoutModel.js";

function geometry(part) {
  const { type, design } = part;
  if (type === "Layout") return layoutGeometry(part, "thumbnail");
  if (type === "Box") return boxGeometry(design, "thumbnail");
  if (type === "Cutout") return cutGeometry(design, "thumbnail");
  return baseplate(plateLayout(design), design.style, design.magnets);
}

// One small offscreen renderer for the entire list, independent of the editor camera.
function createRenderer() {
  const renderer = new T.WebGLRenderer({ alpha: true, antialias: true });
  const scene = new T.Scene();
  const light = new T.DirectionalLight(0xffffff, 2.1);
  light.position.set(-3, 7, 4);
  scene.add(light, new T.HemisphereLight(0xffffff, 0xcfdcff, 1.8));
  const camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 3000);
  camera.position.set(340, 560, 515).setLength(1200);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const material = new T.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.64,
  });
  return (geo, part, width = 156, height = 138) => {
    renderer.setSize(width, height);
    geo.center();
    const bounds = geo.boundingBox
      .clone()
      .applyMatrix4(camera.matrixWorldInverse);
    const size = bounds.getSize(new T.Vector3());
    const h = Math.max((size.x * height) / width, size.y) * 0.54;
    const w = (h * width) / height;
    Object.assign(camera, { left: -w, right: w, top: h, bottom: -h });
    camera.updateProjectionMatrix();
    material.color.set(part.design.color ?? 0xffffff);
    material.flatShading = part.type !== "Baseplate";
    material.needsUpdate = true;
    const mesh = new T.Mesh(geo, material);
    scene.add(mesh);
    try {
      renderer.render(scene, camera);
      return renderer.domElement.toDataURL();
    } finally {
      scene.remove(mesh);
    }
  };
}

let draw;
// A picture of any shape at the given size in pixels.
export function picture(geo, color, width, height) {
  draw ??= createRenderer();
  return draw(geo, { design: { color } }, width, height);
}

// Part snapshots are replaced on edit. Cache only the current snapshots and
// render visible rows serially so long lists don't flood the geometry worker.
const cache = new WeakMap(),
  parts = new WeakMap(),
  queue = new Map();
let running = false;
async function processQueue() {
  if (running) return;
  running = true;
  try {
    while (queue.size) {
      const [img, part] = queue.entries().next().value;
      queue.delete(img);
      if (!img.isConnected) continue;
      let geo;
      try {
        if (!cache.has(part)) {
          geo = await geometry(part);
          draw ??= createRenderer();
          cache.set(part, draw(geo, part));
        }
        if (parts.get(img) === part) img.src = cache.get(part);
      } catch {
        // Incomplete or invalid designs still have their type illustration.
        if (parts.get(img) === part) img.src = img.dataset.fallback;
      } finally {
        geo?.dispose();
      }
      await new Promise((resolve) => requestAnimationFrame(resolve));
    }
  } finally {
    running = false;
  }
}
const observer = new IntersectionObserver((entries) => {
  for (const { target, isIntersecting } of entries) {
    if (!isIntersecting) queue.delete(target);
    else enqueue(target);
  }
});
function enqueue(img) {
  const part = parts.get(img);
  if (!part) return;
  if (
    (part.type === "Cutout" && !part.design.items.length) ||
    (part.type === "Layout" && !part.plate)
  ) {
    img.src = img.dataset.fallback;
    return;
  }
  queue.set(img, part);
  processQueue();
}
export function watchThumbnail(img, part) {
  parts.set(img, part);
  img.src = cache.get(part) ?? img.dataset.fallback;
  // Watching again reports the picture once more, even if it stayed in view.
  observer.unobserve(img);
  observer.observe(img);
}
// Editing a part refreshes its own picture and every layout that uses it.
const timers = new Map();
export function updateThumbnail(img, part) {
  parts.set(img, part);
  queue.delete(img);
  clearTimeout(timers.get(img));
  timers.set(
    img,
    setTimeout(() => {
      timers.delete(img);
      enqueue(img);
    }, 300),
  );
}
export function resetThumbnails() {
  timers.forEach(clearTimeout);
  timers.clear();
  observer.disconnect();
  queue.clear();
}
