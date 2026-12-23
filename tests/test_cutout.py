import base64
import io
import unittest
import zipfile
from xml.etree import ElementTree

import manifold3d as m
import cv2
import numpy as np

import pillow_heif
from PIL import Image

from src.capture import align_vertical, capture, decode_heic
from src.cutout import layout
from src.printing import plan, mesh, download, preview, color_parts, cutout_labels


def item(**settings):
    return dict(
        dict(
            points=[[-15, -5], [15, -5], [15, 5], [-15, 5]],
            angle=0,
            x=0,
            y=0,
            gap=0.5,
            depth=10,
            finger="off",
            diameter=12,
            fingerDepth=6,
        ),
        **settings
    )


def design(*items, **settings):
    return dict(
        dict(
            items=list(items),
            insert=False,
            lip=False,
            spacing=2,
            floor=2,
            wall=1.2,
            fit=0.3,
        ),
        **settings
    )


def job(config, bed=256, **options):
    return plan(
        dict(
            type="cutout",
            cutout=config,
            bedX=bed,
            bedY=bed,
            rotate=True,
            margin=0,
            **options
        )
    )


class CutoutTests(unittest.TestCase):
    def test_colored_labels(self):
        for insert in (False, True):
            config = design(
                item(x=60, y=34),
                insert=insert,
                lip=True,
                frame=dict(cols=3, rows=2),
                bodyColor="#224466",
                bandColor="#abcdef",
                textColor="#111111",
                bandMM=1.2 if insert else 5,
                labels=[
                    dict(text="M3", size=6, angle=-20, x=24, y=18),
                    dict(text="Bits", size=5, angle=90, x=92, y=42),
                ],
            )
            result = job(config)
            spec = result["pieces"][0]["spec"]
            parts = color_parts(spec, result["colors"])
            self.assertEqual([name for name, *_ in parts], ["Body", "Top band", "Text"])
            solids = [m.Manifold(m.Mesh(v, f)) for _, _, v, f in parts]
            for solid in solids:
                self.assertEqual(solid.status(), m.Error.NoError)
            body, band, text = solids
            self.assertAlmostEqual(text.bounding_box()[5], spec[4], places=4)
            self.assertAlmostEqual(text.bounding_box()[2], spec[4] - 0.6, places=4)
            self.assertAlmostEqual(
                band.bounding_box()[5] - band.bounding_box()[2],
                config["bandMM"],
                places=4,
            )
            self.assertAlmostEqual(
                (body ^ text).volume() + (band ^ text).volume(), 0, places=4
            )
            full = m.Manifold(m.Mesh(*mesh(spec)))
            self.assertAlmostEqual(
                sum(s.volume() for s in solids), full.volume(), delta=0.05
            )
            with zipfile.ZipFile(io.BytesIO(download(result))) as z:
                model = ElementTree.fromstring(z.read("3D/3dmodel.model"))
                self.assertEqual(len(model.findall(".//{*}component")), 3)
            ranges = preview(result)["meshes"]["cutout"][2]
            self.assertEqual([c for n, c in ranges], ["#224466", "#ABCDEF", "#111111"])
            self.assertNotIn("colors", job(config, fitSheetMM=0.4))

    def test_label_styles(self):
        config = design(
            item(x=60, y=45),
            frame=dict(cols=3, rows=2),
            bodyColor="#123456",
            textColor="#ffffff",
            bandColor="#abcdef",
            bandMM=0.4,
            labels=[
                dict(text="A", size=5, x=x, y=12, angle=0, style=style)
                for x, style in [(20, "flush"), (50, "engraved"), (80, "extruded")]
            ],
        )
        result = job(config)
        spec = result["pieces"][0]["spec"]
        parts = color_parts(spec, result["colors"])
        body, band, text = [m.Manifold(m.Mesh(v, f)) for _, _, v, f in parts]
        self.assertAlmostEqual(
            (body ^ text).volume() + (band ^ text).volume(), 0, places=4
        )
        vertices = parts[-1][2]
        for x, offset in [(20, 0), (50, -0.6), (80, 0.6)]:
            z = vertices[abs(vertices[:, 0] - x) < 10, 2]
            self.assertAlmostEqual(float(z.max()), spec[4] + offset, places=4)
            self.assertAlmostEqual(float(z.min()), spec[4] + offset - 0.6, places=4)
        stl = download(result, "stl")
        facets = np.frombuffer(stl, dtype=[("normal", "<f4", 3),
            ("points", "<f4", (3, 3)), ("attribute", "<u2")], offset=84)
        points = facets["points"].reshape(-1, 3)
        self.assertAlmostEqual(float(points[:, 2].max()), spec[4] + 0.6, places=4)
        self.assertTrue(np.isclose(points[:, 2], spec[4] - 0.6).any())
        # Identical raised and recessed glyphs cancel in the total volume.
        full = m.Manifold(m.Mesh(*mesh(spec)))
        self.assertAlmostEqual(
            body.volume() + band.volume() + text.volume(), full.volume(), delta=0.05
        )
        config["labels"][0]["style"] = "unknown"
        with self.assertRaisesRegex(ValueError, "Flush"):
            job(config)

    def test_label_placement(self):
        config = design(
            item(x=45, y=30),
            frame=dict(cols=2, rows=2),
            labels=[dict(text="M4", size=5, angle=0)],
        )
        result = layout(config)
        cutout_labels(config, result, True)
        label = result["labels"][0]
        self.assertFalse(label["bad"])
        self.assertTrue(label["paths"])
        self.assertAlmostEqual(label["height"], 5)
        config["labels"][0].update(x=45, y=30)
        with self.assertRaisesRegex(ValueError, "red label"):
            job(config)
        config["labels"][0].update(x=12, y=0)
        with self.assertRaisesRegex(ValueError, "red label"):
            job(config)
        config["labels"][0].update(x=25, y=16)
        config["labels"] *= 2
        with self.assertRaisesRegex(ValueError, "red label"):
            job(config)

    def test_fit_sheet(self):
        for insert, thickness in [(False, 0.4), (True, 0.6)]:
            config = design(
                item(depth=0.2, gap=0.6, finger="auto", fingerDepth=0.2),
                item(y=30, angle=12),
                insert=insert,
                lip=True,
            )
            result = job(config, fitSheetMM=thickness)
            spec = result["pieces"][0]["spec"]
            vertices, faces = mesh(spec)
            np.testing.assert_allclose(np.unique(vertices[:, 2]), [0, thickness])
            original = job(config)["pieces"][0]["spec"]
            self.assertIsNone(spec[1])
            self.assertEqual(spec[2:4], original[2:4])
            self.assertEqual([p for p, z in spec[-1]], [p for p, z in original[-1]])
            # Both faces have the same through-holes, even for shallow cuts.
            from shapely import Polygon, union_all

            holes = union_all([Polygon(p) for p, z in original[-1]])
            for z in np.unique(vertices[:, 2]):
                triangles = vertices[faces]
                surface = triangles[(triangles[:, :, 2] == z).all(axis=1)]
                face = union_all([Polygon(t[:, :2]) for t in surface])
                self.assertEqual(len(face.interiors), 2)
                self.assertLess(face.intersection(holes).area, 0.01)
            self.assertTrue(zipfile.is_zipfile(io.BytesIO(download(result))))
        with self.assertRaises(ValueError):
            job(config, fitSheetMM=0)
        with self.assertRaisesRegex(ValueError, "larger bed"):
            job(config, bed=20, fitSheetMM=0.4)

    def test_heic_import(self):
        photo = Image.new("RGB", (400, 600), "white")
        photo.paste("black", (60, 80, 200, 180))
        encoded = io.BytesIO()
        pillow_heif.from_pillow(photo).save(encoded)
        with Image.open(io.BytesIO(decode_heic(encoded.getvalue()))) as decoded:
            self.assertEqual(decoded.format, "PNG")
            self.assertEqual(decoded.size, photo.size)
            self.assertLess(decoded.getpixel((100, 100))[0], 20)
        with self.assertRaises(ValueError):
            decode_heic(b"broken")

    def test_perspective_and_separate_objects(self):
        sheet = np.full((1188, 840), 245, np.uint8)
        cv2.rectangle(sheet, (120, 180), (520, 260), 15, -1)
        cv2.circle(sheet, (400, 700), 120, 15, -1)
        cv2.circle(sheet, (400, 700), 60, 245, -1)
        transform = cv2.getPerspectiveTransform(
            np.float32([[0, 0], [839, 0], [839, 1187], [0, 1187]]),
            np.float32([[130, 50], [950, 110], [1000, 1270], [50, 1200]]),
        )
        image = cv2.warpPerspective(sheet, transform, (1100, 1350), borderValue=40)
        data = dict(
            size=[1100, 1350], pixels=base64.b64encode(image.tobytes()).decode()
        )
        result = capture(dict(data, **capture(data), paper=[210, 297]))
        self.assertEqual(len(result["shapes"]), 2)
        for points, expected in zip(result["shapes"], [(60, 60), (20, 100)]):
            np.testing.assert_allclose(np.ptp(points, axis=0), expected, atol=0.6)

    def test_vertical_import(self):
        objects = []
        for angle in (-75, -21, 0, 38, 90):
            points = cv2.boxPoints(((200, 100), (75, 12), angle))
            aligned = align_vertical(points)
            np.testing.assert_allclose(np.ptp(aligned, axis=0), [12, 75], atol=0.001)
            objects.append(item(points=aligned.tolist()))
        objects.append(item(angle=23))
        result = layout(design(*objects), "fixed")
        self.assertFalse(result["error"])
        self.assertEqual([p["angle"] for p in result["positions"]], [0] * 5 + [23])

    def test_pack_and_collision(self):
        config = design(item(), item())
        with self.assertRaisesRegex(ValueError, "too close"):
            job(config)
        packed = layout(config, True)
        self.assertEqual(packed["bad"], [])
        self.assertEqual((packed["cols"], packed["rows"]), (1, 1))
        np.testing.assert_allclose(np.ptp(packed["paths"][0][0], axis=0), [31, 11])
        with self.assertRaisesRegex(ValueError, "larger bed"):
            job(config, 40)

    def test_manual_position_survives_export(self):
        config = design(item(x=24, y=13, angle=15), frame=dict(cols=2, rows=1))
        result = layout(config)
        self.assertEqual(result["positions"], [dict(x=24, y=13, angle=15)])
        self.assertEqual((result["cols"], result["rows"]), (2, 1))
        for options in ({}, {"fitSheetMM": 0.4}):
            with zipfile.ZipFile(
                io.BytesIO(download(job(config, **options)))
            ) as archive:
                model = ElementTree.fromstring(archive.read("3D/3dmodel.model"))
                vertices = np.array(
                    [
                        [float(v.get(k)) for k in "xyz"]
                        for v in model.findall(".//{*}vertex")
                    ]
                )
            # CAD has a bottom-left origin. Verify every tool edge on the top face.
            top = vertices[vertices[:, 2] == vertices[:, 2].max(), :2]
            for point in result["paths"][0][0]:
                expected = [24 + point[0], 41.5 - 13 - point[1]]
                self.assertLess(np.linalg.norm(top - expected, axis=1).min(), 0.0001)

    def test_manual_edges_and_auto_pack(self):
        config = design(item(x=-10, y=16), frame=dict(cols=3, rows=1))
        result = layout(config)
        self.assertEqual(result["positions"][0], dict(x=17.5, y=16, angle=0))
        packed = layout(config, True)
        self.assertEqual(packed["cols"], 1)
        self.assertEqual(packed["positions"][0]["x"], 20.75)
        config = design(item(x=20, y=18), item(x=58, y=18), frame=dict(cols=1, rows=1))
        result = layout(config)
        self.assertEqual(result["cols"], 2)
        self.assertEqual([p["x"] for p in result["positions"]], [20, 58])

    def test_auto_straightens_diagonal_tools(self):
        config = design(item(angle=40, points=[[-55, -6], [55, -6], [55, 6], [-55, 6]]))
        result = layout(config, True)
        self.assertEqual(result["cols"] * result["rows"], 3)
        self.assertFalse(result["error"])

    def test_block_lip_depths_and_floor(self):
        config = design(item(), item(y=22, depth=16), lip=True)
        result = job(config)
        vertices, _ = mesh(result["pieces"][0]["spec"])
        z = vertices[:, 2]
        self.assertAlmostEqual(float(z.max()), 31.8, places=4)
        self.assertEqual(z.min(), 0)
        self.assertIn(12, z)
        self.assertIn(18, z)
        with zipfile.ZipFile(io.BytesIO(download(result))) as archive:
            self.assertIsNone(archive.testzip())

    def test_manual_height_keeps_recess_depth(self):
        for insert, body, total in [(False, 42, 45.8), (True, 25.4, 25.4)]:
            config = design(item(depth=12), bodyMM=body, lip=True, insert=insert)
            vertices, _ = mesh(job(config)["pieces"][0]["spec"])
            self.assertAlmostEqual(float(vertices[:, 2].max()), total, places=4)
            self.assertTrue(np.isclose(vertices[:, 2], body - 12).any())
            self.assertEqual(job(config, fitSheetMM=0.4)["fitSheetMM"], 0.4)

    def test_manual_floor_protection(self):
        config = design(item(finger="auto", fingerDepth=18), bodyMM=21, lip=True)
        with self.assertRaisesRegex(ValueError, "28.55 mm"):
            job(config)
        config.update(insert=True, bodyMM=19)
        with self.assertRaisesRegex(ValueError, "20 mm"):
            job(config)
        del config["bodyMM"]
        self.assertEqual(layout(config)["height"], 20)

    def test_insert_and_finger_recesses(self):
        for mode, count in [("manual", 2), ("auto", 3)]:
            config = design(item(finger=mode, fx=0, fy=5), insert=True, lip=True)
            self.assertEqual(len(layout(config)["cuts"]), count)
            vertices, _ = mesh(job(config)["pieces"][0]["spec"])
            np.testing.assert_allclose(np.ptp(vertices, axis=0), [38.5, 38.5, 12])
            self.assertIn(2, vertices[:, 2])
            self.assertIn(6, vertices[:, 2])

    def test_detached_recess(self):
        with self.assertRaisesRegex(ValueError, "touches"):
            job(design(item(finger="manual", fx=100, fy=0)))
