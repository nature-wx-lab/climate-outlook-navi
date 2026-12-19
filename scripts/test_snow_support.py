"""Regression tests for the stations underlying the 501 monthly and annual maps."""

import json
import unittest

import build_snow_support as snow


def record(month, years=24, value="0.0"):
    return {"elem_code": "501", "stat": "max", "stid": "sample", "month": str(month),
            "n_years": str(years), "valid08": str(int(years >= 24)), "value": value}


class SnowSupportTests(unittest.TestCase):
    def setUp(self):
        self.data = json.loads((snow.DATA / "snow-support.json").read_bytes())

    def test_valid_zero_is_included_and_reference_only_value_is_not(self):
        periods = snow.load_values([record(1), record(2, 23, "110.0"), record(3, 0, "")])
        self.assertEqual(periods[0], {"sample": 0.0})
        self.assertEqual(periods[1:3], [{}, {}])

    def test_reject_inconsistent_quality_duplicates_and_bad_measurements(self):
        for rows in ([{**record(1, 23), "valid08": "1"}], [record(1), record(1)],
                     [record(2, value="")], [record(2, value="nan")], [record(2, value="-1")]):
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                snow.load_values(rows)

    def test_annual_maximum_requires_all_twelve_eligible_months(self):
        monthly = [record(m, value=str(m)) for m in range(1, 13)]
        annual = record(13, value="12")
        self.assertEqual(snow.load_values([*monthly, annual])[12]["sample"], 12.0)
        for rows in ([*monthly[1:], annual], [*monthly, record(13, value="11")]):
            with self.assertRaisesRegex(ValueError, "annual maximum"):
                snow.load_values(rows)

    def test_sukayu_nearest_station_changes_between_february_and_annual(self):
        for window in snow.WINDOWS:
            feb = snow.neighbors(self.data, window, 2, "60407677")
            self.assertEqual(feb[0][1], "a1079")
            self.assertAlmostEqual(feb[0][0], 0.4916, places=4)
            for month in (5, 13):
                actual = snow.neighbors(self.data, window, month, "60407677")
                self.assertEqual([s for _, s in actual], ["s47575", "s47581", "s47576", "s47574"])
                self.assertAlmostEqual(actual[0][0], 20.6313, places=4)

    def test_remote_island_falls_back_to_five_stations_outside_radius(self):
        stations = snow.neighbors(self.data, "1991_2020", 13, "30365015")
        self.assertEqual(len(stations), 5)
        self.assertTrue(all(distance > 100 for distance, _ in stations))

    def test_public_support_is_tied_to_both_climate_windows(self):
        catalog = json.loads((snow.DATA / "climate/catalog.json").read_bytes())
        outcome = snow.verify_support(self.data, catalog)
        self.assertEqual(outcome["annual_counts"], {"1991_2020": 105, "1996_2025": 104})
        catalog["source"]["input_sha256"]["mesh1km_501_1996_2025.csv.gz"] = "0" * 64
        with self.assertRaisesRegex(ValueError, "source differ"):
            snow.verify_support(self.data, catalog)

    def test_invalid_station_index_and_changed_coordinates_are_rejected(self):
        feb = self.data["windows"]["1991_2020"][1]
        first = feb[0]
        for invalid in (-1, len(self.data["stations"]), False, feb[1]):
            feb[0] = invalid
            with self.assertRaisesRegex(ValueError, "indices"):
                snow.verify_support(self.data)
        feb[0] = first
        self.data["stations"][first]["lat"] += 0.01
        with self.assertRaisesRegex(ValueError, "audited"):
            snow.verify_support(self.data)

    def test_equal_station_count_does_not_mask_wrong_annual_coverage(self):
        periods = self.data["windows"]["1991_2020"]
        winter_only = next(i for i in periods[1] if i not in periods[12])
        periods[12] = sorted([winter_only, *periods[12][1:]])
        with self.assertRaisesRegex(ValueError, "all 12 valid months"):
            snow.verify_support(self.data)
