#!/usr/bin/env python3
"""Derive the station sets used to interpolate the existing 501 climate maps.

Run with --db-root as for build_climate_data.py. Only station coordinates,
display names and eligibility indices are needed by the browser. In particular
the monthly station measurements used for the cross-check stay off the site.
"""

from __future__ import annotations

import argparse
import csv
import hashlib
import json
import math
import os
import tempfile
from pathlib import Path


DATA = Path(__file__).resolve().parents[1] / "data"
WINDOWS = ("1991_2020", "1996_2025")
METHOD = {"min_years": 24, "k": 5, "radius_km": 100, "km_per_degree": 111, "reference_lat": 37}
# Counts and digest of the independently checked 501 release. A future source
# revision must explicitly revalidate the coordinates and all 26 selections.
COUNTS = {
    "1991_2020": [316, 316, 317, 257, 106, 106, 106, 106, 106, 106, 221, 317, 105],
    "1996_2025": [318, 318, 318, 273, 104, 104, 104, 104, 104, 104, 259, 318, 104],
}
SUPPORT_HASH = "e33978aa6c4c0093b797ba9526347853035fdc09381c93ad888a1c1ce05a007e"


def encode(value) -> bytes:
    return json.dumps(value, ensure_ascii=False, allow_nan=False, sort_keys=True, separators=(",", ":")).encode()


def verify_support(payload: dict, catalog: dict | None = None) -> dict:
    """Verify the public derivative without requiring access to the source DB."""
    if (set(payload) != {"schema_version", "element", "method", "source_sha256", "stations", "windows"}
            or type(payload["schema_version"]) is not int or payload["schema_version"] != 1
            or payload["element"] != "501" or payload["method"] != METHOD):
        raise ValueError("Invalid snow support schema or interpolation method")
    hashes = payload["source_sha256"]
    if set(hashes) != {"station_master", *WINDOWS, *("mesh_" + w for w in WINDOWS)} or any(
            not isinstance(h, str) or len(h) != 64 or set(h) - set("0123456789abcdef") for h in hashes.values()):
        raise ValueError("Invalid snow support source digests")
    stations, windows = payload["stations"], payload["windows"]
    if len(stations) != 320 or set(windows) != set(WINDOWS):
        raise ValueError("Incomplete snow support populations")
    for window in WINDOWS:
        if catalog is not None and hashes["mesh_" + window] != catalog["source"]["input_sha256"][
                f"mesh1km_501_{window}.csv.gz"]:
            raise ValueError(f"Snow support and climate source differ for {window}")
        periods = windows[window]
        if [len(indices) for indices in periods] != COUNTS[window]:
            raise ValueError(f"Unexpected snow station counts for {window}")
        for indices in periods:
            if (any(type(i) is not int or not 0 <= i < len(stations) for i in indices)
                    or indices != sorted(set(indices))):
                raise ValueError(f"Invalid snow station indices for {window}")
        if set(periods[12]) != set.intersection(*(set(row) for row in periods[:12])):
            raise ValueError(f"Annual snow stations require all 12 valid months for {window}")
    if hashlib.sha256(encode(payload)).hexdigest() != SUPPORT_HASH:
        raise ValueError("Snow data provenance, station metadata or eligibility differs from the audited 501 inputs")
    return {"station_count": len(stations), "annual_counts": {w: len(windows[w][12]) for w in WINDOWS}}


def load_values(rows) -> list[dict[str, float]]:
    """Match the source station-window filter, including valid zero depths."""
    seen = set()
    periods = [{} for _ in range(13)]
    for row in rows:
        if row["elem_code"] != "501":
            continue
        station, month = row["stid"], int(row["month"])
        years = int(row["n_years"])
        if (not 1 <= month <= 13 or row["stat"] != "max" or (station, month) in seen
                or not 0 <= years <= 30 or row["valid08"] != str(int(years >= METHOD["min_years"]))):
            raise ValueError(f"Invalid snow record {station}/{month}")
        seen.add((station, month))
        if row["valid08"] == "1":
            value = float(row["value"])
            if not math.isfinite(value) or value < 0:
                raise ValueError(f"Invalid snow depth {station}/{month}")
            periods[month - 1][station] = value
    for station, value in periods[12].items():
        if any(station not in month for month in periods[:12]) or value != max(m[station] for m in periods[:12]):
            raise ValueError(f"Invalid annual maximum of monthly means for {station}")
    return periods


