"""Grid-aligned rectangular print planning and physical parts. All distances in mm."""
from functools import lru_cache
from itertools import combinations
from math import cos, sin, pi, isfinite, hypot
import base64
import io
import json
import re
import struct
from pathlib import Path
import zipfile

import manifold3d as m
import numpy as np
import shapely
from shapely.affinity import rotate as rotate_shape

if __package__:
    from . import cutout
else:
    import cutout

PITCH = 42
TAB = 3
M = m.Manifold


def number(value, low, high):
    value = float(value)
    if not isfinite(value) or not low <= value <= high:
        raise ValueError(f"Enter a value between {low} and {high}.")
    return value


def partition(count, first, last, capacity, strategy, tabs, limit):
    """Try the fewest strips first. Each cut puts a tab on the preceding strip."""
    for cuts in range(count):
        candidates = []
        for seams in combinations(range(1, count), cuts):
            ends = (0, *seams, count)
            spans = [b - a for a, b in zip(ends, ends[1:])]
            sizes = [
                n * PITCH
                + (first if i == 0 else 0)
                + (last if i == cuts else TAB if tabs else 0)
                for i, n in enumerate(spans)
            ]
            if max(spans) > limit or max(sizes) > capacity + 1e-8:
                continue
            if strategy == "balanced":
                score = sum(s * s for s in sizes)
            else:
                score = tuple(
                    -n for n in (spans if strategy == "first" else reversed(spans))
                )
            candidates.append((score, spans))
        if candidates:
            return min(candidates)[1]


def plate_style(data):
    # Accept older requests that only supplied a solid flag.
    style = data.get("style", "solid" if data.get("solid") else "lightweight")
    if style not in ("lightweight", "solid", "ultralight"):
        raise ValueError("Unknown baseplate style.")
    return style


def plan(data):
    if data.get("type") == "cutout":
        return cutout_plan(data)
    if data.get("type") == "box":
        return box_plan(data)
    p = data["plate"]
    nx, ny = (int(number(p[k], 1, 12)) for k in ("width", "depth"))
    left, right, back, front = (
        number(p[k], 0, 42) for k in ("left", "right", "back", "front")
    )
    bed = [number(data[k], 1, 2000) for k in ("bedX", "bedY")]
    margin = number(data["margin"], 0, 100)
    clearance = number(data["clearance"], 0.05, 0.5)
    tabs = bool(data["tabs"])
    limits = [int(number(data[k], 1, 12)) for k in ("maxX", "maxY")]
    options = []
    for rotated in [False, True]:
        if rotated and not data["rotate"]:
            continue
        w, h = bed[::-1] if rotated else bed
        xs = partition(
            nx, left, right, w - 2 * margin, data["strategy"], tabs, limits[0]
        )
        ys = partition(
            ny, back, front, h - 2 * margin, data["strategy"], tabs, limits[1]
        )
        if xs and ys:
            options.append((len(xs) * len(ys), rotated, xs, ys))
    if not options:
        raise ValueError(
            "No whole-cell split fits. Increase the bed size, reduce the margin or turn off dovetails."
        )
    count, rotated, xs, ys = min(options)
    tabs = tabs and count > 1
    pieces = []
    y = 0
    for row, rows in enumerate(ys):
        x = 0
        for col, cols in enumerate(xs):
            l = left if col == 0 else 0
            b = back if row == 0 else 0
            w = cols * PITCH + l + (right if col == len(xs) - 1 else 0)
            h = rows * PITCH + b + (front if row == len(ys) - 1 else 0)
            east, south = col < len(xs) - 1, row < len(ys) - 1
            spec = (
                cols,
                rows,
                l,
                b,
                w,
                h,
                plate_style(data),
                tabs,
                east,
                south,
                col > 0,
                row > 0,
                clearance,
            )
            size = [w + TAB * east * tabs, h + TAB * south * tabs]
            pieces.append(
                dict(
                    height=h,
                    spec=spec,
                    x=x,
                    y=y,
                    row=row,
                    col=col,
                    size=size[::-1] if rotated else size,
                )
            )
            x += w
        y += h
    return dict(pieces=pieces, bed=bed, rotated=rotated, columns=len(xs), rows=len(ys))


