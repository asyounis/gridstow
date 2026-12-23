import io
import unittest
import zipfile
from xml.etree import ElementTree

import manifold3d as m
import numpy as np
from src.printing import plan, download, mesh, fit_sample, joint


def settings(**overrides):
    return dict(
        dict(
            plate=dict(width=10, depth=8, left=0, right=0, back=0, front=0),
            solid=False,
            bedX=256,
            bedY=256,
            margin=0,
            clearance=0.2,
            tabs=True,
            rotate=True,
            strategy="balanced",
            maxX=12,
            maxY=12,
        ),
        **overrides,
    )


class PrintingTests(unittest.TestCase):
    def test_split_and_margin(self):
        for strategy, widths in [
            ("balanced", [213, 210]),
            ("first", [255, 168]),
            ("last", [171, 252]),
        ]:
            pieces = plan(settings(strategy=strategy))["pieces"]
            self.assertEqual([p["size"][0] for p in pieces[:2]], widths)
        self.assertEqual(
            plan(settings(margin=1, strategy="first"))["pieces"][0]["size"][0], 213
        )
        self.assertEqual(plan(settings(maxX=3))["columns"], 4)
        with self.assertRaises(ValueError):
            plan(settings(bedX=44, rotate=False))

    def test_custom_rotated(self):
        data = settings(bedX=340, bedY=425)
        data["plate"].update(left=1.25, right=3, front=1, back=2)
        result = plan(data)
        self.assertTrue(result["rotated"])
        self.assertEqual(result["pieces"][0]["size"], [339, 424.25])
        self.assertEqual(len(result["pieces"]), 1)
        self.check_file(download(result), [339, 424.25, 5])
        self.assertEqual(len(plan(dict(data, rotate=False))["pieces"]), 2)

    def test_dovetail_fit(self):
        for clearance in (0.05, 0.2, 0.5):
            data = settings(clearance=clearance)
            data["plate"].update(left=2.5, right=1.5, front=3.25, back=10)
            parts = []
            for p in plan(data)["pieces"]:
                spec = p["spec"]
                part = m.Manifold(m.Mesh(*mesh(spec))).translate(
                    (p["x"], -p["y"] - spec[5], 0)
                )
                self.assertEqual(part.status(), m.Error.NoError)
                for other in parts:
                    self.assertLess(abs((part ^ other).volume()), 1e-4)
                parts.append(part)

    def test_fit_sample(self):
        for gap in (0.05, 0.15, 0.2, 0.3, 0.5):
            pocket = joint(gap)
            section = pocket.slice(1).to_polygons()[0]
            tip = section[section[:, 0].argmax()]
            self.assertAlmostEqual(tip[0], 3 + gap, places=5)
            normal_gap = (abs(tip[1]) - 3.5 - 0.5 * tip[0]) / np.hypot(1, 0.5)
            self.assertAlmostEqual(normal_gap, gap, places=5)
            self.assertAlmostEqual(
                pocket.bounding_box()[5] - joint(0).bounding_box()[5], 0.4
            )
            for solid in (False, True):
                self.check_file(
                    fit_sample(settings(clearance=gap, solid=solid)), [91, 42, 8]
                )
        for gap in (0, 0.51):
            with self.assertRaises(ValueError):
                fit_sample(settings(clearance=gap))

    def test_box_geometry(self):
        for w, d, h, wall, floor in [
            (1, 1, 2, 0.8, 0.8),
            (3, 2, 6, 1.2, 1.2),
            (2, 4, 24, 3, 3),
        ]:
            data = settings(
                type="box", box=dict(width=w, depth=d, height=h, wall=wall, floor=floor)
            )
            result = plan(data)
            self.assertEqual(len(result["pieces"]), 1)
            self.check_file(download(result), [42 * w - 0.5, 42 * d - 0.5, 7 * h])
            box = m.Manifold(m.Mesh(*mesh(result["pieces"][0]["spec"])))
            self.assertEqual(len(box.decompose()), 1)
            self.assertEqual(len(box.slice(1).to_polygons()), w * d)
            self.assertEqual(len(box.slice(4.75 + floor - 0.1).to_polygons()), 1)
            outer, inner = box.slice(4.75 + floor + 0.1).to_polygons()
            self.assertAlmostEqual(
                abs(np.ptp(outer[:, 0]) - np.ptp(inner[:, 0])), 2 * wall, places=4
            )
            plate_data = settings(
                plate=dict(width=w, depth=d, left=0, right=0, front=0, back=0)
            )
            base = m.Manifold(m.Mesh(*mesh(plan(plate_data)["pieces"][0]["spec"])))
            seated = box.translate((0.25, 0.25, 0.35))
            self.assertLess(abs((base ^ seated).volume()), 0.001)
            self.assertGreater((base ^ seated.translate((0, 0, -0.1))).volume(), 0)

    def test_stackable_box_with_label(self):
        def model(opts):
            result = plan(settings(type="box", box=opts))
            return m.Manifold(m.Mesh(*mesh(result["pieces"][0]["spec"])))

        for wall in (0.8, 1.2, 3):
            options = dict(
                width=3, depth=2, wall=wall, floor=1.2, bodyMM=47, stackable=True
            )
            upper = model(options)
            shelf = model(dict(options, label=""))
            labeled = dict(options, label="M3 Bolts")
            lower = model(labeled)
            self.assertGreater(shelf.volume(), lower.volume())
            self.assertGreater(lower.volume(), upper.volume())
            self.assertEqual(len(lower.decompose()), 1)
            self.check_file(
                download(plan(settings(type="box", box=labeled))), [125.5, 83.5, 50.8]
            )
            for z in (47, 46.65):
                self.assertAlmostEqual(
                    (lower ^ upper.translate((0, 0, z))).volume(), 0, places=5
                )
            self.assertGreater((lower ^ upper.translate((0, 0, 46.60))).volume(), 0)

    def test_label_styles(self):
        def part(mode, text):
            opts = dict(width=2, depth=1, bodyMM=42, wall=1.2, floor=1.2,
                        stackable=True, label=text, labelMode=mode)
            result = plan(settings(type="box", box=opts))
            self.check_file(download(result), [83.5, 41.5, 45.8])
            solid = m.Manifold(m.Mesh(*mesh(result["pieces"][0]["spec"])))
            self.assertEqual(len(solid.decompose()), 1)
            return solid

        blank = part("blank", "Ignored")
        self.assertAlmostEqual(blank.volume(), part("blank", "").volume())
        engraved = part("engrave", "Bolts")
        raised = part("raised", "Bolts")
        added = raised - part("raised", "")
        removed = blank - engraved
        self.assertGreater(added.volume(), 0)
        self.assertAlmostEqual(added.volume(), removed.volume(), places=4)
        np.testing.assert_allclose(added.bounding_box()[2::3], [40.6, 41.2], atol=1e-5)
        self.assertAlmostEqual((raised ^ blank.translate((0, 0, 41.65))).volume(), 0)

    def test_physical_height_and_label_limits(self):
        opts = dict(width=1, depth=1, wall=1.2, floor=1.2, bodyMM=25.4, label="A1")
        self.check_file(
            download(plan(settings(type="box", box=opts))), [41.5, 41.5, 25.4]
        )
        with self.assertRaisesRegex(ValueError, "Shorten"):
            download(plan(settings(type="box", box=dict(opts, label="W" * 30))))
        with self.assertRaises(ValueError):
            plan(settings(type="box", box=dict(opts, bodyMM=0)))

    def test_one_piece_box_limits(self):
        data = settings(
            type="box",
            box=dict(width=3, depth=2, height=6, wall=1.2, floor=1.2),
            bedX=85,
            bedY=130,
        )
        self.assertTrue(plan(data)["rotated"])
        with self.assertRaisesRegex(ValueError, "one piece"):
            plan(dict(data, rotate=False))
        with self.assertRaisesRegex(ValueError, "one piece"):
            plan(dict(data, margin=1))

    def test_ultralight(self):
        for split in (False, True):
            data = settings(maxX=3 if split else 12)
            data["plate"].update(width=5, depth=4)
            light = plan(data)
            ultra = plan(dict(data, style="ultralight"))
            self.assertEqual(len(ultra["pieces"]), 2 if split else 1)
            for old, new in zip(light["pieces"], ultra["pieces"]):
                self.assertEqual(old["size"], new["size"])
                original = m.Manifold(m.Mesh(*mesh(old["spec"])))
                shallow = m.Manifold(m.Mesh(*mesh(new["spec"])))
                self.assertEqual(shallow.status(), m.Error.NoError)
                self.assertLess(shallow.volume(), original.volume())
                # The complete lower profile, including any joints, is unchanged.
                lower = original.trim_by_plane((0, 0, -1), -(5.2 if split else 2.2))
                self.assertAlmostEqual(shallow.volume(), lower.volume(), places=2)
                self.assertLess(abs((shallow - lower).volume()), 0.01)
            if not split:
                self.check_file(download(ultra), [210, 168, 2.2])
        self.check_file(fit_sample(settings(style="ultralight")), [91, 42, 5.2])

    def check_stl(self, data, size):
        count = int.from_bytes(data[80:84], "little")
        self.assertEqual(len(data), 84 + 50 * count)
        facets = np.frombuffer(data, dtype=[("normal", "<f4", 3),
            ("points", "<f4", (3, 3)), ("attribute", "<u2")], offset=84)
        points = facets["points"].astype(float)
        np.testing.assert_allclose(points.min((0, 1)), 0, atol=1e-5)
        np.testing.assert_allclose(points.max((0, 1)), size, atol=1e-4)
        a, b, c = points.transpose(1, 0, 2)
        normals = np.cross(b - a, c - a)
        normals /= np.linalg.norm(normals, axis=1)[:, None]
        np.testing.assert_allclose(facets["normal"], normals, atol=1e-6)

    def test_stl_exports(self):
        result = plan(settings())
        with zipfile.ZipFile(io.BytesIO(download(result, "stl"))) as archive:
            self.assertEqual(len(archive.namelist()), 4)
            for i, piece in enumerate(result["pieces"], 1):
                self.check_stl(archive.read(f"plate-{i:02d}.stl"), [*piece["size"], 8])
        self.check_stl(fit_sample(settings(), "stl"), [91, 42, 8])
        box = dict(type="box", bedX=90, bedY=130, rotate=True, margin=0,
                   box=dict(width=3, depth=2, bodyMM=42, wall=1.2, floor=1.2,
                            label="A", labelMode="raised", bodyColor="#ABCDEF"))
        self.check_stl(download(plan(box), "stl"), [83.5, 125.5, 42])
        with self.assertRaises(ValueError):
            download(result, "obj")

    def test_parts(self):
        for solid in (False, True):
            for tabs in (False, True):
                result = plan(settings(solid=solid, tabs=tabs))
                archive = zipfile.ZipFile(io.BytesIO(download(result)))
                self.assertEqual(len(archive.namelist()), 4)
                for i, part in enumerate(result["pieces"], 1):
                    height = 8 if tabs else 6.65 if solid else 5
                    self.check_file(
                        archive.read(f"plate-{i:02d}.3mf"), [*part["size"], height]
                    )

    def check_file(self, data, size):
        file = zipfile.ZipFile(io.BytesIO(data))
        root = ElementTree.fromstring(file.read("3D/3dmodel.model"))
        points = np.array(
            [[float(v.get(k)) for k in "xyz"] for v in root.findall(".//{*}vertex")]
        )
        faces = np.array(
            [
                [int(t.get(k)) for k in ("v1", "v2", "v3")]
                for t in root.findall(".//{*}triangle")
            ]
        )
        np.testing.assert_allclose(points.min(0), 0, atol=1e-5)
        np.testing.assert_allclose(points.max(0), size, atol=1e-4)
        a, b, c = points[faces].transpose(1, 0, 2)
        self.assertTrue(np.all(np.linalg.norm(np.cross(b - a, c - a), axis=1) > 0))
        edges = np.vstack([faces[:, [i, (i + 1) % 3]] for i in range(3)])
        directed = set(map(tuple, edges))
        self.assertEqual(len(directed), len(edges))
        self.assertTrue(all((b, a) in directed for a, b in directed))