def neighbors(payload: dict, window: str, month: int, mesh: str) -> list[tuple[float, str]]:
    """Use the same fixed-latitude projection and center precision as the IDW input."""
    lat = round(int(mesh[:2]) / 1.5 + int(mesh[4]) / 12 + (int(mesh[6]) + 0.5) / 120, 6)
    lon = round(100 + int(mesh[2:4]) + int(mesh[5]) / 8 + (int(mesh[7]) + 0.5) / 80, 6)
    scale = math.cos(math.radians(METHOD["reference_lat"]))
    distances = []
    for index in payload["windows"][window][month - 1]:
        station = payload["stations"][index]
        km = METHOD["km_per_degree"] * math.hypot(lat - station["lat"], (lon - station["lon"]) * scale)
        distances.append((km, station["id"]))
    closest = sorted(distances)[:METHOD["k"]]
    return [item for item in closest if item[0] <= METHOD["radius_km"]] or closest


def compare_climate(payload: dict, values: dict) -> None:
    # Import the complete climate builder only during generation, not on Pages CI.
    from build_climate_data import decode_staged_fixture

    root = DATA / "climate/elements/501"
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    # 酸ケ湯、津南、肘折、朱鞠内、倶知安。倶知安は年値でも近傍局が残る例。
    for mesh in ("60407677", "55383594", "57407123", "66423132", "64402680"):
        for month in range(1, 14):
            published = decode_staged_fixture(root, manifest, mesh, month)
            for window, expected in zip(WINDOWS, published, strict=True):
                weights = [(1 / max(d, 1e-6)**2, s) for d, s in neighbors(payload, window, month, mesh)]
                estimate = sum(w * values[window][month - 1][s] for w, s in weights) / sum(w for w, _ in weights)
                if round(estimate, 2) != expected:
                    raise ValueError(f"Snow support cannot reproduce 501 {window}/{mesh}/{month}")


def build(db_root: Path) -> dict:
    source = db_root.resolve() / "02_基盤データ"
    if db_root.resolve() in DATA.resolve().parents or DATA.resolve() == db_root.resolve():
        raise ValueError("Public output must be outside of the source database")
    catalog = json.loads((DATA / "climate/catalog.json").read_text(encoding="utf-8"))
    hashes = {}

    def rows(key, filename):
        raw = (source / filename).read_bytes()
        hashes[key] = hashlib.sha256(raw).hexdigest()
        return csv.DictReader(raw.decode("utf-8-sig").splitlines())

    metadata = {}
    for row in rows("station_master", "obsdl_station_master.csv"):
        if row["stid"] in metadata:
            raise ValueError("Duplicate station in the station master")
        metadata[row["stid"]] = {"id": row["stid"], "name": row["name"],
                                 "lat": float(row["lat"]), "lon": float(row["lon"])}
    values = {}
    for window in WINDOWS:
        mesh = source / f"mesh1km_501_{window}.csv.gz"
        hashes["mesh_" + window] = hashlib.sha256(mesh.read_bytes()).hexdigest()
        values[window] = load_values(rows(window, f"station_window_mean_{window}.csv"))
    ids = sorted({s for periods in values.values() for period in periods for s in period})
    indexes = {s: i for i, s in enumerate(ids)}
    payload = {
        "schema_version": 1, "element": "501", "method": METHOD, "source_sha256": hashes,
        "stations": [metadata[s] for s in ids],
        "windows": {w: [sorted(indexes[s] for s in period) for period in values[w]] for w in WINDOWS},
    }
    verify_support(payload, catalog)
    compare_climate(payload, values)
    return payload


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--db-root", type=Path, default=os.environ.get("NATUREWXLAB_DB_ROOT"))
    args = parser.parse_args()
    if not args.db_root:
        parser.error("--db-root or NATUREWXLAB_DB_ROOT is required")
    payload = build(args.db_root)
    target = DATA / "snow-support.json"
    raw = encode(payload) + b"\n"
    changed = not target.exists() or target.read_bytes() != raw
    if changed:
        handle = tempfile.NamedTemporaryFile(dir=DATA, suffix=".tmp", delete=False)
        staging = Path(handle.name)
        try:
            with handle:
                handle.write(raw)
            verify_support(json.loads(staging.read_bytes()))
            staging.replace(target)
        finally:
            staging.unlink(missing_ok=True)
    print(json.dumps({**verify_support(payload), "changed": changed, "bytes": len(raw)}))


if __name__ == "__main__":
    main()
