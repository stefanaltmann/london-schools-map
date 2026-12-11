"""Download every raw input into data/raw/. Re-run to refresh the map's data.

Sources (all Open Government Licence except Wikidata/Commons, which is CC0 / per-file CC):
  - GIAS: full establishment file + open state-funded list (via fetch_gias.py)
  - Ofsted management information: latest inspections (current) and as at 31 Aug 2024
    (the last file carrying single-word grades for schools not re-graded since 2019)
  - Explore Education Statistics API: KS2, KS4 and 16-18 school-level performance
  - Wikidata: DfE URN -> Commons image / Wikipedia article
"""
import gzip
import io
import json
import re
import subprocess
import sys
import zipfile
from pathlib import Path

import requests

RAW = Path(sys.argv[1] if len(sys.argv) > 1 else "data/raw")
SCRIPTS = Path(__file__).parent
HEADERS = {"User-Agent": "london-schools-map/0.1 (personal non-commercial map)"}

EES_DATASETS = {
    "ks2": "019afee4-e5d0-72f9-9a8f-d7a1a56eac1d",  # KS2 institutional level - Schools (performance)
    "ks4": "19e39901-a96c-be76-b9c2-6af54ae076d2",  # KS4 performance tables schools data
    "ks5": "019c2960-81e3-70c2-8d65-72c3718ae4fd",  # 16 to 19 schools and colleges - performance
}
OFSTED_PAGE = "government/statistical-data-sets/monthly-management-information-ofsteds-school-inspections-outcomes"
OFSTED_LEGACY_TITLE = "latest inspections as at 31 Aug 2024"
OFSTED_INDEPENDENT_PAGE = "government/statistical-data-sets/non-association-independent-schools-inspections-and-outcomes-management-information"
OFFERS_RELEASE_PAGE = "https://explore-education-statistics.service.gov.uk/find-statistics/primary-and-secondary-school-applications-and-offers"
BROWSER_HEADERS = {"User-Agent": "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 Chrome/131.0 Safari/537.36"}

TFL_MODES = "tube,dlr,overground,elizabeth-line,tram,national-rail"
TFL_LINES_URL = f"https://api.tfl.gov.uk/Line/Mode/{TFL_MODES}"
LONDON_BBOX = (51.24, 51.72, -0.58, 0.36)

BOROUGHS_URL = (
    "https://services1.arcgis.com/ESMARspQHYMw9BZ9/ArcGIS/rest/services/"
    "Local_Authority_Districts_May_2026_Boundaries_UK_BGC/FeatureServer/0/query"
)

WIKIDATA_QUERY = """
SELECT ?urn ?item ?image ?article WHERE {
  ?item wdt:P2253 ?urn .
  OPTIONAL { ?item wdt:P18 ?image }
  OPTIONAL { ?article schema:about ?item ; schema:isPartOf <https://en.wikipedia.org/> }
}"""


def fetch_gias():
    for tag in ["all.edubase.data", "all.open.state-funded.schools"]:
        subprocess.run([sys.executable, "-I", str(SCRIPTS / "fetch_gias.py"), str(RAW), tag], check=True)


def _as_at(title):
    match = re.search(r"as at (\d+) (\w+) (\d{4})", title, re.IGNORECASE)
    if not match:
        return (0, 0, 0)
    day, month, year = match.groups()
    months = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]
    month_number = months.index(month[:3].lower()) + 1 if month[:3].lower() in months else 0
    return (int(year), month_number, int(day))


def fetch_ofsted():
    content = requests.get(f"https://www.gov.uk/api/content/{OFSTED_PAGE}", headers=HEADERS, timeout=60).json()
    latest_files = [
        a for a in content["details"]["attachments"]
        if "latest inspections as at" in a["title"] and a["url"].endswith(".csv")
    ]
    # Attachments are listed oldest-first within each year block, so pick by the date in the title.
    newest = max(latest_files, key=lambda a: _as_at(a["title"]))
    legacy = next(a for a in latest_files if OFSTED_LEGACY_TITLE.lower() in a["title"].lower())
    for attachment, name in [(newest, "ofsted_latest.csv"), (legacy, "ofsted_legacy_2024-08-31.csv")]:
        print("ofsted:", attachment["title"])
        (RAW / name).write_bytes(requests.get(attachment["url"], headers=HEADERS, timeout=300).content)
    (RAW / "ofsted_latest.title.txt").write_text(newest["title"])


