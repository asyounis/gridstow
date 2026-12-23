// Collects the credits and license texts of everything Grid Stow ships that
// someone else made. The build publishes them as THIRD_PARTY_NOTICES.txt.
import { readFileSync } from "node:fs";

const read = (path) =>
  readFileSync(new URL("../" + path, import.meta.url), "utf8").trim();
const pkg = JSON.parse(read("package.json"));

// Source addresses of packages that don't name their repository themselves.
const sources = { "geos-wasm": "https://github.com/chrispahm/geos-wasm" };
const files = { "geos-wasm": "LICENSE.md" };

// Every package in the app. A new dependency is credited by itself, and the
// build stops if its license file is missing.
const packages = () =>
  Object.keys(pkg.dependencies).map((name) => {
    const dir = "node_modules/" + name + "/";
    const { version, repository, license } = JSON.parse(
      read(dir + "package.json"),
    );
    const source = sources[name] ?? repository?.url ?? repository;
    return {
      name: `${name} ${version} (${license})`,
      source: source.replace(/^git\+/, "").replace(/\.git$/, ""),
      text: read(dir + (files[name] ?? "LICENSE")),
    };
  });

const others = () => [
  {
    // The LGPL adds permissions to the GPL and refers to its text.
    name: "GNU General Public License 3, which the license of libheif-js builds on",
    text: read("licenses/GPL-3.txt"),
  },
  {
    name: "Undo and redo icons from Lucide (ISC)",
    source: "https://github.com/lucide-icons/lucide",
    text: read("licenses/lucide.txt"),
  },
  {
    name: "Helvetiker font for printed labels, from three.js",
    source: "https://github.com/mrdoob/three.js",
    text: read("node_modules/three/examples/fonts/LICENSE"),
  },
  ...[
    ["Inter", "inter"],
    ["JetBrains Mono", "jetbrains-mono"],
    ["Saira", "saira"],
  ].map(([name, file]) => ({
    name: name + " font",
    text: read(`src/static/fonts/${file}-LICENSE.txt`),
  })),
];

const line = "=".repeat(72);
export const notices = () =>
  [
    "Grid Stow includes the following work by others.",
    ...[...packages(), ...others()].map(({ name, source, text }) =>
      [line, name, ...(source ? [source] : []), line, "", text].join("\n"),
    ),
  ].join("\n\n") + "\n";
