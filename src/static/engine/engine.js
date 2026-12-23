// The entry point for all geometry. `run` takes a job from the app, plans it,
// builds the solids and returns either meshes for a preview or finished files.
// It runs in the worker, and directly in the tests.
import { platePlan, boxPlan, riserPlan, sample } from "./plan.js";
import { ledge, plateBase } from "./magnets.js";
import { generate, fitPair, fitTest, plastic } from "./solids.js";
import { fitTestSpec } from "./fitTest.js";
import { serialize, archive, bundle } from "./files.js";

// Cache owned arrays only. Transfer fresh copies so an export can reuse the mesh.
const cache = new Map();
let bytes = 0;
export function parts(spec, fuse = false) {
  const key = JSON.stringify([spec, !!(spec.colors && fuse)]);
  if (!cache.has(key)) {
    const value = generate(spec, fuse);
    const size = value.reduce((n, p) => n + p.v.byteLength + p.f.byteLength, 0);
    if (size > 32 * 1024 ** 2) return value;
    while (cache.size >= 24 || bytes + size > 32 * 1024 ** 2) {
      const oldest = cache.keys().next().value;
      bytes -= cache.get(oldest).size;
      cache.delete(oldest);
    }
    cache.set(key, { size, value });
    bytes += size;
  }
  return cache.get(key).value;
}
// Merge the solids of one piece into one mesh, with the color of each stretch
// of vertices.
function combine(parts) {
  const vertices = new Float32Array(parts.reduce((n, p) => n + p.v.length, 0));
  const indices = new Uint32Array(parts.reduce((n, p) => n + p.f.length, 0));
  let i = 0,
    j = 0;
  for (const { v, f } of parts) {
    vertices.set(v, i);
    for (const index of f) indices[j++] = index + i / 3;
    i += v.length;
  }
  return [
    vertices,
    indices,
    parts[0].color ? parts.map((p) => [p.v.length / 3, p.color]) : null,
  ];
}
// Load the 2D layout engine only when a job needs it, because it is large.
export async function run(op, data) {
  if (op === "layout")
    return (await import("./layout.js")).layout(data.cutout, data.pack);
  if (op === "relief") return (await import("./part.js")).tracePart(data);
  const fmt = data.format ?? "3mf";
  if (op === "bundle") return bundle(data.files, fmt);
  if (op === "fit-sample") return serialize(fitPair(sample(data)), fmt, false);
  if (op === "fit-test") {
    const pieces = fitTest(fitTestSpec(data));
    // Without a file format, return the shape for the preview.
    return data.format
      ? serialize(pieces, fmt, false)
      : { meshes: { test: combine(pieces) } };
  }
  const plan =
    data.type === "box"
      ? boxPlan(data)
      : data.type === "riser"
        ? riserPlan(data)
        : data.type === "cutout"
          ? (await import("./layout.js")).cutPlan(data)
          : platePlan(data);
  if (op === "download" || op === "pieces") {
    const files = plan.pieces.map(({ spec }) =>
      serialize(parts(spec, fmt === "stl"), fmt, plan.rotated, spec.kind),
    );
    return op === "pieces"
      ? files
      : archive(files, fmt, plan.lid && ["box", "lid"]);
  }
  if (op === "estimate") {
    // Most pieces of a split plate are alike. Measure each shape once.
    const volumes = new Map();
    return plan.pieces.map(({ spec }) => {
      const id = JSON.stringify(spec);
      if (!volumes.has(id)) volumes.set(id, plastic(parts(spec, true)[0]));
      return volumes.get(id);
    });
  }
  if (op !== "plan") throw Error("Unknown job.");
  const meshes = {},
    keys = new Map();
  const { colors, magnets, kind, style, tabs, height } = plan.pieces[0].spec;
  plan.colors = colors;
  // Heights of the closed ends of the magnet holes, so previews can shade them.
  if (magnets)
    plan.holeZ = !kind
      ? [plateBase(style, magnets, tabs) + ledge - magnets.depth]
      : kind === "riser"
        ? [magnets.depth, height - magnets.depth]
        : [magnets.depth];
  for (const piece of plan.pieces) {
    const { spec } = piece,
      id = JSON.stringify(spec);
    if (!keys.has(id)) {
      const key = spec.kind ?? String(keys.size);
      keys.set(id, key);
      meshes[key] = combine(parts(spec));
    }
    piece.key = keys.get(id);
    delete piece.spec;
  }
  return { ...plan, meshes };
}
