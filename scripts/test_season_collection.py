"""Seasonal acquisition recovery tests with bounded, offline official-shape fixtures."""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from contextlib import ExitStack
from copy import deepcopy
from datetime import datetime, timedelta, timezone
from pathlib import Path
from unittest.mock import call, patch

import season_issue_calendar as issue_calendar
import update_season_forecast as season
import verify_contract as contract


JST = timezone(timedelta(hours=9))
SEED_TIME = datetime(2026, 10, 26, 15, 0, tzinfo=JST)
ISSUE_TIME = datetime(2026, 10, 29, 15, 0, tzinfo=JST)


def clock(now: datetime):
    class FrozenDatetime(datetime):
        @classmethod
        def now(cls, tz=None):
            return now.astimezone(tz) if tz is not None else now.replace(tzinfo=None)

    return patch.object(season, "datetime", FrozenDatetime)


def encoded(payload: dict) -> bytes:
    return (json.dumps(payload, sort_keys=True, separators=(",", ":")) + "\n").encode()


def fixture_reference() -> tuple[dict, dict]:
    codes = ["hoppo", *(f"{index:06}" for index in range(375))]
    features = []
    for code in [*codes, *codes[:9]]:
        features.append({
            "type": "Feature",
            "properties": {"code": code, "name": f"region-{code}"},
            "geometry": {"type": "MultiPolygon", "coordinates": [[[
                [130, 30], [131, 30], [131, 31], [130, 30],
            ]]]},
        })
    regions = {"type": "FeatureCollection", "features": features}
    area = {"class15s": {code: {} for code in codes if code != "hoppo"}}
    reference = {
        "schema_version": 1,
        "regions": regions,
        "recipes": {code: list(codes) for code in season.FORECAST_ORDER},
        "boundaries": {"source_url": season.REGIONS_URL, "source_sha256": season.sha256_bytes(encoded(regions)), "etag": None},
        "area_hierarchy": {"source_url": season.AREA_URL, "source_sha256": season.sha256_bytes(encoded(area)), "etag": None},
    }
    return season.validate_reference(reference), area


def fixture_calendar() -> dict:
    issues = [{
        "product": "P1M",
        "report_datetime": f"2026-10-{day:02}T14:30:00+09:00",
    } for day in (1, 8, 15, 22, 29)]
    issues.append({"product": "P3M", "report_datetime": "2026-10-20T14:00:00+09:00"})
    return issue_calendar.validate_issue_calendar({
        "schema_version": 1,
        "source_url": issue_calendar.CALENDAR_URL,
        "source_sha256": "a" * 64,
        "coverage_start": "2026-10-01",
        "coverage_end": "2026-10-31",
        "issues": sorted(issues, key=lambda issue: (issue["report_datetime"], issue["product"])),
    }, SEED_TIME)


def fixture_product(product: str, report: str) -> dict:
    reported = datetime.fromisoformat(report)
    if product == "P1M":
        target = (reported + timedelta(days=2)).replace(hour=0, minute=0, second=0)
        times = [target + timedelta(days=offset) for offset in (0, 7, 14)]
    elif product == "P3M":
        target = season.add_months(reported.replace(day=1, hour=0, minute=0, second=0), 1)
        times = [season.add_months(target, offset) for offset in range(3)]
    else:
        target = reported.replace(month=3 if product == "WARM" else 10, day=1, hour=0, minute=0, second=0)
        times = []
    result = {
        "reportDatetime": report,
        "targetDatetime": target.isoformat(),
        "targetDuration": {"COLD": "P5M", "WARM": "P6M"}.get(product, product),
        "durationType": "all",
        "timeDefines": [value.isoformat() for value in times],
    }
    for element in season.ELEMENTS:
        indices = season.SUPPORTED_TERMS[product][element]
        # One official forecast region covers all class15 cells in this small
        # fixture. Other recipes exist but are not simultaneously populated.
        result[element] = (
            {"010100": [[30, 40, 30] for _ in indices]}
            if indices and element != "snowfall" else {}
        )
    return result


