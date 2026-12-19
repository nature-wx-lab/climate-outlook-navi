"""Build the offline municipal search index using the Digital Agency's ABR."""
import csv
import hashlib
import io
import json
import re
import subprocess
from pathlib import Path
from zipfile import ZipFile

SOURCES = {k: f"https://data.address-br.digital.go.jp/{k}/{k}_all.csv.zip"
           for k in ("mt_city", "mt_city_pos")}
HASHES = {"mt_city": "a0f7612cc1f220abc260a9b43842e9e0c9c6e4e8b283a9d1a8dfd9cd58abacba",
          "mt_city_pos": "bf4e26629cec4de3ccb1744963120174655f9e910894c4691d424ad6b80d269a"}


def source(key):
    raw = subprocess.check_output(["curl", "--fail", "--silent", "--show-error",
                                   "--max-time", "45", SOURCES[key]])
    if hashlib.sha256(raw).hexdigest() != HASHES[key]:
        raise ValueError("ABR source changed, review before rebuilding")
    with ZipFile(io.BytesIO(raw)) as archive:
        text = archive.read(f"{key}_all.csv").decode("utf-8-sig")
    rows = list(csv.DictReader(io.StringIO(text)))
    index = {row["lg_code"]: row for row in rows}
    if len(index) != len(rows):
        raise ValueError("duplicate local government")
    return index


def verify_places(payload):
    if (payload["schema_version"] != 1 or payload["sources"] != SOURCES or payload["sha256"] != HASHES
            or len(payload["places"]) != 1918):
        raise ValueError("wrong ABR inventory")
    seen = set()
    for code, pref, name, kana, lat, lon in payload["places"]:
        if (not re.fullmatch(r"\d{6}", code) or code in seen or not pref or not name or not kana
                or not 20 <= lat <= 46 or not 122 <= lon <= 155):
            raise ValueError(f"bad ABR place {code}")
        seen.add(code)
    if {code[:2] for code in seen} != {f"{i:02}" for i in range(1, 48)}:
        raise ValueError("missing prefecture")
    return len(seen)


def build():
    names, positions = (source(key) for key in SOURCES)
    if names.keys() != positions.keys():
        raise ValueError("ABR code mismatch")
    places = []
    for code, row in sorted(names.items()):
        pos = positions[code]
        if row["ablt_date"] or pos["rep_srid"] != "EPSG:6668":
            raise ValueError(f"inactive municipality or invalid coordinates {code}")
        places.append([code, row["pref"], row["city"] + row["ward"],
                       row["city_kana"] + row["ward_kana"], float(pos["rep_lat"]), float(pos["rep_lon"])])
    payload = dict(schema_version=1, sources=SOURCES, sha256=HASHES, places=places)
    print("Verified municipalities", verify_places(payload))
    path = Path(__file__).resolve().parents[1] / "data/places.json"
    path.write_text(json.dumps(payload, ensure_ascii=False, separators=(",", ":")) + "\n", encoding="utf-8")


if __name__ == "__main__":
    build()
