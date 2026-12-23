// Writes the files people download: STL, colored 3MF, and ZIP archives of
// either.
import { strToU8, zipSync } from "fflate";

// Orient the entire assembly together so text and bands stay at the right Z.
function orient(parts, rotate) {
  const origin = [Infinity, Infinity, Infinity];
  const oriented = parts.map((part) => {
    const v = part.v.slice();
    for (let i = 0; i < v.length; i += 3) {
      if (rotate) [v[i], v[i + 1]] = [-v[i + 1], v[i]];
      for (let k = 0; k < 3; k++) origin[k] = Math.min(origin[k], v[i + k]);
    }
    return { ...part, v };
  });
  for (const { v } of oriented)
    for (let i = 0; i < v.length; i++) v[i] -= origin[i % 3];
  return oriented;
}
// A binary STL: an 80-byte title, the number of triangles, then 50 bytes for
// each with its direction and three corners. Triangles without an area are left
// out.
function stl({ v, f }) {
  const bytes = new Uint8Array(84 + (50 * f.length) / 3);
  bytes.set(strToU8("Grid Stow (mm)"));
  const view = new DataView(bytes.buffer);
  let count = 0;
  for (let i = 0; i < f.length; i += 3) {
    const a = 3 * f[i],
      b = 3 * f[i + 1],
      c = 3 * f[i + 2];
    const x = v[b] - v[a],
      y = v[b + 1] - v[a + 1],
      z = v[b + 2] - v[a + 2];
    const u = v[c] - v[a],
      t = v[c + 1] - v[a + 1],
      w = v[c + 2] - v[a + 2];
    const normal = [y * w - z * t, z * u - x * w, x * t - y * u],
      length = Math.hypot(...normal);
    if (!length) continue;
    let p = 84 + 50 * count++;
    for (const n of normal) {
      view.setFloat32(p, n / length, true);
      p += 4;
    }
    for (const index of [a, b, c])
      for (let k = 0; k < 3; k++) {
        view.setFloat32(p, v[index + k], true);
        p += 4;
      }
  }
  view.setUint32(80, count, true);
  return bytes.subarray(0, 84 + 50 * count);
}
// One solid as 3MF text.
function mesh({ v, f }) {
  const xml = ["<mesh><vertices>"];
  for (let i = 0; i < v.length; i += 3)
    xml.push(
      `<vertex x="${v[i].toFixed(6)}" y="${v[i + 1].toFixed(6)}" z="${v[i + 2].toFixed(6)}"/>`,
    );
  xml.push("</vertices><triangles>");
  for (let i = 0; i < f.length; i += 3)
    xml.push(`<triangle v1="${f[i]}" v2="${f[i + 1]}" v3="${f[i + 2]}"/>`);
  return xml.join("") + "</triangles></mesh>";
}
// One file for one piece. A 3MF file is a ZIP with XML inside. Each color is an
// object of its own, and one parent object keeps them together in the slicer.
export function serialize(input, format, rotate, kind) {
  const parts = orient(input, rotate);
  if (format === "stl") return stl(parts[0]);
  if (format !== "3mf") throw Error("Choose 3MF or STL.");
  const palette = [...new Set(parts.map((p) => p.color))],
    colored = !!parts[0].color;
  const root = colored ? parts.length + 1 : 1;
  let resources = colored
    ? '<basematerials id="10">' +
      palette.map((c) => `<base name="${c}" displaycolor="${c}FF"/>`).join("") +
      "</basematerials>"
    : "";
  parts.forEach((part, i) => {
    const attributes = colored
      ? ` name="${part.name}" pid="10" pindex="${palette.indexOf(part.color)}"`
      : "";
    resources += `<object id="${i + 1}" type="model"${attributes}>${mesh(part)}</object>`;
  });
  if (colored)
    resources += `<object id="${root}" type="model" name="Gridfinity ${kind}"><components>${parts.map((_, i) => `<component objectid="${i + 1}"/>`).join("")}</components></object>`;
  return zipSync(
    {
      "[Content_Types].xml": strToU8(
        '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
      ),
      "_rels/.rels": strToU8(
        '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
      ),
      "3D/3dmodel.model": strToU8(
        `<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>${resources}</resources><build><item objectid="${root}"/></build></model>`,
      ),
    },
    { level: 3 },
  );
}
// Zip named files from several parts. 3MF files are already compressed.
export function bundle(files, fmt) {
  return zipSync(Object.fromEntries(files), { level: fmt === "stl" ? 3 : 0 });
}
// The pieces of one part. A single piece needs no archive.
export function archive(files, fmt, names) {
  if (files.length === 1) return files[0];
  return zipSync(
    Object.fromEntries(
      files.map((bytes, i) => [
        `${names?.[i] ?? "plate-" + String(i + 1).padStart(2, "0")}.${fmt}`,
        bytes,
      ]),
    ),
    { level: fmt === "stl" ? 3 : 0 },
  );
}
