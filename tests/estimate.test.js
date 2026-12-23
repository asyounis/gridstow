import test from "node:test";
import assert from "node:assert/strict";
import {
  amount,
  assumptions,
  grams,
  layoutTotal,
  meters,
  weight,
} from "../src/static/estimate.js";

test("converts plastic to PLA weight and spool length", () => {
  assert.equal(grams(1000), 1.24);
  // A 1 kg spool of 1.75 mm PLA holds about 335 m.
  assert(Math.abs(meters(1e6 / 1.24) - 335) < 1);
  assert.equal(weight(20800), "about 26 g");
  assert.equal(amount(20800), "about 26 g · 9 m");
  assert.equal(amount(10), "about 1 g · 1 m");
});

const list = [
  { part: { id: "p", name: "Plate" }, count: 1 },
  { part: { id: "b", name: "Bin" }, count: 3 },
];
test("a layout counts every copy", () => {
  const volumes = new Map([
    ["p", 100],
    ["b", 10],
  ]);
  assert.deepEqual(layoutTotal(list, volumes), {
    pending: false,
    missing: [],
    mm3: 130,
  });
});
test("a layout tells unmeasured parts from ones that can't print", () => {
  assert(layoutTotal(list, new Map([["p", 100]])).pending);
  assert.deepEqual(
    layoutTotal(
      list,
      new Map([
        ["p", null],
        ["b", 10],
      ]),
    ),
    { pending: false, missing: ["Plate"], mm3: 30 },
  );
});

test("the note names everything the estimate depends on", () => {
  for (const text of [
    "estimate",
    "PLA",
    "0.2 mm layers",
    "2 walls",
    "5 top and 3 bottom layers",
    "15% infill",
    "supports",
    "brims",
    "purged",
    "slicer shows the exact amount",
  ])
    assert(assumptions.includes(text), text);
});
