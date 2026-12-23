import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { notices } from "../scripts/notices.js";

const read = (name) =>
  readFileSync(new URL("../" + name, import.meta.url), "utf8");
const text = notices();

test("every library in the app is credited with its version and source", () => {
  const { dependencies } = JSON.parse(read("package.json"));
  for (const name of Object.keys(dependencies)) {
    const { version } = JSON.parse(read(`node_modules/${name}/package.json`));
    const at = text.indexOf(`${name} ${version} (`);
    assert.notEqual(at, -1, name + " is missing");
    assert.match(text.slice(at).split("\n")[1], /^https:\/\/github\.com\/\S+$/);
    assert(read("README.md").includes(name), name + " is not in the README");
  }
});

test("fonts, icons and the licenses they refer to are included in full", () => {
  const fonts = readdirSync(new URL("../src/static/fonts", import.meta.url));
  for (const file of [
    ...fonts.filter((name) => name.endsWith("-LICENSE.txt")),
  ].map((name) => "src/static/fonts/" + name))
    assert(text.includes(read(file).trim()), file);
  // A font added without its license would go uncredited.
  for (const font of fonts.filter((name) => name.endsWith(".woff2")))
    assert(fonts.includes(font.replace(".woff2", "-LICENSE.txt")), font);
  for (const file of readdirSync(new URL("../licenses", import.meta.url)))
    assert(text.includes(read("licenses/" + file).trim()), file);
  assert.match(text, /GNU LESSER GENERAL PUBLIC LICENSE\s+Version 3/);
  assert.match(text, /GNU GENERAL PUBLIC LICENSE\s+Version 3/);
  assert.match(text, /Lucide Icons and Contributors/);
});