def fetch_ofsted_independent():
    content = requests.get(f"https://www.gov.uk/api/content/{OFSTED_INDEPENDENT_PAGE}", headers=HEADERS, timeout=60).json()
    candidates = [a for a in content["details"]["attachments"] if "most recent inspections data" in a["title"].lower() and a["url"].endswith(".csv")]
    newest = max(candidates, key=lambda a: _as_at(a["title"]))
    print("ofsted independent:", newest["title"])
    (RAW / "ofsted_independent_latest.csv").write_bytes(requests.get(newest["url"], headers=HEADERS, timeout=300).content)
    (RAW / "ofsted_independent_latest.title.txt").write_text(newest["title"])


def fetch_offers():
    page = requests.get(OFFERS_RELEASE_PAGE, headers=BROWSER_HEADERS, timeout=60).text
    release_id = re.search(r"api/releases/([0-9a-f-]{36})/files", page).group(1)
    archive = requests.get(
        f"https://content.explore-education-statistics.service.gov.uk/api/releases/{release_id}/files",
        headers=BROWSER_HEADERS,
        timeout=600,
    ).content
    target = RAW / "offers"
    target.mkdir(exist_ok=True)
    with zipfile.ZipFile(io.BytesIO(archive)) as bundle:
        for name in bundle.namelist():
            if "SchoolLevel" in name and name.endswith(".csv"):
                (target / Path(name).name).write_bytes(bundle.read(name))
                print("offers:", name)


def fetch_performance():
    for name, dataset_id in EES_DATASETS.items():
        response = requests.get(
            f"https://api.education.gov.uk/statistics/v1/data-sets/{dataset_id}/csv", headers=HEADERS, timeout=600
        )
        response.raise_for_status()
        body = response.content
        if body[:2] == b"\x1f\x8b":
            body = gzip.decompress(body)
        (RAW / f"{name}.csv").write_bytes(body)
        print(name, len(body), "bytes")


def fetch_wikidata():
    response = requests.get(
        "https://query.wikidata.org/sparql",
        params={"query": WIKIDATA_QUERY, "format": "json"},
        headers=HEADERS,
        timeout=180,
    )
    response.raise_for_status()
    (RAW / "wikidata_urn.json").write_text(response.text)


def fetch_boroughs():
    params = {
        "where": "LAD26CD LIKE 'E09%'",
        "outFields": "LAD26CD,LAD26NM",
        "outSR": 4326,
        "geometryPrecision": 5,
        "maxAllowableOffset": 0.0002,
        "f": "geojson",
    }
    response = requests.get(BOROUGHS_URL, params=params, headers=HEADERS, timeout=120)
    response.raise_for_status()
    (RAW / "london_boroughs.geojson").write_text(response.text)


def fetch_tfl_stations():
    lines = requests.get(TFL_LINES_URL, headers=HEADERS, timeout=60)
    lines.raise_for_status()
    min_lat, max_lat, min_lon, max_lon = LONDON_BBOX
    stations = {}
    for line in lines.json():
        line_id, line_name, mode = line["id"], line["name"], line["modeName"]
        resp = requests.get(f"https://api.tfl.gov.uk/Line/{line_id}/StopPoints", headers=HEADERS, timeout=60)
        if resp.status_code != 200:
            print("skip line:", line_id, resp.status_code)
            continue
        for sp in resp.json():
            lat, lon = sp.get("lat"), sp.get("lon")
            if lat is None or lon is None or not (min_lat <= lat <= max_lat and min_lon <= lon <= max_lon):
                continue
            sid = sp.get("hubNaptanCode") or sp["naptanId"]
            entry = stations.setdefault(
                sid,
                {
                    "id": sid,
                    "name": sp["commonName"],
                    "lat": lat,
                    "lon": lon,
                    "modes": set(),
                    "lines": set(),
                },
            )
            entry["modes"].add(mode)
            entry["lines"].add(line_name)
    out = [
        {**v, "modes": sorted(v["modes"]), "lines": sorted(v["lines"])}
        for v in stations.values()
    ]
    (RAW / "tfl_stations.json").write_text(json.dumps(out, ensure_ascii=False, indent=1))
    print("tfl + rail stations:", len(out))


if __name__ == "__main__":
    RAW.mkdir(parents=True, exist_ok=True)
    fetch_gias()
    fetch_ofsted()
    fetch_ofsted_independent()
    fetch_offers()
    fetch_performance()
    fetch_wikidata()
    fetch_boroughs()
    fetch_tfl_stations()
    print("done")
