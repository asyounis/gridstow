import io
import unittest
from xml.etree import ElementTree as ET
from zipfile import ZipFile

import manifold3d as m
import numpy as np

from src.printing import color_parts, download, mesh, plan, preview


def example(**options):
    box = dict(
        width=3,
        depth=2,
        bodyMM=42,
        wall=1.2,
        floor=1.2,
        label="M3 Bolts",
        labelMode="raised",
        bandMM=3,
        bodyColor="#ffffff",
        textColor="#212121",
        bandColor="#814723",
    )
    box.update(options)
    return dict(type="box", box=box, bedX=256, bedY=256, rotate=True, margin=0)


class ColorTests(unittest.TestCase):
    def test_partition(self):
        for mode, text_top in [("raised", 41.2), ("engrave", 40.6)]:
            for stack, band in [(False, 3), (True, 3), (False, 1.1), (True, 5.5)]:
                result = plan(example(labelMode=mode, stackable=stack, bandMM=band))
                spec = result["pieces"][0]["spec"]
                combined = m.Manifold(m.Mesh(*mesh(spec)))
                solids = []
                for name, color, vertices, faces in color_parts(spec, result["colors"]):
                    part = m.Manifold(m.Mesh(vertices, faces))
                    self.assertEqual(part.status(), m.Error.NoError)
                    for prev in solids:
                        self.assertAlmostEqual((part ^ prev).volume(), 0, places=4)
                    solids.append(part)
                body, top, text = solids
                self.assertAlmostEqual(text.bounding_box()[5], text_top, places=4)
                self.assertAlmostEqual(text.bounding_box()[2], text_top - 0.6, places=4)
                self.assertAlmostEqual(
                    top.bounding_box()[5] - top.bounding_box()[2], band, places=4
                )
                self.assertAlmostEqual(
                    body.bounding_box()[5], top.bounding_box()[2], places=4
                )
                self.assertAlmostEqual(
                    sum(s.volume() for s in solids), combined.volume(), delta=0.03
                )

    def test_rotated_components_and_shared_filament(self):
        data = example(textColor="#FFFFFF")
        result = plan(dict(data, bedX=90, bedY=130, printer="X2D"))
        self.assertTrue(result["rotated"])
        self.assertNotIn("printer", result)
        self.assertNotIn("nativeAvailable", result)
        with ZipFile(io.BytesIO(download(result))) as archive:
            self.assertCountEqual(
                archive.namelist(),
                ["[Content_Types].xml", "_rels/.rels", "3D/3dmodel.model"],
            )
            root = ET.fromstring(archive.read("3D/3dmodel.model"))
        materials = root.find(".//{*}basematerials")
        self.assertEqual(
            [base.get("displaycolor") for base in materials],
            ["#FFFFFFFF", "#814723FF"],
        )
        objects = root.findall(".//{*}object[@pid]")
        self.assertEqual([item.get("pindex") for item in objects], ["0", "1", "0"])
        self.assertEqual(len(root.findall(".//{*}component")), 3)
        self.assertEqual({obj.get("pid") for obj in objects}, {materials.get("id")})
        for obj, bottom in zip(objects, [0, 39, 40.6]):
            points = np.array(
                [[float(v.get(k)) for k in "xyz"] for v in obj.findall(".//{*}vertex")]
            )
            self.assertAlmostEqual(points[:, 2].min(), bottom, places=4)
            self.assertLessEqual(points[:, 0].max(), 83.5)
            self.assertLessEqual(points[:, 1].max(), 125.5)

    def test_preview(self):
        ranges = preview(plan(example()))["meshes"]["box"][2]
        self.assertEqual([c for _, c in ranges], ["#FFFFFF", "#814723", "#212121"])
        for opts in [
            dict(bandMM=0, labelMode="blank"),
            dict(label=None, bandColor="#FFFFFF"),
        ]:
            self.assertEqual(len(preview(plan(example(**opts)))["meshes"]["box"][2]), 1)
        for opts in [dict(bandMM=42), dict(textColor="red")]:
            with self.assertRaises(ValueError):
                plan(example(**opts))
