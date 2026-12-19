"""Regression checks for the national image and its published point data."""

import json
import math
from pathlib import Path
import tempfile
import unittest

import numpy as np
from PIL import Image

import build_climate_data as builder


ROOT = Path(__file__).resolve().parents[1] / "data" / "climate"


def center(code):
    return (
        int(code[:2]) / 1.5 + int(code[4]) / 12 + (int(code[6]) + 0.5) / 120,
        100 + int(code[2:4]) + int(code[5]) / 8 + (int(code[7]) + 0.5) / 80,
    )


def pixel(code, render):
    # Independent Mercator formula using only the advertised image bounds.
    def mercator(lat):
        return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))

    lat, lon = center(code)
    b = render["bounds"]
    north, south = mercator(b["north"]), mercator(b["south"])
    return (
        math.floor(render["width"] * (lon - b["west"]) / (b["east"] - b["west"])),
        math.floor(render["height"] * (north - mercator(lat)) / (north - south)),
    )


class ClimateRasterTests(unittest.TestCase):
    def test_published_colors_match_values_at_their_centers(self):
        for element, month, examples in (
            ("201", 1, (("52386042", -9.76, "#64d69b"), ("52386051", -4.64, "#c4e85d"))),
            ("202", 7, (("37411202", 30.00, "#4c123f"), ("53394611", 30.03, "#2c102f"))),
        ):
            base = ROOT if element == "201" else ROOT / "elements" / element
            manifest = json.loads((base / "manifest.json").read_text(encoding="utf-8"))
            rasters = manifest["rasters"]
            render = rasters["render"]
            self.assertEqual(render["unique_render_pixels"], builder.EXPECTED_MESH_COUNT)
            self.assertEqual(render["breaks"], "upper-inclusive")
            self.assertEqual(rasters["legends"], builder.ELEMENTS[element]["legends"])
            with Image.open(base / rasters["files"]["1991_2020"][str(month)]["path"]) as image:
                self.assertEqual(image.size, (render["width"], render["height"]))
                for code, value, color in examples:
                    with self.subTest(element=element, mesh=code):
                        self.assertEqual(builder.decode_staged_fixture(base, manifest, code, month)[0], value)
                        self.assertEqual(image.getpixel(pixel(code, render)), builder.color_rgba(color))

    def test_center_ownership_and_integer_leaflet_alignment(self):
        for codes in (("52386042", "52386051"), ("30360000", "30360010", "30360020", "30360030")):
            lat, lon = np.array([center(code) for code in codes], dtype=np.float32).T
            geometry = builder.render_geometry(lat, lon)
            owners = dict(zip(zip(geometry["mask_x"], geometry["mask_y"]), geometry["indices"]))
            for index, code in enumerate(codes):
                self.assertEqual(owners[pixel(code, geometry)], index)
            bounds = geometry["bounds"]
            for lat, lon in ((bounds["north"], bounds["west"]), (bounds["south"], bounds["east"])):
                for coord in builder.mercator_world(lat, lon, 4):
                    self.assertAlmostEqual(coord, round(coord))

    def test_lower_upper_and_zero_thresholds(self):
        # Exercise the encoder, so changing only metadata cannot satisfy the test.
        with tempfile.TemporaryDirectory(dir=Path(__file__).parent) as tmp:
            for code, values, bins in (
                ("201", [-27.00, -26.99, 29.99, 30.00, 30.01], [0, 1, 19, 19, 20]),
                ("501", [0.00, 0.01, 1.00, 1.01], [0, 1, 1, 2]),
            ):
                config = builder.ELEMENTS[code]["legends"]["monthly"]["absolute"]
                n = len(values)
                geometry = {"width": n, "height": 1, "mask_x": np.arange(n), "mask_y": np.zeros(n, int),
                            "indices": np.arange(n)}
                path = Path(tmp) / f"{code}.webp"
                builder.render_one(path, np.array(values), config, geometry)
                with Image.open(path) as image:
                    for i, index in enumerate(bins):
                        self.assertEqual(image.getpixel((i, 0))[:3], builder.color_rgba(config["colors"][index])[:3])

    def test_only_fully_surrounded_single_holes_are_filled(self):
        cells = np.zeros((7, 7), dtype=int)
        cells[0, 0] = cells[1, 1] = cells[2, 4] = cells[4, 1] = cells[4, 2] = -1
        ys, xs = builder.isolated_interior_holes(cells)
        self.assertEqual(list(zip(ys, xs)), [(2, 4)])