def rounded(size, radius, z):
    d = size / 2 - radius
    return [
        (x * d + radius * cos(a), y * d + radius * sin(a), z)
        for i, (x, y) in enumerate(((1, 1), (-1, 1), (-1, -1), (1, -1)))
        for a in ((i + j / 8) * pi / 2 for j in range(9))
    ]


@lru_cache
def socket(solid, base):
    # A small land between adjacent openings avoids zero-thickness shared edges.
    levels = [
        (36.3, 1.15, 0.35),
        (37.7, 1.85, 1.05),
        (37.7, 1.85, 2.85),
        (41.8, 3.9, 5),
        (41.8, 3.9, 6),
    ]
    rings = [rounded(w, r, z + base) for w, r, z in levels]
    recess = M.batch_boolean(
        [M.hull_points(a + b) for a, b in zip(rings, rings[1:])], m.OpType.Add
    )
    if not solid:
        recess += M.hull_points(rounded(32, 2, -1) + rounded(32, 2, base + 1))
    return recess


TAB_HEIGHT = 2.0
ROOF_GAP = 0.4
ENTRY = 0.25


def joint(gap):
    # Offset each sloping face along its normal. The end face moves by gap too.
    def profile(offset, z):
        end = TAB + offset
        neck = 3.5 + offset * hypot(1, 0.5)
        return [
            (x, sign * (neck + x / 2), z)
            for x, sign in [(-0.5, -1), (end, -1), (end, 1), (-0.5, 1)]
        ]

    if not gap:
        return M.hull_points(profile(0, 0) + profile(0, TAB_HEIGHT))
    # Independent Z relief for the bridged ceiling. Widen the first layers
    # at the socket mouth for insertion and first-layer squish.
    pocket = M.hull_points(profile(gap, -1) + profile(gap, TAB_HEIGHT + ROOF_GAP))
    entry = M.hull_points(profile(gap + ENTRY, 0) + profile(gap, ENTRY))
    return pocket + entry


@lru_cache(maxsize=6)
def cutout_solid(spec):
    _, block, width, depth, height, radius, cuts = spec
    return cutout.carve(
        box_solid(*block) if block else None, width, depth, height, radius, cuts
    )


@lru_cache(maxsize=32)
def mesh(spec):
    if spec[0] == "cutout":
        result = cutout_solid(spec).to_mesh()
        return result.vert_properties[:, :3].copy(), result.tri_verts.copy()
    if spec[0] == "box":
        return box_mesh(*spec[1:])
    cols, rows, l, b, w, h, style, tabs, east, south, west, north, gap = spec
    solid = style == "solid"
    base = 3 if tabs else 1.65 if solid else 0
    # Keep seam corners square. Round only the four exterior corners.
    corners = [(w, h), (0, h), (0, 0), (w, 0)]
    outline = []
    for i, (cx, cy) in enumerate(corners):
        interior = (
            (i in (0, 3) and east)
            or (i in (1, 2) and west)
            or (i < 2 and north)
            or (i >= 2 and south)
        )
        radius = 0 if interior else 4
        for j in range(9 if radius else 1):
            a = (i + j / 8) * pi / 2
            outline.append(
                (
                    cx + radius * (cos(a) + (1 if not cx else -1)),
                    cy + radius * (sin(a) + (1 if not cy else -1)),
                )
            )
    # Trim the rim within the straight wall, preserving the seat and joint layer.
    rim = 2.2 if style == "ultralight" else 5
    block = M.extrude(m.CrossSection([outline]), base + rim)
    xs = [l + 21 + i * 42 for i in range(cols)]
    ys = [h - b - 21 - i * 42 for i in range(rows)]
    cuts = [socket(solid, base).translate((x, y, 0)) for x in xs for y in ys]
    if tabs:
        male, female = joint(0), joint(gap)
        for y in ys:
            if east:
                block += male.translate((w, y, 0))
            if west:
                cuts.append(female.translate((0, y, 0)))
        for x in xs:
            if south:
                block += male.rotate((0, 0, -90)).translate((x, 0, 0))
            if north:
                cuts.append(female.rotate((0, 0, -90)).translate((x, h, 0)))
    part = M.batch_boolean([block, *cuts], m.OpType.Subtract)
    if part.status() != m.Error.NoError or part.is_empty():
        raise ValueError("Could not build this part.")
    result = part.to_mesh()
    return result.vert_properties[:, :3].copy(), result.tri_verts.copy()


