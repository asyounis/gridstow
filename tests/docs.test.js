import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";

const read = (name) =>
  readFileSync(new URL("../" + name, import.meta.url), "utf8");
// GitHub's heading anchors: lowercase, punctuation dropped, spaces to hyphens.
const anchors = (text) =>
  [...text.matchAll(/^#{1,6} (.+)$/gm)].map(([, title]) =>
    title
      .toLowerCase()
      .replace(/[^\p{L}\p{N} _-]/gu, "")
      .replaceAll(" ", "-"),
  );

for (const doc of ["README.md", "GUIDE.md", "DEPLOYMENT.md"])
  test(`${doc} links and pictures resolve`, () => {
    const text = read(doc);
    const targets = [
      ...[...text.matchAll(/\]\(([^)\s]+)\)/g)].map((m) => m[1]),
      ...[...text.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]),
    ].filter((target) => !/^[a-z]+:/i.test(target));
    assert(targets.length);
    for (const target of targets) {
      const [path, anchor] = target.split("#");
      const file = path || doc;
      assert(
        existsSync(new URL("../" + file, import.meta.url)),
        `${target} is missing`,
      );
      if (anchor)
        assert(
          anchors(read(file)).includes(anchor),
          `${target} has no heading`,
        );
    }
  });

test("README pictures all have alt text", () => {
  const text = read("README.md");
  for (const [image] of text.matchAll(
    /!\[\]\([^)]+\)|<img(?![^>]*alt="[^"]+")[^>]*>/g,
  ))
    assert.fail(`${image} needs alt text`);
  assert.equal(
    [...text.matchAll(/!\[[^\]]+\]\(docs\/photo-guide\//g)].length,
    4,
  );
});
