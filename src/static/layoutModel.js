// Turn a saved layout into one mesh, for the pictures beside layout names.
import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { job } from "./api.js";
import { boxSpec, cutSpec, settle } from "./arrangement.js";
import { baseplate, pitch, plateLayout } from "./baseplate.js";
import { boxGeometry } from "./box.js";
import { cutGeometry } from "./cutout.js";

// Feet rest on the ledge inside the plate, slightly above its underside.
export const seat = 0.35;

const cutSpecs = new WeakMap();
export async function measure(part, channel) {
  const { type, design } = part;
  if (type === "Box") return boxSpec(design);
  if (cutSpecs.has(part)) return cutSpecs.get(part);
  try {
    const spec = cutSpec(
      design,
      design.items.length &&
        (await job("layout", { cutout: design, pack: false }, channel)),
    );
    cutSpecs.set(part, spec);
    return spec;
  } catch {
    // Try again next time, since the user may have cancelled the job.
    return { ...cutSpec(design), error: "could not be measured" };
  }
}
export function block({ width, depth, height }) {
  const [w, d] = [width, depth].map((n) => n * pitch - 0.5);
  return new T.BoxGeometry(w, height, d).translate(0, height / 2, 0);
}
// Position on the grid to millimeters from the center of the plate.
export function place(grid, p) {
  return [
    grid.left - grid.widthMM / 2 + (p.x + p.w / 2) * pitch,
    p.z + seat,
    grid.back - grid.depthMM / 2 + (p.y + p.d / 2) * pitch,
  ];
}

// Keep position and color only. Unindexed triangles shade flat.
function paint(source, hex) {
  const flat = source.index ? source.toNonIndexed() : source;
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", flat.getAttribute("position").clone());
  const count = geo.getAttribute("position").count;
  const colors =
    flat.getAttribute("color")?.array.slice() ??
    new Float32Array(count * 3).fill(1);
  if (hex != null) {
    const tint = new T.Color(hex).toArray();
    for (let i = 0; i < colors.length; i++) colors[i] *= tint[i % 3];
  }
  geo.setAttribute("color", new T.BufferAttribute(colors, 3));
  if (flat !== source) flat.dispose();
  return geo;
}
export async function layoutGeometry({ plate, items, parts }, channel) {
  const base = parts.find((part) => part.id === plate);
  const grid = plateLayout(base.design);
  const specs = new Map(),
    models = new Map(),
    pieces = [];
  try {
    for (const part of parts) {
      if (part.type === "Baseplate") continue;
      const spec = { ...(await measure(part, channel)), name: part.name };
      specs.set(part.id, spec);
      const build = part.type === "Box" ? boxGeometry : cutGeometry;
      let source, hex;
      try {
        source = await build(part.design, channel);
      } catch {
        source = block(spec);
        hex = part.design.bodyColor;
      }
      models.set(part.id, paint(source, hex));
      source.dispose();
    }
    const plateSource = baseplate(
      grid,
      base.design.style,
      base.design.magnets,
    );
    pieces.push(paint(plateSource, base.design.color));
    plateSource.dispose();
    for (const p of settle(items, specs, grid)) {
      const geo = models.get(p.item.part).clone();
      if (p.error) {
        const red = new T.Color(0xc21f0c).toArray();
        geo
          .getAttribute("color")
          .array.forEach((_, i, a) => (a[i] = red[i % 3]));
      }
      pieces.push(
        geo.rotateY((-p.item.turn * Math.PI) / 2).translate(...place(grid, p)),
      );
    }
    const merged = mergeGeometries(pieces);
    merged.computeVertexNormals();
    return merged;
  } finally {
    for (const geo of [...models.values(), ...pieces]) geo.dispose();
  }
}
