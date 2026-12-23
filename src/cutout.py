"""Silhouette layout in mm, with Y increasing toward the front of the tray."""
from math import atan2, ceil, degrees, isfinite
from itertools import combinations
from shapely import MultiPoint, Polygon, Point, LineString, box
from shapely.geometry.polygon import orient
from shapely.affinity import rotate, translate
import manifold3d as m


def bounded(value, low, high):
    if not isfinite(value) or not low <= value <= high:
        raise ValueError(f"Use a value from {low} to {high}.")
    return value


def object_shape(item):
    points = item["points"]
    if not 3 <= len(points) <= 4096:
        raise ValueError("Use an outline with 3–4096 points.")
    for x, y in points:
        bounded(x, -3000, 3000)
        bounded(y, -3000, 3000)
    bounded(item["angle"], -36000, 36000)
    outline = Polygon(points)
    if not outline.is_valid:
        outline = outline.buffer(0)
    if outline.geom_type != "Polygon" or outline.area < 1:
        raise ValueError("Invalid object outline. Try a clearer photo.")
    cavity = outline.buffer(bounded(item["gap"], 0, 10), quad_segs=6)
    parts = [(Polygon(cavity.exterior), bounded(item["depth"], 0.2, 160))]
    mode = item["finger"]
    if mode != "off":
        radius = bounded(item["diameter"], 4, 80) / 2
        if mode == "auto":
            x, y, X, Y = cavity.bounds
            vertical = X - x > Y - y
            line = LineString(
                [(0, y - 1), (0, Y + 1)] if vertical else [(x - 1, 0), (X + 1, 0)]
            )
            a, b, c, d = cavity.intersection(line).bounds
            centers = [(a, b), (c, d)]
        else:
            centers = [
                (bounded(item["fx"], -3000, 3000), bounded(item["fy"], -3000, 3000))
            ]
        for center in centers:
            circle = Point(center).buffer(radius)
            if not circle.intersects(cavity):
                raise ValueError("Move the finger recess so it touches the cutout.")
            parts.append((circle, bounded(item["fingerDepth"], 0.2, 160)))
    return [(rotate(p, item["angle"], origin=(0, 0)), z) for p, z in parts]


def bounds(parts):
    return tuple(
        f(values)
        for f, values in zip((min, min, max, max), zip(*(p.bounds for p, _ in parts)))
    )


def arrange(items, shapes, gap, edge, allow_rotation=True):
    # Imports preserve the vertical silhouettes and any earlier manual rotations.
    sizes = []
    aligned = []
    for i, parts in enumerate(shapes):
        a, b, c, d = bounds(parts)
        sizes.append((c - a, d - b, i))
        if not allow_rotation:
            continue
        # Try straightening tools photographed at an angle as well.
        hull = MultiPoint([v for p, _ in parts for v in p.exterior.coords])
        rect = hull.minimum_rotated_rectangle
        u, v = rect.exterior.coords[:2]
        angle = (45 - degrees(atan2(v[1] - u[1], v[0] - u[0]))) % 90 - 45
        a, b, c, d = rotate(hull, angle, origin=(0, 0)).bounds
        aligned.append((c - a, d - b, i, angle))
    original = [(w, h, i, 0) for w, h, i in sizes]
    best = None
    variants = [original, aligned] if allow_rotation else [original]
    for candidates in variants:
        for key in (lambda s: max(s[:2]), lambda s: s[0] * s[1]):
            for cols in range(1, 13):
                limit = cols * 42 - 2 * edge
                free = [(0, 0, limit + gap, 504 - 2 * edge + gap)]
                placed = {}
                for w, h, i, offset in sorted(candidates, key=key, reverse=True):
                    orientations = [(w, h, offset)]
                    if allow_rotation:
                        orientations.append((h, w, offset + 90))
                    options = [
                        (y + l, x, t, k, l)
                        for x, y, r, b in free
                        for k, l, t in orientations
                        if x + k <= r - gap + 1e-7 and y + l <= b - gap + 1e-7
                    ]
                    if not options:
                        break
                    bottom, x, t, k, l = min(options)
                    y = bottom - l
                    X, Y = x + k + gap, bottom + gap
                    placed[i] = (x, y, t, bottom)
                    remaining = set()
                    for a, b, c, d in free:
                        if a >= X or b >= Y or c <= x or d <= y:
                            remaining.add((a, b, c, d))
                            continue
                        if a < x:
                            remaining.add((a, b, x, d))
                        if b < y:
                            remaining.add((a, b, c, y))
                        if c > X:
                            remaining.add((X, b, c, d))
                        if d > Y:
                            remaining.add((a, Y, c, d))
                    free = [
                        r
                        for r in remaining
                        if not any(
                            r != s
                            and r[0] >= s[0]
                            and r[1] >= s[1]
                            and r[2] <= s[2]
                            and r[3] <= s[3]
                            for s in remaining
                        )
                    ]
                else:
                    rows = ceil(
                        (max(p[3] for p in placed.values()) + 2 * edge - 1e-7) / 42
                    )
                    score = (
                        cols * rows,
                        max(cols, rows),
                        sum(abs(p[2]) for p in placed.values()),
                    )
                    if best is None or score < best[0]:
                        best = (score, placed)
    if not best:
        raise ValueError(
            "Objects exceed the 12 × 12 grid. Remove an object or reduce spacing."
        )
    for i, (x, y, t, _) in best[1].items():
        items[i]["angle"] = (items[i]["angle"] + t) % 360
        shapes[i] = object_shape(items[i])
        a, b, _, _ = bounds(shapes[i])
        items[i].update(x=x - a, y=y - b)


