// A share link holds a whole part, layout or project after the "#". Browsers never send
// that part of an address to the server, so the design reaches only the people
// who get the link. Anyone can write one, so everything read here is untrusted.
import { maxNodes } from "./engine/relief.js";
import { readCollection } from "./projectFormat.js";
import { circle, shapes, size, slot } from "./shapes.js";

// Version 2 holds a whole project. Parts and layouts stay on version 1, so
// links to them also open in a tab that was loaded before projects could be shared.
const single = 1,
  whole = 2;
// Longer designs go in a file. Browsers allow more, but apps cut links short.
export const maxLength = 30_000;
// Discord and some mail apps stop near this length.
export const longLength = 2000;
const maxBytes = 4_000_000;
const maxParts = 501;
const maxPoints = 4096;

// Keep only what the shared part or layout needs from its project.
const plain = ({ id, ...part }) => structuredClone(part);
const project = (name, settings, parts, arrangements = []) => ({
  version: 2,
  name,
  ...(settings ? { settings: structuredClone(settings) } : {}),
  parts,
  arrangements,
});
export const sharedPart = (part, settings) =>
  project(part.name, settings, [plain(part)]);
// Short ids keep the link short.
function shorten(name, settings, parts, layouts) {
  const ids = new Map(parts.map(({ id }, index) => [id, String(index)]));
  return project(
    name,
    settings,
    parts.map((part) => ({ ...plain(part), id: ids.get(part.id) })),
    layouts.map(({ name, plate, items }) => ({
      name,
      plate: ids.get(plate) ?? null,
      items: items.map((i) => ({ ...i, part: ids.get(i.part) })),
    })),
  );
}
export const sharedLayout = (layout, parts, settings) =>
  shorten(
    layout.name,
    settings,
    parts.filter(
      ({ id }) =>
        layout.plate === id || layout.items.some((i) => i.part === id),
    ),
    [layout],
  );
export const sharedProject = ({ name, settings, parts, arrangements }) =>
  shorten(name, settings, parts, arrangements);

function toBase64(bytes) {
  let text = "";
  for (let i = 0; i < bytes.length; i += 8192)
    text += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(text);
}
const fromBase64 = (text) =>
  Uint8Array.from(atob(text), (c) => c.charCodeAt(0));
const check = (ok) => {
  if (!ok) throw Error("Invalid design.");
};

// Outlines take the most room. Hand-drawn shapes can be drawn again from their
// size. For others, store the steps between points as whole numbers.
function draw(shape, [width, length], count) {
  if (shape === "circle") return circle(width, count);
  // The two round ends share the points where they meet the sides.
  if (shape === "slot") return slot(width, length, count - 2);
  return shapes[shape].outline(width, length);
}
function packPoints({ shape, points }) {
  if (shape) {
    const sides = size(points),
      count = points.length,
      drawn = draw(shape, sides, count);
    if (
      drawn.length === count &&
      drawn.flat().every((n, i) => Math.abs(n - points[i >> 1][i % 2]) < 1e-9)
    )
      return { sides, count };
  }
  // Traced points are already in thousandths of a millimeter. Others need a
  // finer scale, or pockets at the minimum spacing would look too close.
  const exact = points.flat().every((n) => Math.round(n * 1e3) / 1e3 === n);
  const scale = exact ? 1e3 : 1e9;
  let last = [0, 0];
  const steps = points.flatMap((point) => {
    const next = point.map((n) => Math.round(n * scale));
    const step = next.map((n, axis) => n - last[axis]);
    last = next;
    return step;
  });
  return { scale, steps };
}
function unpackPoints(shape, { sides, count, scale, steps }) {
  if (sides) {
    check(
      Object.hasOwn(shapes, shape) &&
        sides.length === 2 &&
        sides.every((n) => n > 0 && n <= 1000) &&
        Number.isInteger(count) &&
        count >= 3 &&
        count <= maxPoints,
    );
    return draw(shape, sides, count);
  }
  check(
    [1e3, 1e9].includes(scale) &&
      steps.length % 2 === 0 &&
      steps.length <= 2 * maxPoints &&
      steps.every(Number.isSafeInteger),
  );
  const at = [0, 0];
  return Array.from({ length: steps.length / 2 }, (_, i) =>
    at.map((_, axis) => (at[axis] += steps[2 * i + axis]) / scale),
  );
}

