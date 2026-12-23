import { test } from "node:test";
import assert from "node:assert/strict";
import { unzipSync, strFromU8 } from "fflate";
import refs from "./fixtures/reference.json" with { type: "json" };
import { plateLayout } from "../src/static/baseplate.js";
import { run } from "../src/static/engine/engine.js";
import {
  printSettings,
  modelRequest,
  sampleRequest,
  isEmpty,
  fileName,
  nameFiles,
  buildModels,
} from "../src/static/models.js";

const print = {
  bedX: "256",
  bedY: "256",
  margin: "0",
  maxX: "12",
  maxY: "12",
  clearance: "0.3",
  strategy: "balanced",
  tabs: false,
  rotate: true,
};
const plate = {
  type: "Baseplate",
  name: "Drawer base",
  design: {
    dimensions: [420, 100],
    custom: false,
    alignX: 1,
    alignY: 1,
    style: "lightweight",
    color: "#0056B8",
  },
  print,
};
const box = {
  type: "Box",
  name: "Bolts",
  design: refs.raisedTrue.data.box,
  print,
};
const cutout = {
  type: "Cutout",
  name: "Pliers",
  design: refs.flushFalse.data.cutout,
  print: { ...print, bedX: "504", bedY: "504" },
};
const never = () => false;

test("saved printer fields become numbers and ignore an unused gap", () => {
  assert.deepEqual(printSettings(print), {
    bedX: 256,
    bedY: 256,
    margin: 0,
    maxX: 12,
    maxY: 12,
    clearance: 0.2,
    strategy: "balanced",
    tabs: false,
    rotate: true,
  });
  assert.equal(printSettings({ ...print, tabs: true }).clearance, 0.3);
});
test("requests follow the part type and whole-cell sizing", () => {
  const request = modelRequest(plate);
  assert.equal(request.type, undefined);
  assert.equal(request.style, "lightweight");
  assert.deepEqual([request.plate.widthMM, request.plate.depthMM], [420, 84]);
  const custom = { ...plate, design: { ...plate.design, custom: true } };
  assert.equal(modelRequest(custom).plate.depthMM, 100);
  assert.equal(modelRequest(box).box, box.design);
  assert.equal(modelRequest(cutout).cutout, cutout.design);
});
test("only cutouts without objects are empty", () => {
  assert(isEmpty({ type: "Cutout", design: { items: [] } }));
  assert(!isEmpty(cutout));
  assert(!isEmpty(box));
  assert(!isEmpty(plate));
});
test("file names are safe and never overwrite each other", () => {
  assert.equal(fileName('M3/M4: "long"'), "M3-M4- -long-");
  assert.equal(fileName("../x"), "-x");
  assert.equal(fileName(" .. "), "Untitled");
  const one = [new Uint8Array(1)];
  const two = [new Uint8Array(1), new Uint8Array(1)];
  assert.deepEqual(
    nameFiles(
      [
        { name: "Box", pieces: one },
        { name: "box", pieces: one },
        { name: "Box (2)", pieces: one },
        { name: "Base", pieces: two },
        { name: "Base", pieces: two },
      ],
      "stl",
    ).map(([name]) => name),
    [
      "Box.stl",
      "box (2).stl",
      "Box (2) (2).stl",
      "Base - plate 01.stl",
      "Base - plate 02.stl",
      "Base (2) - plate 01.stl",
      "Base (2) - plate 02.stl",
    ],
  );
});
for (const format of ["3mf", "stl"])
  test("every part type exports together as " + format, async () => {
    const steps = [];
    const { zip, errors } = await buildModels(
      [plate, box, cutout],
      format,
      run,
      (i) => steps.push(i),
      never,
    );
    assert.equal(errors.size, 0);
    assert.deepEqual(steps, [0, 1, 2]);
    const files = unzipSync(zip);
    assert.deepEqual(Object.keys(files), [
      "Drawer base - plate 01." + format,
      "Drawer base - plate 02." + format,
      "Bolts." + format,
      "Pliers." + format,
    ]);
    // Bulk exports match the file from each part's own print setup.
    // Compare 3MF contents, since the archive also records the time.
    const content = (bytes) => (format === "3mf" ? unzipSync(bytes) : bytes);
    assert.deepEqual(
      content(files["Bolts." + format]),
      content(await run("download", { ...modelRequest(box), format })),
    );
    for (const bytes of Object.values(files))
      if (format === "3mf")
        assert.match(
          strFromU8(unzipSync(bytes)["3D/3dmodel.model"]),
          /<triangle /,
        );
      else
        assert.equal(
          bytes.length,
          84 +
            50 *
              new DataView(bytes.buffer, bytes.byteOffset).getUint32(80, true),
        );
  });
test("one file downloads without a ZIP", async () => {
  const result = await buildModels([box], "stl", run, () => {}, never);
  assert.equal(result.zip, undefined);
  assert.equal(result.files[0][0], "Bolts.stl");
});
test("a part that does not fit is reported and the rest still export", async () => {
  const large = { ...box, name: "Large", print: { ...print, bedX: "20" } };
  const { files, errors } = await buildModels(
    [large, box],
    "3mf",
    run,
    () => {},
    never,
  );
  assert.deepEqual(
    files.map(([name]) => name),
    ["Bolts.3mf"],
  );
  assert.match(errors.get(large), /larger bed/);
});
test("stopping skips the remaining parts", async () => {
  let calls = 0;
  const result = await buildModels(
    [box, box],
    "3mf",
    async () => (calls++, [new Uint8Array(1)]),
    () => {},
    () => true,
  );
  assert.equal(result, null);
  assert.equal(calls, 1);
});

test("the dovetail test print uses the project's grid", async () => {
  const width = async (pitch) => {
    const design = {
      dimensions: [4 * pitch, 3 * pitch],
      custom: false,
      alignX: 1,
      alignY: 1,
      style: "lightweight",
      magnets: null,
      pitch,
    };
    const open = { ...design, plate: plateLayout(design) };
    const bytes = await run("fit-sample", {
      ...sampleRequest(open, 0.2),
      format: "stl",
    });
    const view = new DataView(bytes.buffer, bytes.byteOffset);
    let most = 0;
    for (let at = 84; at < bytes.length; at += 50)
      for (let k = 12; k < 48; k += 12)
        most = Math.max(most, view.getFloat32(at + k, true));
    return most;
  };
  // Two cells with 7 mm between them.
  assert.ok(Math.abs((await width(42)) - 91) < 0.01);
  assert.ok(Math.abs((await width(50)) - 107) < 0.01);
});
