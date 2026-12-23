self.onmessage = async ({ data: { id, op, data } }) => {
  try {
    const value =
      op === "capture" || op === "heic"
        ? await (await import("./photos.js"))[op](data)
        : await (await import("./engine.js")).run(op, data);
    const transfer =
      value instanceof Uint8Array
        ? [value.buffer]
        : op === "pieces"
          ? value.map((bytes) => bytes.buffer)
          : Object.values(value.meshes ?? {}).flatMap(([v, f]) => [
              v.buffer,
              f.buffer,
            ]);
    self.postMessage({ id, value }, transfer);
  } catch (error) {
    self.postMessage({
      id,
      error: error?.message || "Unable to process this design.",
    });
  }
};