def preview(result):
    if "colors" in result:
        piece = result["pieces"][0]
        key = piece["spec"][0]
        parts = color_parts(piece.pop("spec"), result["colors"])
        vertices, faces, ranges = [], [], []
        offset = 0
        for _, color, v, f in parts:
            vertices.append(v)
            faces.append(f + offset)
            ranges.append([len(v), color])
            offset += len(v)
        piece["key"] = key
        encoded = [
            base64.b64encode(a.tobytes()).decode()
            for a in (np.vstack(vertices), np.vstack(faces))
        ]
        return dict(**result, meshes={key: encoded + [ranges]})

    meshes = {}
    for piece in result["pieces"]:
        spec = piece.pop("spec")
        key = "cutout" if spec[0] == "cutout" else str(spec)
        if key not in meshes:
            meshes[key] = [base64.b64encode(a.tobytes()).decode() for a in mesh(spec)]
        piece["key"] = key
    return dict(**result, meshes=meshes)


def pack(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, content in files.items():
            archive.writestr(name, content)
    return buf.getvalue()


def binary_stl(vertices, faces):
    # Binary STL uses packed 50-byte records. Coordinates are in millimeters.
    records = np.zeros(len(faces), dtype=[
        ("normal", "<f4", 3), ("points", "<f4", (3, 3)), ("attribute", "<u2")
    ])
    records["points"] = vertices[faces]
    a, b, c = records["points"].transpose(1, 0, 2).astype(np.float64)
    normals = np.cross(b - a, c - a)
    lengths = np.linalg.norm(normals, axis=1)
    valid = lengths > 0
    if not valid.all():
        records = records[valid]
        normals, lengths = normals[valid], lengths[valid]
    records["normal"] = normals / lengths[:, None]
    return struct.pack("<80sI", b"Grid Stow (mm)", len(records)) + records.tobytes()


def mesh_xml(vertices, faces):
    points = "".join(
        f'<vertex x="{x:.6f}" y="{y:.6f}" z="{z:.6f}"/>' for x, y, z in vertices
    )
    triangles = "".join(f'<triangle v1="{a}" v2="{b}" v3="{c}"/>' for a, b, c in faces)
    return (
        f"<mesh><vertices>{points}</vertices><triangles>{triangles}</triangles></mesh>"
    )


def serialize_mesh(vertices, faces, fmt, rotate=False):
    if rotate:
        vertices = vertices[:, [1, 0, 2]].copy()
        vertices[:, 0] *= -1
    vertices = vertices - vertices.min(axis=0)
    if fmt == "stl":
        return binary_stl(vertices, faces)
    obj = f'<object id="1" type="model">{mesh_xml(vertices,faces)}</object>'
    return package_model(obj, 1)


def package_model(resources, build_id):
    return pack(
        {
            "[Content_Types].xml": '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>',
            "_rels/.rels": '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>',
            "3D/3dmodel.model": f'<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>{resources}</resources><build><item objectid="{build_id}"/></build></model>',
        }
    )


def download(result, fmt="3mf"):
    if fmt not in ("3mf", "stl"):
        raise ValueError("Choose 3MF or STL.")
    pieces = result["pieces"]

    def export(spec):
        colors = result.get("colors")
        if colors and fmt == "3mf":
            return color_3mf(color_parts(spec, colors), result["rotated"], spec[0])
        if colors and colors.get("labels"):
            # Fuse cutout lettering so STL has no internal material boundaries.
            body, text = labeled_cutout(spec, colors["labels"])
            solid = (body + text).to_mesh()
            vertices, faces = solid.vert_properties[:, :3], solid.tri_verts
        else:
            vertices, faces = mesh(spec)
        return serialize_mesh(vertices, faces, fmt, result["rotated"])

    if len(pieces) == 1:
        return export(pieces[0]["spec"])
    return pack({
        f"plate-{i:02d}.{fmt}": export(p["spec"])
        for i, p in enumerate(pieces, 1)
    })


def fit_sample(data, fmt="3mf"):
    """Two single-cell parts using the production joint, on one print bed."""
    gap = number(data["clearance"], 0.05, 0.5)
    common = (1, 1, 0, 0, PITCH, PITCH, plate_style(data), True)
    left, a = mesh((*common, True, False, False, False, gap))
    right, b = mesh((*common, False, False, True, False, gap))
    vertices = np.vstack([left, right + [PITCH + TAB + 4, 0, 0]])
    return serialize_mesh(vertices, np.vstack([a, b + len(left)]), fmt)


def cutout_plan(data):
    config = data["cutout"]
    layout = cutout.layout(config)
    if layout["error"]:
        raise ValueError(layout["error"])
    width, depth, height = layout["widthMM"], layout["depthMM"], layout["height"]
    cuts = layout["cuts"]
    sheet = "fitSheetMM" in data
    if sheet:
        height = number(data["fitSheetMM"], 0.1, 2)
        # Extend every tool below the sheet, including shallow finger recesses.
        cuts = [(points, height + 1) for points, _ in cuts]
    block = (
        None
        if sheet or config["insert"]
        else (
            layout["cols"],
            layout["rows"],
            height,
            1.2,
            1.2,
            layout["lip"],
            None,
            "blank",
            True,
        )
    )
    spec = (
        "cutout",
        block,
        width,
        depth,
        height,
        layout["radius"],
        tuple(cuts),
    )
    result = single_plan(data, width, depth, spec)
    if sheet:
        result["fitSheetMM"] = height
    elif "bodyColor" in config or config.get("labels"):
        labels = cutout_labels(config, layout)
        if layout["error"]:
            raise ValueError(layout["error"])
        apply_colors(result, config, height, layout["lip"])
        result["colors"]["labels"] = labels
    return result


def box_plan(data):
    box = data["box"]
    cols, rows = (number(box[k], 1, 12) for k in ("width", "depth"))
    if not cols.is_integer() or not rows.is_integer():
        raise ValueError("Width and depth must be whole grid units.")
    stack = bool(box.get("stackable"))
    if "bodyMM" in box:
        height = number(box["bodyMM"], 14, 168)
    else:
        height = number(box["height"], 2, 24) * 7
    mode = box.get("labelMode", "engrave")
    if mode not in ("blank", "engrave", "raised"):
        raise ValueError("Unknown label style.")
    label = box.get("label")
    if label is not None:
        if (
            not isinstance(label, str)
            or len(label) > 40
            or (label and not label.isprintable())
        ):
            raise ValueError("Use up to 40 printable characters.")
        label = "" if mode == "blank" else label.strip()
    wall = number(box["wall"], 0.8, 3)
    floor = number(box["floor"], 0.8, 3)
    width, depth = cols * PITCH - 0.5, rows * PITCH - 0.5
    if height <= 4.75 + floor:
        raise ValueError("Increase the box height to leave room above the floor.")
    spec = ("box", int(cols), int(rows), height, wall, floor, stack, label, mode)
    result = single_plan(data, width, depth, spec)
    if "bodyColor" in box:
        apply_colors(result, box, height, stack)
    return result


def apply_colors(result, box, height, stack):
    colors = {}
    for name in ("bodyColor", "textColor", "bandColor"):
        value = box.get(name, box.get("bodyColor", "#40af93"))
        if not isinstance(value, str) or not re.fullmatch(r"#[0-9a-fA-F]{6}", value):
            raise ValueError("Choose a valid filament color.")
        colors[name] = value.upper()
    colors["bandMM"] = number(
        box.get("bandMM", 0), 0, round(height + (3.8 if stack else 0) - 0.2, 3)
    )
    if 0 < colors["bandMM"] < 0.2:
        raise ValueError("The top band must be at least 0.2 mm high.")
    result["colors"] = colors


def single_plan(data, width, depth, spec):
    bed = [number(data[k], 1, 2000) for k in ("bedX", "bedY")]
    margin = number(data["margin"], 0, 100)
    for rotate in [False, True] if data["rotate"] else [False]:
        size = [depth, width] if rotate else [width, depth]
        if all(n + 2 * margin <= limit for n, limit in zip(size, bed)):
            break
    else:
        raise ValueError(
            "This part needs a larger bed. Reduce its footprint or margin to print in one piece."
        )
    piece = dict(spec=spec, x=0, y=0, row=0, col=0, size=size, height=depth)
    result = dict(pieces=[piece], bed=bed, rotated=rotate, columns=1, rows=1)
    return result


@lru_cache
def box_foot():
    # Standard 4.75 mm stepped Gridfinity foot. One per occupied cell.
    rings = [
        rounded(w, r, z)
        for w, r, z in [
            (35.6, 0.8, 0),
            (37.2, 1.6, 0.8),
            (37.2, 1.6, 2.6),
            (41.5, 3.75, 4.75),
        ]
    ]
    return M.batch_boolean(
        [M.hull_points(a + b) for a, b in zip(rings, rings[1:])], m.OpType.Add
    )


@lru_cache
def label_font():
    path = (
        Path(__file__).resolve().parent.parent
        / "node_modules/three/examples/fonts/helvetiker_bold.typeface.json"
    )
    return json.loads(path.read_text())["glyphs"]


@lru_cache(maxsize=128)
def lettering(text, available=None):
    # Three.js typeface paths use clockwise outer contours and put the
    # destination before the control point in quadratic commands.
    glyphs = label_font()
    paths = []
    x = 0
    for letter in text:
        glyph = glyphs.get(letter)
        if not glyph:
            raise ValueError(f"Unsupported label character: {letter}")
        tokens = iter(glyph.get("o", "").split())
        for command in tokens:
            point = np.array([x + float(next(tokens)), float(next(tokens))])
            if command == "m":
                paths.append([point])
            elif command == "l":
                paths[-1].append(point)
            elif command == "q":
                start = paths[-1][-1]
                control = np.array([x + float(next(tokens)), float(next(tokens))])
                for t in np.linspace(0, 1, 7)[1:]:
                    paths[-1].append(
                        (1 - t) ** 2 * start + 2 * t * (1 - t) * control + t * t * point
                    )
        x += glyph["ha"]
    if not paths:
        raise ValueError("Use visible label characters.")
    letters = m.CrossSection([path[::-1] for path in paths])
    if letters.is_empty():
        raise ValueError("Choose a different label.")
    x0, y0, x1, y1 = letters.bounds()
    centered = letters.translate((-(x0 + x1) / 2, -(y0 + y1) / 2))
    if available is None:
        return centered
    scale = min(0.006, available / (x1 - x0), 8 / (y1 - y0))
    if scale < 0.003:
        raise ValueError("Shorten the label or use a wider box for legible text.")
    return centered.scale((scale, scale))


def box_mesh(*args):
    result = box_solid(*args).to_mesh()
    return result.vert_properties[:, :3].copy(), result.tri_verts.copy()


@lru_cache(maxsize=8)
def box_solid(
    cols,
    rows,
    height,
    wall,
    floor,
    stack=False,
    label=None,
    mode="engrave",
    solid=False,
):
    width, depth = cols * PITCH - 0.5, rows * PITCH - 0.5

    def ring(inset, z):
        r = 3.75 - inset
        # Concentric corner arcs give a uniform wall thickness.
        points = []
        for i, (x, y) in enumerate(
            (
                (width - 3.75, depth - 3.75),
                (3.75, depth - 3.75),
                (3.75, 3.75),
                (width - 3.75, 3.75),
            )
        ):
            for j in range(9):
                a = (i + j / 8) * pi / 2
                points.append((x + r * cos(a), y + r * sin(a), z))
        return points

    top = height + (3.8 if stack else 0)
    outer = M.hull_points(ring(0, 4.75) + ring(0, top))
    profile = [] if solid else [(wall, 4.75 + floor)]
    if stack:
        # Inset from the outside at each Z level. A 45 degree shoulder
        # supports the lip from below, with 0.6 mm left at the crown.
        if not solid:
            profile += [(wall, height - abs(2.6 - wall) - 0.4), (2.6, height - 0.4)]
        profile += [
            (2.6, height),
            (1.9, height + 0.7),
            (1.9, height + 2.5),
            (0.6, top),
            (0.6, top + 1),
        ]
    elif not solid:
        profile.append((wall, top + 1))
    rings = [ring(inset, z) for inset, z in profile]
    cavity = M.batch_boolean(
        [M.hull_points(a + b) for a, b in zip(rings, rings[1:])], m.OpType.Add
    )
    shell = outer - cavity if rings else outer
    if label is not None:
        # Keep the label below the seated foot. The sloping underside
        # meets the floor on shallow boxes and the back wall on tall ones.
        # Lower the shelf for raised type so its highest surface stays
        # 0.8 mm below the nominal rim even when another box is seated.
        raised = mode == "raised"
        z = height - (1.4 if raised else 0.8)
        shelf = M.hull_points(
            [
                (x, depth - offset, level)
                for x in (1, width - 1)
                for offset, level in [(0.5, z), (15, z), (15, z - 1.5), (0.5, z - 16)]
            ]
        )
        shelf = shelf ^ M.cube((width, depth, z - 4.75)).translate((0, 0, 4.75))
        shell += shelf ^ outer
        if label:
            glyphs = lettering(label, width - 10)
            # Overlap the shelf to fuse the lettering into one printable solid.
            start = z - (0.4 if raised else 0.6)
            text = M.extrude(glyphs, 1).translate((width / 2, depth - 9, start))
            shell = shell + text if raised else shell - text
    feet = [
        box_foot().translate((20.75 + i * PITCH, 20.75 + j * PITCH, 0))
        for i in range(cols)
        for j in range(rows)
    ]
    part = M.batch_boolean([shell, *feet], m.OpType.Add)
    if part.status() != m.Error.NoError or part.is_empty():
        raise ValueError("Could not build the box.")
    return part


def cutout_labels(config, layout, preview_paths=False):
    """Use identical centered outlines in the SVG editor and the solid inlays."""
    labels = config.get("labels", [])
    layout["labels"] = []
    if not labels:
        return []
    if len(labels) > 32:
        raise ValueError("Use up to 32 labels.")
    w, d = layout["widthMM"], layout["depthMM"]
    margin = 3.6 if layout["lip"] else 1.6
    surface = shapely.box(margin, margin, w - margin, d - margin)
    obstacles = [shapely.Polygon(points) for points, _ in layout["cuts"]]
    specs = []
    for label in labels:
        if not isinstance(label.get("text"), str):
            raise ValueError("Enter label text.")
        text = label["text"].strip()
        if not text or len(text) > 40 or not text.isprintable():
            raise ValueError("Enter 1–40 printable characters per label.")
        style = label.get("style", "flush")
        if style not in ("flush", "engraved", "extruded"):
            raise ValueError("Choose Flush, Engraved or Extruded for each label.")
        size = number(label["size"], 2, 40)
        angle = number(label["angle"], -360, 360)
        glyphs = label_glyphs(text, size)
        left, bottom, right, top = glyphs.bounds()
        rect = rotate_shape(
            shapely.box(left, bottom, right, top), -angle, origin=(0, 0)
        )
        if label.get("x") is None:
            # Search from the front edge for a clear patch on the top surface.
            a, b, c, e = rect.bounds
            x, y = w / 2, d / 2
            xs = np.linspace(margin - a, w - margin - c, 41)
            ys = np.linspace(margin - b, d - margin - e, 49)
            xs, ys = np.meshgrid(xs[np.argsort(abs(xs - w / 2))], ys)
            candidates = shapely.box(xs + a, ys + b, xs + c, ys + e)
            occupied = shapely.union_all(obstacles).buffer(0.5)
            shapely.prepare(occupied)
            free = np.flatnonzero(~shapely.intersects(occupied, candidates))
            if free.size:
                # Prefer a little space for resizing before falling back to the rim.
                padded = free[
                    (ys.flat[free] + b >= margin + 2)
                    & (ys.flat[free] + e <= d - margin - 2)
                ]
                choice = padded[0] if padded.size else free[0]
                x, y = float(xs.flat[choice]), float(ys.flat[choice])
        else:
            x = number(label["x"], -2000, 2000)
            y = d - number(label["y"], -2000, 2000)
        rect = shapely.affinity.translate(rect, x, y)
        bad = not surface.buffer(1e-6).covers(rect) or any(
            rect.distance(p) < 0.35 for p in obstacles
        )
        if bad and not layout["error"]:
            layout[
                "error"
            ] = "Move or shrink the red label to clear the rim, cutouts and other labels."
        obstacles.append(rect)
        if preview_paths:
            paths = [
                (np.asarray(p) * [1, -1]).round(4).tolist()
                for p in glyphs.to_polygons()
            ]
            layout["labels"].append(
                dict(
                    x=x,
                    y=d - y,
                    width=right - left,
                    height=top - bottom,
                    paths=paths,
                    style=style,
                    bad=bad,
                )
            )
        specs.append((text, size, angle, x, y, style))
    return specs


@lru_cache(maxsize=128)
def label_glyphs(text, size):
    glyphs = lettering(text)
    _, bottom, _, top = glyphs.bounds()
    scale = size / (top - bottom)
    return glyphs.scale((scale, scale))


def labeled_cutout(spec, labels):
    height = spec[4]
    body = cutout_solid(spec)
    pockets, letters = [], []
    for value, size, angle, x, y, style in labels:
        outline = label_glyphs(value, size).rotate(-angle)
        # Keep a 0.6 mm text-colored floor below the visible engraving.
        bottom = height - {"flush": 0.6, "engraved": 1.2, "extruded": 0}[style]
        if style != "extruded":
            pockets.append(
                outline.extrude(height - bottom + 0.1).translate((x, y, bottom))
            )
        letters.append(outline.extrude(0.6).translate((x, y, bottom)))
    if pockets:
        body = M.batch_boolean([body, *pockets], m.OpType.Subtract)
    text = M.batch_boolean(letters, m.OpType.Add) if letters else None
    return body, text


def color_parts(spec, colors):
    if spec[0] == "cutout":
        _, block, _, _, height, _, _ = spec
        body, text = labeled_cutout(spec, colors["labels"])
        return split_colors(
            body, text, colors, height + (3.8 if block and block[5] else 0)
        )

    _, cols, rows, height, wall, floor, stack, label, mode = spec
    body = box_solid(*spec[1:])
    text = None
    if label:
        # Leave the top of an engraving recessed. Its contrasting floor is
        # three 0.2 mm layers thick. Raised letters start at the shelf plane.
        z = height - (1.4 if mode == "raised" else 2.0)
        width, depth = cols * PITCH - 0.5, rows * PITCH - 0.5
        glyphs = lettering(label, width - 10)
        insert = M.extrude(glyphs, 0.6).translate((width / 2, depth - 9, z))
        text, body = body.split(insert)
    return split_colors(body, text, colors, height + (3.8 if stack else 0))


def split_colors(body, text, colors, overall):
    sections = []
    band = colors["bandMM"]
    if band and colors["bodyColor"] != colors["bandColor"]:
        upper, body = body.split_by_plane((0, 0, 1), overall - band)
        sections.append(("Top band", colors["bandColor"], upper))
    sections.insert(0, ("Body", colors["bodyColor"], body))
    if text is not None:
        sections.append(("Text", colors["textColor"], text))
    parts = []
    for name, color, part in sections:
        if part.is_empty() or part.status() != m.Error.NoError:
            raise ValueError(f"Unable to generate {name}.")
        result = part.to_mesh()
        parts.append(
            (name, color, result.vert_properties[:, :3].copy(), result.tri_verts.copy())
        )
    return parts


def color_3mf(parts, rotate, kind="box"):
    # All volumes share one coordinate system. Re-centering a volume on its
    # own would drop the lettering and band to the build surface.
    palette = list(dict.fromkeys(color for _, color, _, _ in parts))
    bases = "".join(
        f'<base name="{color}" displaycolor="{color}FF"/>' for color in palette
    )
    resources = f'<basematerials id="10">{bases}</basematerials>'
    root = len(parts) + 1
    components = ""
    depth = max(v[:, 1].max() for _, _, v, _ in parts)
    for i, (name, color, v, f) in enumerate(parts, 1):
        if rotate:
            v = v[:, [1, 0, 2]].copy()
            v[:, 0] = depth - v[:, 0]
        index = palette.index(color)
        resources += f'<object id="{i}" name="{name}" type="model" pid="10" pindex="{index}">{mesh_xml(v,f)}</object>'
        components += f'<component objectid="{i}"/>'
    resources += f'<object id="{root}" type="model" name="Gridfinity {kind}"><components>{components}</components></object>'
    return package_model(resources, root)
