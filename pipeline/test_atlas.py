"""Regression checks. Run with python pipeline/test_atlas.py after building."""

import unittest
from pathlib import Path
from zipfile import ZipFile

import numpy as np
from PIL import Image

from geometry import split_edges
from prepare import smooth_way, UNKNOWN


class TerrainTests(unittest.TestCase):
    def test_isolated_spike(self):
        grades = np.full(21, -75)
        grades[10] = 900
        np.testing.assert_array_equal(smooth_way(grades), -75)

    def test_gap_separates_opposing_slopes(self):
        grades = np.array([120] * 8 + [UNKNOWN] + [-170] * 8)
        np.testing.assert_array_equal(smooth_way(grades), grades)

    def test_diagonal_cell_corner(self):
        _, left, right = split_edges(np.array([[50, 50]]), np.array([[250, 250]]))
        lengths = right - left
        np.testing.assert_allclose(lengths[lengths > 0], [0.25, 0.5, 0.25])


class DeliveryTests(unittest.TestCase):
    def test_packages(self):
        with ZipFile("Wurzburg-XYZ.zip") as tiles, ZipFile(
            "Wurzburg-Leaflet.zip"
        ) as viewer:
            self.assertIsNone(tiles.testzip())
            self.assertIsNone(viewer.testzip())
            names = [name for name in tiles.namelist() if name.endswith(".png")]
            self.assertEqual(
                {int(name.split("/")[0]) for name in names}, set(range(12, 18))
            )
            for name in names:
                self.assertEqual(
                    tiles.getinfo(name).CRC, viewer.getinfo("web/tiles/" + name).CRC
                )
            for path in Path("web").rglob("*"):
                if path.is_file():
                    self.assertIn(path.as_posix(), viewer.NameToInfo)

    def test_alpha(self):
        for zoom in range(12, 18):
            path = next(Path(f"web/tiles/{zoom}").glob("*/*.png"))
            with Image.open(path) as tile:
                self.assertEqual(tile.size, (256, 256))
                low, high = tile.convert("RGBA").getchannel("A").getextrema()
                self.assertEqual(low, 0)
                self.assertGreater(high, 0)


if __name__ == "__main__":
    unittest.main()