// The contour under an STL part is a grid of heights from 0 to 65534, with 65535
// for open space. Round down to 0.01 mm and store how far each height is from
// what its neighbors suggest, low bytes first, which compresses far better.
const guess = (values, k, cols) => {
  const left = k % cols ? values[k - 1] : 0;
  if (k < cols) return left;
  return left + values[k - cols] - (k % cols ? values[k - cols - 1] : 0);
};
const heightStep = ({ height }) =>
  Math.max(1, Math.min(65534, Math.floor(655 / height)));
function packRelief(relief) {
  const bytes = fromBase64(relief.data);
  const n = bytes.length / 2;
  const values = new Uint16Array(n);
  const packed = new Uint8Array(2 * n);
  const step = heightStep(relief);
  for (let k = 0; k < n; k++) {
    const height = bytes[2 * k] + 256 * bytes[2 * k + 1];
    values[k] = height === 65535 ? 0 : 1 + Math.floor(height / step);
    const off = ((values[k] - guess(values, k, relief.cols)) << 16) >> 16;
    // Small steps up and down both become small numbers.
    const code = off < 0 ? -2 * off - 1 : 2 * off;
    packed[k] = code & 255;
    packed[n + k] = code >> 8;
  }
  return { ...relief, data: toBase64(packed) };
}
function unpackRelief(relief) {
  const { cols, rows, data, height } = relief;
  const n = cols * rows;
  check(
    [cols, rows].every((v) => Number.isInteger(v) && v >= 2) &&
      n <= maxNodes &&
      height >= 0,
  );
  const packed = fromBase64(data);
  check(packed.length === 2 * n);
  const values = new Uint16Array(n);
  const bytes = new Uint8Array(2 * n);
  const step = heightStep(relief);
  for (let k = 0; k < n; k++) {
    const code = packed[k] + 256 * packed[n + k];
    const off = code % 2 ? -(code + 1) / 2 : code / 2;
    values[k] = guess(values, k, cols) + off;
    const height = values[k] ? (values[k] - 1) * step : 65535;
    check(height <= 65535);
    bytes[2 * k] = height & 255;
    bytes[2 * k + 1] = height >> 8;
  }
  return { ...relief, data: toBase64(bytes) };
}

function convert(data, points, relief) {
  for (const { type, design } of data.parts)
    if (type === "Cutout")
      for (const item of design.items) {
        item.points = points(item);
        if (item.relief) item.relief = relief(item.relief);
      }
  return data;
}

// Stop at the size limit, because a short link can unpack to a huge text.
async function pipe(bytes, transform) {
  const reader = new Blob([bytes]).stream().pipeThrough(transform).getReader();
  const chunks = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Uint8Array(await new Blob(chunks).arrayBuffer());
    size += value.length;
    if (size > maxBytes) {
      reader.cancel().catch(() => {});
      throw Error("Too large.");
    }
    chunks.push(value);
  }
}

// Return the part of the address from the "#" on, or null if it is too long.
export async function writeHash(shared, isProject = false) {
  const data = convert(structuredClone(shared), packPoints, packRelief);
  const json = new TextEncoder().encode(JSON.stringify(data));
  // Never make a link that readHash would refuse.
  if (shared.parts.length > maxParts || json.length > maxBytes) return null;
  const bytes = await pipe(json, new CompressionStream("deflate-raw"));
  if (bytes.length > maxLength) return null;
  const text = toBase64(bytes)
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
  const hash = "#share=" + (isProject ? whole : single) + "." + text;
  return hash.length > maxLength ? null : hash;
}

export const isShared = (hash) => hash.startsWith("#share=");
export const isSharedProject = (hash) => hash.startsWith(`#share=${whole}.`);

export async function readHash(hash, colors) {
  // Ignore punctuation that a chat app added after the link.
  const [, made, text] = hash.match(/^#share=(\d+)\.([\w-]+)/) ?? [];
  if (+made > whole)
    throw Error(
      "This link was made by a newer version of Grid Stow. Reload the page and try again.",
    );
  try {
    check([single, whole].includes(+made) && hash.length <= 2 * maxLength);
    const bytes = await pipe(
      fromBase64(text.replaceAll("-", "+").replaceAll("_", "/")),
      new DecompressionStream("deflate-raw"),
    );
    const data = JSON.parse(new TextDecoder().decode(bytes));
    const { parts, arrangements } = data;
    check(
      data.version === 2 &&
        parts.length <= maxParts &&
        (+made === whole ||
          arrangements.length === 1 ||
          (!arrangements.length && parts.length === 1)),
    );
    const points = ({ shape, points }) => unpackPoints(shape, points);
    return readCollection(convert(data, points, unpackRelief), colors);
  } catch {
    throw Error(
      "This share link is incomplete or damaged. Ask for a new link or a .gridstow file.",
    );
  }
}
