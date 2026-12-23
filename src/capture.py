"""Paper calibration and silhouette extraction. Image coordinates start at top left."""
import base64
from io import BytesIO

import pillow_heif

import cv2
import numpy as np


def decode_heic(payload):
    """Convert the primary HEIF image to a browser-readable PNG in memory."""
    try:
        try:
            photo = pillow_heif.open_heif(payload)
        except ValueError as exc:
            raise ValueError("Cannot read this HEIC photo. Try a JPEG export.") from exc
        width, height = photo.size
        if width * height > 64_000_000:
            raise ValueError("HEIC photos must be 64 megapixels or smaller.")
        image = photo.to_pillow()
        image.thumbnail((3200, 3200))
        image.info.clear()  # Do not return camera metadata in the converted PNG.
        output = BytesIO()
        image.save(output, format="PNG", compress_level=1)
        return output.getvalue()
    except (OSError, SyntaxError, RuntimeError, EOFError) as exc:
        raise ValueError("Cannot read this HEIC photo. Try a JPEG export.") from exc


def align_vertical(points):
    """Center the silhouette and rotate its major area axis onto Y."""
    # Polygon moments weight the filled area, independent of how many
    # vertices the contour approximation kept on each edge.
    m = cv2.moments(np.asarray(points, dtype=np.float32))
    xx, yy, xy = m["mu20"], m["mu02"], m["mu11"]
    points = np.asarray(points, dtype=float)
    # Nearly circular or square objects have no stable dominant axis.
    if np.hypot(xx - yy, 2 * xy) > 0.05 * (xx + yy):
        angle = 0.5 * np.arctan2(2 * xy, yy - xx)
        c, s = np.cos(angle), np.sin(angle)
        points = points @ np.array([[c, s], [-s, c]])
    return points - (points.min(axis=0) + points.max(axis=0)) / 2


def capture(data):
    w, h = data["size"]
    if not (1 <= w <= 3200 and 1 <= h <= 3200):
        raise ValueError("Invalid image size.")
    image = np.frombuffer(
        base64.b64decode(data["pixels"], validate=True), np.uint8
    ).reshape(h, w)
    if "corners" not in data:
        blur = cv2.GaussianBlur(image, (7, 7), 0)
        mask = cv2.threshold(blur, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
        contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
        for contour in sorted(contours, key=cv2.contourArea, reverse=True):
            hull = cv2.convexHull(contour)
            quad = cv2.approxPolyDP(
                hull, 0.018 * cv2.arcLength(hull, True), True
            ).reshape(-1, 2)
            if len(quad) == 4 and cv2.contourArea(quad) > w * h * 0.08:
                start = np.argmin(quad.sum(axis=1))
                return dict(corners=np.roll(quad, -start, axis=0).tolist())
        return dict(
            corners=[
                [0.1 * w, 0.1 * h],
                [0.9 * w, 0.1 * h],
                [0.9 * w, 0.9 * h],
                [0.1 * w, 0.9 * h],
            ],
            manual=True,
        )
    src = np.float32(data["corners"])
    if (
        src.shape != (4, 2)
        or not np.isfinite(src).all()
        or not cv2.isContourConvex(src)
        or cv2.contourArea(src, oriented=True) < 100
    ):
        raise ValueError("Place corners clockwise from the top left.")
    width, height = data["paper"]
    if not (20 <= width <= 1500 and 20 <= height <= 1500):
        raise ValueError("Paper dimensions must be 20–1500 mm.")
    scale = min(8, 3000 / max(width, height))
    x, y = round(width * scale), round(height * scale)
    matrix = cv2.getPerspectiveTransform(
        src, np.float32([[0, 0], [x, 0], [x, y], [0, y]])
    )
    paper = cv2.warpPerspective(image, matrix, (x, y))
    mask = cv2.threshold(
        cv2.GaussianBlur(paper, (5, 5), 0),
        0,
        255,
        cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU,
    )[1]
    border = round(2 * scale)
    mask[:border] = mask[-border:] = mask[:, :border] = mask[:, -border:] = 0
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    shapes = []
    for c in sorted(contours, key=cv2.contourArea, reverse=True):
        if cv2.contourArea(c) < 10 * scale**2:
            break
        a, b, u, v = cv2.boundingRect(c)
        if min(a, b, x - a - u, y - b - v) <= border:
            continue
        points = cv2.approxPolyDP(c, 0.25 * scale, True).reshape(-1, 2)
        if len(points) >= 3:
            shapes.append((align_vertical(points) / scale).round(3).tolist())
    if not shapes:
        raise ValueError(
            "No objects found. Use contrasting objects at least 3 mm from the paper edges."
        )
    return dict(shapes=shapes)
