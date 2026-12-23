// Rebuild from known fields. Imported JSON must never supply markup to the SVG editor.
export function readProject(data, colors) {
  function check(ok) {
    if (!ok) throw Error("Invalid or unsupported Grid Stow project.");
  }
  function number(n, min = -100000, max = 100000) {
    check(Number.isFinite(n) && n >= min && n <= max);
    return n;
  }
  function choice(value, values) {
    check(values.includes(value));
    return value;
  }
  const bool = (v) => choice(v, [true, false]);
  const text = (v) => {
    check(typeof v === "string" && v.length <= 1024);
    return v;
  };
  const point = (p) => {
    check(Array.isArray(p) && p.length === 2);
    return p.map((v) => number(v));
  };
  const cell = (n) => {
    check(Number.isInteger(n));
    return number(n, 1, 12);
  };
  check(data?.version === 1 && data.design && data.print);
  const { type, name, design: d, print } = data;
  check(text(name).trim() && name.length <= 80);
  choice(type, ["Baseplate", "Box", "Cutout"]);
  const unit = choice(data.unit, [
    "mm",
    "cm",
    "m",
    "in",
    "ft",
    ...(type === "Baseplate" ? [] : ["U"]),
  ]);
  const project = { version: 1, name, type, unit, print };
  if (type === "Baseplate") {
    const dimensions = point(d.dimensions);
    dimensions.forEach((n) => number(n, 42, 504));
    project.design = {
      dimensions,
      custom: bool(d.custom),
      alignX: choice(d.alignX, [0, 1, 2]),
      alignY: choice(d.alignY, [0, 1, 2]),
      style: choice(d.style, ["solid", "lightweight", "ultralight"]),
      color: choice(d.color, colors),
    };
    return project;
  }
  const design = (project.design = {
    bodyColor: choice(d.bodyColor, colors),
    textColor: choice(d.textColor, colors),
    bandColor: choice(d.bandColor, colors),
    bandMM: number(d.bandMM, 0, 172),
    wall: number(d.wall, 0, 10),
    floor: number(d.floor, 0, 168),
  });
  if (type === "Box") {
    Object.assign(design, {
      width: cell(d.width),
      depth: cell(d.depth),
      bodyMM: number(d.bodyMM, 14, 168),
      stackable: bool(d.stackable),
      label: d.label === null ? null : text(d.label),
      labelMode: choice(d.labelMode, ["blank", "engrave", "raised"]),
    });
    return project;
  }
  check(
    Array.isArray(d.items) &&
      d.items.length <= 64 &&
      Array.isArray(d.labels) &&
      d.labels.length <= 32,
  );
  Object.assign(design, {
    insert: bool(d.insert),
    lip: bool(d.lip),
    fit: number(d.fit),
    spacing: number(d.spacing),
  });
  if (d.bodyMM != null) design.bodyMM = number(d.bodyMM, 1, 168);
  if (d.frame)
    design.frame = { cols: cell(d.frame.cols), rows: cell(d.frame.rows) };
  design.items = d.items.map((o) => {
    check(Array.isArray(o.points) && o.points.length >= 3);
    return {
      points: o.points.map(point),
      name: text(o.name),
      ...(o.shape == null
        ? {}
        : { shape: choice(o.shape, ["rectangle", "circle"]) }),
      finger: choice(o.finger, ["off", "manual", "auto"]),
      ...Object.fromEntries(
        [
          "x",
          "y",
          "depth",
          "gap",
          "angle",
          "diameter",
          "fingerDepth",
          "fx",
          "fy",
        ].map((k) => [k, number(o[k])]),
      ),
    };
  });
  design.labels = d.labels.map((l) => ({
    text: text(l.text),
    size: number(l.size),
    angle: number(l.angle),
    style: choice(l.style, ["flush", "engraved", "extruded"]),
    ...(l.x == null ? {} : { x: number(l.x), y: number(l.y) }),
  }));
  return project;
}

// Version 1 files contain a single part, including its printer settings.
export function readCollection(data, colors) {
  if (data?.version === 1) {
    const part = readProject(data, colors);
    return { version: 2, name: part.name, parts: [part] };
  }
  if (
    data?.version !== 2 ||
    typeof data.name !== "string" ||
    !data.name.trim() ||
    data.name.length > 80 ||
    !Array.isArray(data.parts)
  )
    throw Error("Invalid or unsupported Grid Stow project.");
  return {
    version: 2,
    name: data.name,
    parts: data.parts.map((part) => readProject(part, colors)),
  };
}