def layout(config, pack=False):
    items = config["items"]
    if not 1 <= len(items) <= 64:
        raise ValueError("Use 1–64 objects.")
    if sum(len(item["points"]) for item in items) > 16384:
        raise ValueError(
            "Too many outline points. Use fewer objects or a clearer photo."
        )
    for item in items:
        if not pack:
            bounded(item["x"], -10000, 10000)
            bounded(item["y"], -10000, 10000)
    insert = config["insert"]
    lip = config["lip"] and not insert
    inset = (
        bounded(config["wall"], 0.8, 3) + bounded(config["fit"], 0, 5) if insert else 0
    )
    gap = bounded(config["spacing"], 0.5, 20)
    edge = 0.25 + inset + max(gap, 3.8 if lip else 2)
    shapes = [object_shape(item) for item in items]
    if pack:
        arrange(items, shapes, gap, edge, allow_rotation=pack != "fixed")
    placed = [
        [(translate(p, item["x"], item["y"]), z) for p, z in parts]
        for item, parts in zip(items, shapes)
    ]
    all_parts = sum(placed, [])
    a, b, c, d = bounds(all_parts)
    cols, rows = [ceil((n + 2 * edge - 1e-7) / 42) for n in (c - a, d - b)]
    # After placement, keep the current grid as a minimum and translate
    # only enough to leave the required material at each edge.
    frame = config.get("frame") if not pack else None
    if frame:
        cols = max(cols, int(bounded(frame["cols"], 1, 12)))
        rows = max(rows, int(bounded(frame["rows"], 1, 12)))
    width, depth = [n * 42 - 0.5 - 2 * inset for n in (cols, rows)]
    margin = edge - 0.25 - inset
    if frame:
        dx = max(margin - a, min(0, width - margin - c))
        dy = max(margin - b, min(0, depth - margin - d))
    else:
        dx, dy = (width - c - a) / 2, (depth - d - b) / 2
    bad = set()
    for i, j in combinations(range(len(items)), 2):
        if any(p.distance(q) < gap - 1e-6 for p, _ in placed[i] for q, _ in placed[j]):
            bad.update((i, j))
    floor = bounded(config["floor"], 0.8, 10)
    deepest = max(z for _, z in all_parts)
    if any(label.get("style") == "engraved" for label in config.get("labels", [])):
        deepest = max(deepest, 0.6)
    minimum = deepest + floor + (0 if insert else 4.75)
    manual = config.get("bodyMM")
    if manual is None:
        height = minimum if insert else max(14, 7 * ceil(minimum / 7))
    else:
        height = bounded(manual, 1 if insert else 14, 168)
    error = ""
    if height + 1e-8 < minimum:
        required = ceil((minimum + (3.8 if lip else 0)) * 1000 - 1e-7) / 1000
        error = f"Set overall height to at least {required:g} mm to keep the minimum floor, or enable automatic height."
    if bad:
        error = "Cutouts too close. Move the red objects apart or auto arrange."
    if max(cols, rows) > 12 or height > 168:
        error = "Design exceeds 12 × 12 cells or 168 mm height."
    return dict(
        marginMM=margin,
        widthMM=width,
        depthMM=depth,
        cols=cols,
        rows=rows,
        height=height,
        lip=lip,
        radius=max(0.5, 3.75 - inset),
        error=error,
        bad=sorted(bad),
        positions=[dict(x=o["x"] + dx, y=o["y"] + dy, angle=o["angle"]) for o in items],
        paths=[
            [[list(v) for v in p.exterior.coords[:-1]] for p, _ in parts]
            for parts in shapes
        ],
        cuts=[
            (tuple((x + dx, depth - y - dy) for x, y in p.exterior.coords[:-1]), z)
            for p, z in all_parts
        ],
    )


def carve(base, width, depth, height, radius, cuts):
    if base is None:
        outline = box(radius, radius, width - radius, depth - radius).buffer(
            radius, quad_segs=8
        )
        base = m.CrossSection(list(orient(outline).exterior.coords[:-1])).extrude(
            height
        )
    tools = [
        m.CrossSection(list(orient(Polygon(points)).exterior.coords[:-1]))
        .extrude(z + 1)
        .translate((0, 0, height - z))
        for points, z in cuts
    ]
    part = m.Manifold.batch_boolean([base, *tools], m.OpType.Subtract)
    if part.status() != m.Error.NoError or part.is_empty():
        raise ValueError("Could not build the cutout.")
    return part
