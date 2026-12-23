// Finds the outlines of objects in a photo, with OpenCV, and decodes HEIC
// photos.
//
// `capture` runs twice. Without corners it looks for the sheet of paper. With
// the corners the user confirmed, it straightens the photo so the paper is a
// true rectangle, traces every dark shape on it, and uses the paper's known
// size to turn pixels into millimeters.

// Release OpenCV matrices after each operation, including validation failures.
export async function capture({ size: [w, h], pixels, corners, paper }) {
  if (
    !Number.isInteger(w) ||
    !Number.isInteger(h) ||
    w < 1 ||
    h < 1 ||
    Math.max(w, h) > 3200 ||
    pixels.length !== w * h
  )
    throw Error("Invalid image size.");
  const cv = await (await import("@techstark/opencv-js")).default;
  const owned = [];
  function keep(mat) {
    owned.push(mat);
    return mat;
  }
  const mat = () => keep(new cv.Mat());
  const quad = (points) =>
    keep(cv.matFromArray(4, 1, cv.CV_32FC2, points.flat()));
  // Split the image into dark and light at the level that separates them best,
  // and list the outlines from large to small. `border` blanks the edge of the
  // paper.
  function contours(src, k, invert, border = 0) {
    const blur = mat(),
      mask = mat();
    cv.GaussianBlur(src, blur, new cv.Size(k, k), 0);
    cv.threshold(
      blur,
      mask,
      0,
      255,
      (invert ? cv.THRESH_BINARY_INV : cv.THRESH_BINARY) + cv.THRESH_OTSU,
    );
    if (border) {
      const { rows, cols, data } = mask;
      data.fill(0, 0, border * cols);
      data.fill(0, (rows - border) * cols);
      for (let i = 1; i < rows; i++)
        data.fill(0, i * cols - border, i * cols + border);
    }
    const vector = keep(new cv.MatVector());
    cv.findContours(
      mask,
      vector,
      mat(),
      cv.RETR_EXTERNAL,
      cv.CHAIN_APPROX_SIMPLE,
    );
    const sorted = [];
    for (let i = 0; i < vector.size(); i++) {
      const contour = vector.get(i);
      const area = cv.contourArea(contour);
      contour.delete();
      if (area > 0) sorted.push({ area, i });
    }
    return { vector, sorted: sorted.sort((a, b) => b.area - a.area) };
  }
  const points = (m) =>
    Array.from({ length: m.data32S.length / 2 }, (_, i) => [
      m.data32S[2 * i],
      m.data32S[2 * i + 1],
    ]);
  try {
    const image = keep(cv.matFromArray(h, w, cv.CV_8UC1, pixels));
    const approx = mat();
    if (!corners) {
      const { vector, sorted } = contours(image, 7, false),
        hull = mat();
      for (const { i } of sorted) {
        const c = vector.get(i);
        try {
          cv.convexHull(c, hull);
        } finally {
          c.delete();
        }
        cv.approxPolyDP(hull, approx, 0.018 * cv.arcLength(hull, true), true);
        const p = points(approx);
        // The largest shape with four corners is the paper. Start its corners
        // at the top left.
        if (p.length === 4 && cv.contourArea(approx) > 0.08 * w * h) {
          const sums = p.map(([a, b]) => a + b),
            start = sums.indexOf(Math.min(...sums));
          return { corners: [...p.slice(start), ...p.slice(0, start)] };
        }
      }
      return {
        manual: true,
        corners: [
          [0.1 * w, 0.1 * h],
          [0.9 * w, 0.1 * h],
          [0.9 * w, 0.9 * h],
          [0.1 * w, 0.9 * h],
        ],
      };
    }
    const issue = "Place corners clockwise from the top left.";
    if (
      corners.length !== 4 ||
      corners.some((p) => p.length !== 2 || !p.every(Number.isFinite))
    )
      throw Error(issue);
    const src = quad(corners);
    if (!cv.isContourConvex(src) || cv.contourArea(src, true) < 100)
      throw Error(issue);
    if (paper.length !== 2 || !paper.every((n) => n >= 20 && n <= 1500))
      throw Error("Paper dimensions must be 20–1500 mm.");
    const scale = Math.min(8, 3000 / Math.max(...paper)),
      [x, y] = paper.map((n) => Math.round(n * scale));
    const matrix = keep(
      cv.getPerspectiveTransform(
        src,
        quad([
          [0, 0],
          [x, 0],
          [x, y],
          [0, y],
        ]),
      ),
    );
    const flat = mat();
    cv.warpPerspective(image, flat, matrix, new cv.Size(x, y));
    const border = Math.round(2 * scale),
      { vector, sorted } = contours(flat, 5, true, border),
      shapes = [];
    for (const { area, i } of sorted) {
      if (area < 10 * scale ** 2) break;
      const c = vector.get(i);
      try {
        const { x: a, y: b, width, height } = cv.boundingRect(c);
        if (Math.min(a, b, x - a - width, y - b - height) <= border) continue;
        cv.approxPolyDP(c, approx, 0.25 * scale, true);
        const p = points(approx);
        if (p.length < 3) continue;
        // Turn long objects upright, so their width and length can be typed in.
        const { mu20: xx, mu02: yy, mu11: xy } = cv.moments(approx);
        const angle =
          Math.hypot(xx - yy, 2 * xy) > 0.05 * (xx + yy)
            ? 0.5 * Math.atan2(2 * xy, yy - xx)
            : 0;
        const cos = Math.cos(angle),
          sin = Math.sin(angle);
        const rotated = p.map(([u, v]) => [
          u * cos - v * sin,
          u * sin + v * cos,
        ]);
        const centers = [0, 1].map((k) => {
          const values = rotated.map((p) => p[k]);
          return (Math.min(...values) + Math.max(...values)) / 2;
        });
        shapes.push(
          rotated.map((p) =>
            p.map((v, k) => +((v - centers[k]) / scale).toFixed(3)),
          ),
        );
        if (shapes.length > 64) throw Error("Use up to 64 objects.");
      } finally {
        c.delete();
      }
    }
    if (!shapes.length)
      throw Error(
        "No objects found. Use contrasting objects at least 3 mm from the paper edges.",
      );
    return { shapes };
  } finally {
    while (owned.length) owned.pop().delete();
  }
}

export async function heic(file) {
  if (file.size > 40000000)
    throw Error("HEIC photos must be 40 MB or smaller.");
  const lib = await (await import("libheif-js/wasm-bundle.js")).default;
  const decoder = new lib.HeifDecoder();
  let images = [];
  const issue = "Cannot read this HEIC photo. Try a JPEG export.";
  try {
    images = decoder.decode(new Uint8Array(await file.arrayBuffer()));
    const image = images.find((i) => i.is_primary()) ?? images[0];
    if (!image) throw Error(issue);
    const w = image.get_width(),
      h = image.get_height();
    if (w * h > 64000000)
      throw Error("HEIC photos must be 64 megapixels or smaller.");
    const scale = Math.min(1, 3200 / Math.max(w, h));
    const canvas = new OffscreenCanvas(
      Math.round(w * scale),
      Math.round(h * scale),
    );
    const ctx = canvas.getContext("2d");
    const pixels = await new Promise((resolve) =>
      image.display(new ImageData(w, h), resolve),
    );
    if (!pixels) throw Error(issue);
    const bitmap = await createImageBitmap(pixels);
    try {
      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    } finally {
      bitmap.close();
    }
    return await canvas.convertToBlob({ type: "image/png" });
  } finally {
    for (const image of images) image.free();
    if (decoder.decoder) lib.heif_context_free(decoder.decoder);
  }
}