class SeasonCollectionTests(unittest.TestCase):
    def setUp(self):
        self.parent = Path(__file__).resolve().parents[1] / "tmp"
        self.parent.mkdir(exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(prefix="season-collection-test-", dir=self.parent)
        self.site_root = Path(self.temporary.name)
        self.root = self.site_root / "data" / "season"
        self.root.mkdir(parents=True)
        self.args = argparse.Namespace(
            output=str(self.root), timeout=1, probe=False,
            allow_report_regression=False, keep_datasets=2, import_git_history=False,
        )
        self.reference, self.area = fixture_reference()
        self.calendar = fixture_calendar()
        self.payloads = {
            "P1M": fixture_product("P1M", "2026-10-22T14:30:00+09:00"),
            "P3M": fixture_product("P3M", "2026-10-20T14:00:00+09:00"),
            "COLD": fixture_product("COLD", "2026-09-18T14:00:00+09:00"),
        }

    def tearDown(self):
        self.temporary.cleanup()
        try:
            self.parent.rmdir()
        except OSError:
            pass

    def seed(self, now=SEED_TIME):
        with clock(now):
            season.atomic_json(self.root / season.REFERENCE_FILE, self.reference)
            season.atomic_json(self.root / season.CALENDAR_FILE, self.calendar)
            status = season.collection_status(self.root, now.isoformat(), self.calendar, {}, now)
            season.atomic_json(self.root / season.COLLECTION_FILE, status)
            products = {name: season.validate_product(name, payload, self.reference["recipes"]) for name, payload in self.payloads.items()}
            sources = {name: {"source_sha256": season.sha256_bytes(encoded(payload)), "etag": None, "last_modified": None} for name, payload in self.payloads.items()}
            season.promote_snapshot(
                self.args, products, sources, self.reference, now.isoformat(),
                (now.isoformat(), self.calendar, {}, now),
            )

    def latest(self) -> dict:
        manifest = json.loads((self.root / "manifest.json").read_text())
        return season.verified_json(self.root, manifest["files"]["latest"])

    def editions(self) -> list[dict]:
        return json.loads((self.root / "history/index.json").read_text())["editions"]

    def collected(self, product: str, report: str) -> bool:
        return any(entry["product"] == product and entry["report_datetime"] == report for entry in self.editions())

    def fetcher(self, *, failures=None, on_fetch=None):
        failures = failures or {}

        def fetch(url, timeout):
            if on_fetch is not None:
                on_fetch(url)
            if url in failures:
                raise failures[url]
            if url == season.REGIONS_URL:
                payload = self.reference["regions"]
            elif url == season.AREA_URL:
                payload = self.area
            else:
                source = next(name for name, value in season.PRODUCT_URLS.items() if value == url)
                payload = (self.payloads.get("WARM") or self.payloads.get("COLD")) if source == "P6M" else self.payloads[source]
            raw = encoded(payload)
            return deepcopy(payload), {"etag": None, "last_modified": None, "content_length": str(len(raw))}, raw

        return fetch

    def update(self, *, now=ISSUE_TIME, failures=None, on_fetch=None, calendar_error=None):
        fresh_calendar = {**deepcopy(self.calendar), "acquisition_status": "fresh", "acquisition_error": calendar_error}
        with ExitStack() as stack:
            stack.enter_context(clock(now))
            self.calendar_fetch = stack.enter_context(patch.object(issue_calendar, "load_issue_calendar", return_value=fresh_calendar))
            stack.enter_context(patch.object(season, "build_recipes", return_value=deepcopy(self.reference["recipes"])))
            fetch = stack.enter_context(patch.object(season, "fetch_json", side_effect=self.fetcher(failures=failures, on_fetch=on_fetch)))
            result = season.update(self.args)
        return result, fetch

    def new_weekly(self):
        self.payloads["P1M"] = fixture_product("P1M", "2026-10-29T14:30:00+09:00")

    def replace_collection_status_with_valid_manifest_hash(self, status):
        path = self.root / season.COLLECTION_FILE
        season.atomic_json(path, status)
        manifest_path = self.root / "manifest.json"
        manifest = json.loads(manifest_path.read_text())
        manifest["files"]["collection"] = season.file_entry(self.root, path)
        season.atomic_json(manifest_path, manifest)

    def mark_failed(self, source):
        status = json.loads((self.root / season.COLLECTION_FILE).read_text())
        status["fetch_errors"][source] = "product_fetch_or_validation_failed"
        self.replace_collection_status_with_valid_manifest_hash(status)

    def requested_products(self, fetch):
        return [source for item in fetch.call_args_list
                for source, url in season.PRODUCT_URLS.items() if item.args[0] == url]

    def test_normal_collection_passes_the_public_season_contract(self):
        self.seed()
        self.new_weekly()
        result, fetch = self.update()
        verified = contract.verify_season(self.site_root)
        self.assertTrue(result["collection_ok"])
        self.assertTrue(verified["checksums_ok"])
        self.assertTrue(verified["collection"]["complete"])
        self.assertEqual(verified["collection"]["missing_issue_count"], 0)
        self.assertEqual(self.requested_products(fetch), ["P1M"])
        self.calendar_fetch.assert_not_called()

    def test_month_end_checked_on_every_element_in_cache_and_archive_even_with_valid_hashes(self):
        self.seed()
        self.new_weekly()
        self.update()
        manifest_path = self.root / "manifest.json"
        manifest = json.loads(manifest_path.read_text())
        index = season.verified_json(self.root, manifest["files"]["archive"])
        entry = next(item for item in index["editions"] if item["id"].startswith("P1M-20261029T1430-"))
        archive = season.verified_json(self.root, entry)
        product = archive["product"]
        for element in season.ELEMENTS:
            self.assertEqual(product["elements"][element]["terms"][0]["end"], "2026-11-30T23:59:59+09:00")
        product["elements"]["sunshine"]["terms"][0]["end"] = "2026-11-29T23:59:59+09:00"
        codes = {feature["properties"]["code"] for feature in self.reference["regions"]["features"]}
        with self.assertRaisesRegex(ValueError, "period mismatch"):
            season.validate_cached_product("P1M", product, codes)
        issue_path = self.root / entry["path"]
        season.atomic_json(issue_path, archive)
        entry.update(season.file_entry(self.root, issue_path))
        index_path = self.root / manifest["files"]["archive"]["path"]
        season.atomic_json(index_path, index)
        manifest["files"]["archive"] = season.file_entry(self.root, index_path)
        season.atomic_json(manifest_path, manifest)
        with self.assertRaisesRegex(AssertionError, "period mismatch"):
            contract.verify_season(self.site_root)

    def test_boolean_probability_rejected_by_cache_and_public_contract(self):
        self.seed()
        latest = self.latest()
        product = latest["products"]["P1M"]
        regions = product["elements"]["temperature"]["terms"][0]["regions"]
        regions["hoppo"]["probabilities"] = [True, 39, 60]
        with self.assertRaisesRegex(ValueError, "probability mismatch"):
            season.validate_cached_product("P1M", product, set(regions))
        manifest = json.loads((self.root / "manifest.json").read_text())
        with self.assertRaisesRegex(AssertionError, "probability mismatch"):
            contract.verify_season_v2(manifest, latest, set(regions))

    def test_partial_collection_passes_data_contract_with_incomplete_status(self):
        self.seed()
        self.mark_failed("P3M")
        self.new_weekly()
        result, _ = self.update(failures={season.PRODUCT_URLS["P3M"]: TimeoutError("monthly unavailable")})
        verified = contract.verify_season(self.site_root)
        self.assertFalse(result["collection_ok"])
        self.assertTrue(verified["checksums_ok"])
        self.assertFalse(verified["collection"]["complete"])
        self.assertEqual(verified["collection"]["fetch_error_count"], 1)
        self.assertTrue(self.collected("P1M", "2026-10-29T14:30:00+09:00"))

    def test_omitting_expected_issue_cannot_hide_a_gap_even_with_matching_hash(self):
        self.seed()
        result, _ = self.update()
        self.assertFalse(contract.verify_season(self.site_root)["collection"]["complete"])
        status = deepcopy(result["collection_status"])
        self.assertEqual(status["missing_issue_count"], 1)
        status["expected_issues"] = []
        status["missing_issue_count"] = 0
        self.replace_collection_status_with_valid_manifest_hash(status)
        with self.assertRaisesRegex(AssertionError, "expected-issue calendar coverage mismatch"):
            contract.verify_season(self.site_root)

    def test_forged_missing_count_fails_contract_even_with_matching_hash(self):
        self.seed()
        result, _ = self.update()
        self.assertFalse(contract.verify_season(self.site_root)["collection"]["complete"])
        status = deepcopy(result["collection_status"])
        self.assertEqual(status["missing_issue_count"], 1)
        status["missing_issue_count"] = 0
        self.replace_collection_status_with_valid_manifest_hash(status)
        with self.assertRaisesRegex(AssertionError, "missing issue count mismatch"):
            contract.verify_season(self.site_root)

    def test_good_weekly_issue_is_checkpointed_before_monthly_fetch_fails(self):
        self.seed()
        self.mark_failed("P3M")
        self.new_weekly()
        witnessed = []

        def before_fetch(url):
            if url == season.PRODUCT_URLS["P3M"]:
                self.assertEqual(self.latest()["products"]["P1M"]["report_datetime"], "2026-10-29T14:30:00+09:00")
                self.assertTrue(self.collected("P1M", "2026-10-29T14:30:00+09:00"))
                manifest = json.loads((self.root / "manifest.json").read_text())
                season.verified_json(self.root, manifest["files"]["archive"])
                pending = season.verified_json(self.root, manifest["files"]["collection"])
                self.assertIn("P3M", pending["fetch_errors"])
                witnessed.append(True)

        result, _ = self.update(
            failures={season.PRODUCT_URLS["P3M"]: TimeoutError("monthly unavailable")},
            on_fetch=before_fetch,
        )
        self.assertEqual(witnessed, [True])
        self.assertFalse(result["collection_ok"])
        self.assertIn("P3M", result["collection_status"]["fetch_errors"])
        self.assertEqual(self.latest()["products"]["P3M"]["report_datetime"], "2026-10-20T14:00:00+09:00")

    def test_invalid_monthly_probabilities_are_not_archived_or_blocking_weekly(self):
        self.seed()
        self.mark_failed("P3M")
        self.new_weekly()
        self.payloads["P3M"]["temperature"]["010100"][0] = [30, 30, 30]
        bad_digest = season.sha256_bytes(encoded(self.payloads["P3M"]))
        result, _ = self.update()
        self.assertFalse(result["collection_ok"])
        self.assertTrue(self.collected("P1M", "2026-10-29T14:30:00+09:00"))
        self.assertFalse(any(entry["id"].endswith(bad_digest[:12]) for entry in self.editions()))
        for term in self.latest()["products"]["P3M"]["elements"]["temperature"]["terms"]:
            self.assertTrue(all(sum(region["probabilities"]) == 100 for region in term["regions"].values()))

    def test_expected_issue_missing_state_recovers_after_the_next_collection(self):
        self.seed()
        first, _ = self.update()
        self.assertFalse(first["collection_ok"])
        self.assertEqual(first["collection_status"]["missing_issue_count"], 1)
        self.assertEqual(first["collection_status"]["expected_issues"][0]["status"], "missing")
        self.new_weekly()
        second, _ = self.update(now=ISSUE_TIME + timedelta(minutes=15))
        self.assertTrue(second["collection_ok"])
        self.assertEqual(second["collection_status"]["missing_issue_count"], 0)
        issue = second["collection_status"]["expected_issues"][0]
        self.assertEqual(issue["status"], "captured")
        self.assertTrue(issue["edition_ids"])

    def test_probe_on_an_off_day_never_fetches_products_or_references(self):
        self.seed()
        result, fetch = self.update(now=datetime(2026, 10, 27, 16, 5, tzinfo=JST))
        self.assertTrue(result["collection_ok"])
        self.assertTrue(result["probe_skipped"])
        self.assertFalse(result["changed"])
        fetch.assert_not_called()
        self.calendar_fetch.assert_not_called()

    def test_successful_issue_is_not_fetched_again_in_later_slots_or_daily_job(self):
        self.seed()
        self.new_weekly()
        first, fetch = self.update()
        self.assertEqual(self.requested_products(fetch), ["P1M"])
        for hour, refresh_calendar in ((16, False), (18, True)):
            self.args.refresh_calendar = refresh_calendar
            later, fetch = self.update(now=ISSUE_TIME.replace(hour=hour, minute=5))
            self.assertTrue(later["collection_ok"])
            self.assertFalse(later["changed"])
            fetch.assert_not_called()
            self.assertEqual(self.calendar_fetch.call_count, int(refresh_calendar))

    def test_retry_only_the_failed_product_then_stop(self):
        self.seed()
        self.mark_failed("P3M")
        self.new_weekly()
        first, fetch = self.update(failures={season.PRODUCT_URLS["P3M"]: TimeoutError("offline")})
        self.assertFalse(first["collection_ok"])
        self.assertEqual(self.requested_products(fetch), ["P1M", "P3M"])
        second, fetch = self.update(now=ISSUE_TIME + timedelta(hours=1))
        self.assertTrue(second["collection_ok"])
        self.assertEqual(self.requested_products(fetch), ["P3M"])
        third, fetch = self.update(now=ISSUE_TIME + timedelta(hours=3))
        self.assertTrue(third["collection_ok"])
        fetch.assert_not_called()

    def test_old_response_is_pending_and_only_that_product_is_retried(self):
        self.seed()
        first, fetch = self.update()
        self.assertEqual(self.requested_products(fetch), ["P1M"])
        self.assertEqual(first["collection_status"]["fetch_errors"]["P1M"], "product_not_updated")
        self.assertFalse(first["collection_ok"])
        self.new_weekly()
        second, fetch = self.update(now=ISSUE_TIME + timedelta(hours=1))
        self.assertTrue(second["collection_ok"])
        self.assertEqual(self.requested_products(fetch), ["P1M"])
        self.assertTrue(contract.verify_season(self.site_root)["collection"]["complete"])

    def test_reference_failure_retries_reference_without_refetching_saved_products(self):
        self.seed()
        self.new_weekly()
        first, _ = self.update(failures={season.REGIONS_URL: TimeoutError("offline")})
        self.assertFalse(first["collection_ok"])
        second, fetch = self.update(now=ISSUE_TIME + timedelta(hours=1))
        self.assertTrue(second["collection_ok"])
        self.assertEqual(self.requested_products(fetch), [])
        self.assertEqual(fetch.call_count, 2)

    def test_conditional_october_review_checks_p6m_once_even_without_revision(self):
        self.payloads["P1M"] = fixture_product("P1M", "2026-10-15T14:30:00+09:00")
        self.payloads["P3M"] = fixture_product("P3M", "2026-09-18T14:00:00+09:00")
        self.seed(now=datetime(2026, 10, 19, 15, tzinfo=JST))
        self.payloads["P3M"] = fixture_product("P3M", "2026-10-20T14:00:00+09:00")
        now = datetime(2026, 10, 20, 14, 45, tzinfo=JST)
        first, fetch = self.update(now=now)
        self.assertTrue(first["collection_ok"])
        self.assertEqual(self.requested_products(fetch), ["P3M", "P6M"])
        self.assertEqual(first["collection_status"]["review_checks"], {"COLD": "2026-10-20T14:00:00+09:00"})
        self.assertTrue(contract.verify_season(self.site_root)["collection"]["complete"])
        second, fetch = self.update(now=now + timedelta(hours=1))
        self.assertTrue(second["collection_ok"])
        fetch.assert_not_called()

    def test_an_older_unrecoverable_gap_stays_visible_without_repeated_fetching(self):
        status = {"coverage_start": "2026-10-01T00:00:00+09:00", "expected_issues": [
            {"product": "P1M", "report_datetime": "2026-10-15T14:30:00+09:00", "status": "missing"},
            {"product": "P1M", "report_datetime": "2026-10-22T14:30:00+09:00", "status": "captured"},
        ]}
        previous = {"files": {key: {} for key in ("collection", "calendar", "reference")},
                    "products": {"P1M": {"report_datetime": "2026-10-22T14:30:00+09:00"}}}
        self.assertEqual(season.collection_plan(status, previous, {}, None, SEED_TIME), {})

    def test_normal_monthly_release_does_not_request_p1m_or_p6m(self):
        from test_season_issue_calendar import official_fixture
        self.calendar = issue_calendar.parse_issue_calendar(official_fixture().encode())
        self.payloads["P1M"] = fixture_product("P1M", "2026-11-19T14:30:00+09:00")
        self.seed(now=datetime(2026, 11, 23, 15, tzinfo=JST))
        self.payloads["P3M"] = fixture_product("P3M", "2026-11-24T14:00:00+09:00")
        result, fetch = self.update(now=datetime(2026, 11, 24, 14, 45, tzinfo=JST))
        self.assertTrue(result["collection_ok"])
        self.assertEqual(self.requested_products(fetch), ["P3M"])

    def test_warm_release_preserves_cold_archive_and_is_not_fetched_the_next_day(self):
        from test_season_issue_calendar import official_fixture
        self.calendar = issue_calendar.parse_issue_calendar(official_fixture().encode())
        self.payloads["P1M"] = fixture_product("P1M", "2027-02-18T14:30:00+09:00")
        self.payloads["P3M"] = fixture_product("P3M", "2027-01-19T14:00:00+09:00")
        self.seed(now=datetime(2027, 2, 21, 15, tzinfo=JST))
        self.payloads["P3M"] = fixture_product("P3M", "2027-02-22T14:00:00+09:00")
        self.payloads["WARM"] = fixture_product("WARM", "2027-02-22T14:00:00+09:00")
        result, fetch = self.update(now=datetime(2027, 2, 22, 14, 45, tzinfo=JST))
        self.assertTrue(result["collection_ok"])
        self.assertEqual(self.requested_products(fetch), ["P3M", "P6M"])
        self.assertIn("WARM", self.latest()["products"])
        self.assertNotIn("COLD", self.latest()["products"])
        self.assertTrue(self.collected("COLD", "2026-09-18T14:00:00+09:00"))
        self.assertTrue(contract.verify_season(self.site_root)["collection"]["complete"])
        result, fetch = self.update(now=datetime(2027, 2, 23, 15, 5, tzinfo=JST))
        self.assertTrue(result["collection_ok"])
        fetch.assert_not_called()

    def test_calendar_failure_is_retried_and_cleared_without_fetching_products(self):
        self.seed()
        self.args.refresh_calendar = True
        now = datetime(2026, 10, 27, 15, 5, tzinfo=JST)
        first, fetch = self.update(now=now, calendar_error="fetch_failed")
        self.assertFalse(first["collection_ok"])
        fetch.assert_not_called()
        self.args.refresh_calendar = False
        second, fetch = self.update(now=now + timedelta(hours=1))
        self.assertTrue(second["collection_ok"])
        self.assertEqual(self.calendar_fetch.call_count, 1)
        self.assertEqual(second["collection_status"]["fetch_errors"], {})
        fetch.assert_not_called()
        third, fetch = self.update(now=now + timedelta(hours=3))
        self.assertTrue(third["collection_ok"])
        self.calendar_fetch.assert_not_called()
        fetch.assert_not_called()

    def test_forged_conditional_review_date_is_rejected(self):
        self.seed()
        status = json.loads((self.root / season.COLLECTION_FILE).read_text())
        status["review_checks"] = {"COLD": status["checked_through"]}
        self.replace_collection_status_with_valid_manifest_hash(status)
        with self.assertRaisesRegex(AssertionError, "review check date invalid"):
            contract.verify_season(self.site_root)

    def test_verified_reference_fallback_still_checkpoints_good_new_products(self):
        self.seed()
        self.new_weekly()
        result, _ = self.update(failures={season.REGIONS_URL: OSError("reference unavailable")})
        self.assertTrue(self.collected("P1M", "2026-10-29T14:30:00+09:00"))
        self.assertFalse(result["collection_ok"])
        self.assertEqual(result["collection_status"]["fetch_errors"]["reference"], "official_reference_unavailable")
        self.assertEqual(self.latest()["products"]["P1M"]["report_datetime"], "2026-10-29T14:30:00+09:00")

    def test_tampered_reference_cache_fails_before_any_product_is_accepted(self):
        self.seed()
        self.new_weekly()
        path = self.root / season.REFERENCE_FILE
        path.write_bytes(path.read_bytes() + b" ")
        with self.assertRaisesRegex(ValueError, "checksum mismatch"):
            self.update(failures={season.REGIONS_URL: OSError("reference unavailable")})
        self.assertFalse(self.collected("P1M", "2026-10-29T14:30:00+09:00"))

    def test_atomic_replace_failure_preserves_old_file_and_removes_temporary_file(self):
        path = self.root / "atomic.json"
        old = season.atomic_json(path, {"value": "old"})
        before = set(self.root.iterdir())
        with patch.object(season.os, "replace", side_effect=OSError("replace failed")):
            with self.assertRaisesRegex(OSError, "replace failed"):
                season.atomic_json(path, {"value": "new"})
        self.assertEqual(path.read_bytes(), old)
        self.assertEqual(set(self.root.iterdir()), before)

    def test_json_fetch_retries_only_three_times_and_recovers(self):
        expected = ({"ok": True}, {}, b"{}")
        failure = TimeoutError("offline fixture")
        with patch.object(season, "fetch_json_once", side_effect=[failure, failure, expected]) as once:
            with patch.object(season.time, "sleep") as sleep:
                self.assertEqual(season.fetch_json("https://example.invalid/fixture", 1), expected)
        self.assertEqual(once.call_count, 3)
        self.assertEqual(sleep.call_args_list, [call(1), call(2)])
        with patch.object(season, "fetch_json_once", side_effect=failure) as once:
            with patch.object(season.time, "sleep") as sleep:
                with self.assertRaisesRegex(RuntimeError, "three attempts"):
                    season.fetch_json("https://example.invalid/fixture", 1)
        self.assertEqual(once.call_count, 3)
        self.assertEqual(sleep.call_args_list, [call(1), call(2)])

    def test_plain_contract_cli_imports_do_not_create_forbidden_bytecode(self):
        scripts = self.root / "scripts"
        scripts.mkdir()
        source = Path(__file__).resolve().parent
        for name in ("verify_contract.py", "update_season_forecast.py", "season_issue_calendar.py"):
            shutil.copyfile(source / name, scripts / name)
        env = dict(os.environ)
        env.pop("PYTHONDONTWRITEBYTECODE", None)
        env.pop("PYTHONPYCACHEPREFIX", None)
        # Use the plain Python path that failed in Actions, with no -B or env
        # override. Enter collection verification so its local imports run.
        code = """
import runpy, sys
from pathlib import Path
sys.dont_write_bytecode = False
scope = runpy.run_path('verify_contract.py', run_name='plain_cli_test')
try:
    scope['verify_season_collection'](Path('.'), {'files': {}}, {})
except AssertionError as error:
    assert 'inventory missing' in str(error)
else:
    raise AssertionError('invalid inventory unexpectedly passed')
"""
        subprocess.run([sys.executable, "-c", code], cwd=scripts, env=env,
                       check=True, capture_output=True, text=True)
        self.assertFalse(list(self.root.rglob("__pycache__")))


if __name__ == "__main__":
    unittest.main()
