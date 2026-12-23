import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { pla } from "../src/static/colors.js";
import {
  defaultBox,
  defaultCutout,
  defaultRiser,
} from "../src/static/defaults.js";
import { foldNotes, settingsNote } from "../src/static/foldNotes.js";

const html = readFileSync(
  new URL("../src/static/index.html", import.meta.url),
  "utf8",
);
const plate = { walls: null, magnets: null, color: pla["Cobalt Blue"] };
const designs = {
  Baseplate: plate,
  Box: defaultBox,
  Riser: defaultRiser,
  Cutout: defaultCutout(),
};

test("every note belongs to a section that starts closed", () => {
  for (const [type, design] of Object.entries(designs))
    for (const [id, note] of Object.entries(foldNotes(type, design))) {
      assert(html.includes(`<details class="fold" id="${id}">`), id);
      assert(note, id + " has no note");
    }
});

test("new parts have nothing switched on in their closed sections", () => {
  assert.deepEqual(foldNotes("Box", defaultBox), {
    boxFingers: "Off",
    boxLid: "Off",
    boxWalls: "Standard",
    boxMagnets: "Off",
    boxColors: "Orange",
  });
  assert.deepEqual(foldNotes("Cutout", defaultCutout()), {
    cutSpace: "Standard",
    cutMagnets: "Off",
    cutColors: "Turquoise",
  });
  assert.deepEqual(foldNotes("Riser", defaultRiser), {
    riserWalls: "1.2 mm",
    riserMagnets: "Off",
    riserColors: "Orange",
  });
  assert.deepEqual(foldNotes("Baseplate", plate), {
    plateWalls: "Off",
    plateMagnets: "Off",
    plateColors: "Cobalt Blue",
  });
});

test("settings that are on show beside the title", () => {
  const notes = foldNotes("Box", {
    ...defaultBox,
    scoop: true,
    notchSides: ["front", "left"],
    lid: { type: "snap", gap: 0.2 },
    wall: 1.6,
    halfCells: true,
    magnets: { size: "6x2" },
    label: "M3",
    labelMode: "raised",
    bandMM: 3,
  });
  assert.deepEqual(notes, {
    boxFingers: "Scoop, front, left",
    boxLid: "Snap-on",
    boxWalls: "1.6 mm walls, half cells",
    boxMagnets: "6 × 2 mm",
    boxColors: "Orange, Black, Brown",
  });
  const cut = foldNotes("Cutout", {
    ...defaultCutout(),
    floor: 3,
    spacing: 1.5,
    labels: [{ text: "A" }],
    textColor: pla.Turquoise,
  });
  assert.equal(cut.cutSpace, "3 mm floor, 1.5 mm apart");
  // The same color twice is one filament.
  assert.equal(cut.cutColors, "Turquoise");
  const tray = { ...plate, walls: { height: 42 } };
  assert.equal(foldNotes("Baseplate", tray).plateWalls, "42 mm high");
});

test("a lid that the stacking lip rules out shows the one you get", () => {
  const box = { ...defaultBox, lid: { type: "stack", gap: 0.2 } };
  assert.equal(foldNotes("Box", box).boxLid, "Flat");
  assert.equal(
    foldNotes("Box", { ...box, stackable: true }).boxLid,
    "Stackable",
  );
});

test("the project settings sum up what differs from the start", () => {
  const start = { magnets: null, height: null, pitch: 42 };
  assert.equal(settingsNote(start), "");
  assert.equal(
    settingsNote({ magnets: { size: "5x2" }, height: 56, pitch: 50 }),
    "5 × 2 mm magnets, 56 mm high, 50 mm grid",
  );
});
