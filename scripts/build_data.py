"""Join GIAS, Ofsted, DfE performance data and Wikidata photos into site/data/schools.json."""
import csv
import glob
import json
import shutil
import sys
from datetime import date
from pathlib import Path

import numpy as np
import pandas as pd
import requests
from pyproj import Transformer

RAW = Path(sys.argv[1] if len(sys.argv) > 1 else "data/raw")
CATCHMENTS = Path(__file__).resolve().parent.parent / "data" / "catchments"
OUT = Path(sys.argv[2] if len(sys.argv) > 2 else "site/data")
HEADERS = {"User-Agent": "london-schools-map/0.1 (personal non-commercial map)"}

REPORT_CARD_AREAS = {
    "Inclusion": "inc",
    "Curriculum and teaching": "cur",
    "Achievement": "ach",
    "Attendance and behaviour": "att",
    "Personal development and wellbeing": "pd",
    "Early years (where applicable)": "ey",
    "Post-16 provision (where applicable)": "p16",
    "Leadership and governance": "lg",
}
REPORT_CARD_SCALE = {"Exceptional": 1, "Strong standard": 2, "Expected standard": 3, "Needs attention": 4, "Urgent improvement": 5}
OEIF_SUB = {
    "Latest OEIF quality of education": "qe",
    "Latest OEIF behaviour and attitudes": "ba",
    "Latest OEIF personal development": "pd",
    "Latest OEIF effectiveness of leadership and management": "lm",
    "Latest OEIF early years provision (where applicable)": "ey",
    "Latest OEIF sixth form provision (where applicable)": "sf",
}
# Legacy grades 1-4 share colour buckets with the report-card scale; 3 (RI) sits with "Needs attention".
LEGACY_TO_BUCKET = {1: 1, 2: 2, 3: 4, 4: 5}


def latest_file(pattern):
    return sorted(glob.glob(str(RAW / pattern)))[-1]


def number(series):
    return pd.to_numeric(series, errors="coerce")


def clean(value):
    if value is None or isinstance(value, bool):
        return value
    if isinstance(value, (int, np.integer)):
        return int(value)
    if isinstance(value, float):
        if np.isnan(value):
            return None
        return round(value, 1) if not value.is_integer() else int(value)
    if isinstance(value, (np.floating,)):
        return clean(float(value))
    text = str(value).strip()
    return text or None


def compact(record):
    def tidy(key, value):
        if key in ("lat", "lon"):
            return round(float(value), 5)
        return value if isinstance(value, (dict, list)) else clean(value)

    return {k: v for k, v in ((k, tidy(k, v)) for k, v in record.items()) if v not in (None, {}, [])}


def iso(day_first_date):
    if not isinstance(day_first_date, str) or not day_first_date.strip():
        return None
    return pd.to_datetime(day_first_date, dayfirst=True).date().isoformat()


def phone(raw):
    if pd.isna(raw):
        return None
    digits = "".join(ch for ch in str(raw) if ch.isdigit())
    if len(digits) == 10 and not digits.startswith("0"):
        digits = "0" + digits
    if len(digits) == 11 and digits.startswith("020"):
        return f"{digits[:3]} {digits[3:7]} {digits[7:]}"
    return f"{digits[:5]} {digits[5:]}" if len(digits) == 11 else digits or None


def phase_label(row):
    establishment_type = row["TypeOfEstablishment (name)"]
    if establishment_type in ("Other independent special school", "Non-maintained special school"):
        return "Independent special"
    if establishment_type in ("Other independent school", "City technology college"):
        return "Independent"
    if "special" in establishment_type.lower():
        return "Special"
    if "alternative provision" in establishment_type.lower() or establishment_type == "Pupil referral unit":
        return "Alternative provision"
    phase = row["PhaseOfEducation (name)"]
    if phase in ("Middle deemed primary",):
        return "Primary"
    if phase in ("Middle deemed secondary",):
        return "Secondary"
    if phase == "16 plus":
        return "Sixth form"
    return phase


INDEPENDENT_TYPES = {"Other independent school", "Other independent special school", "Non-maintained special school", "City technology college"}


def load_schools():
    state_funded = pd.read_csv(latest_file("edubaseallstatefunded*.csv"), encoding="latin-1", low_memory=False)
    london_urns = set(state_funded.loc[state_funded["GOR (name)"] == "London", "URN"])
    phases = state_funded.apply(phase_label, axis=1)
    mainstream = set(state_funded.loc[~phases.isin(["Special", "Alternative provision"]), "URN"].astype(int))
    gias = pd.read_csv(latest_file("edubasealldata*.csv"), encoding="latin-1", low_memory=False, dtype={"TelephoneNum": str})
    independent = gias[
        (gias["GOR (name)"] == "London")
        & gias["EstablishmentStatus (name)"].str.startswith("Open")
        & gias["TypeOfEstablishment (name)"].isin(INDEPENDENT_TYPES)
        & ~gias.URN.isin(london_urns)
    ]
    schools = gias[gias.URN.isin(london_urns) | gias.URN.isin(independent.URN)].copy()
    schools["independent"] = schools.URN.isin(independent.URN)
    print("independent schools:", len(independent))

    to_wgs84 = Transformer.from_crs("EPSG:27700", "EPSG:4326", always_xy=True)
    has_coords = schools.Easting.gt(0) & schools.Northing.gt(0)
    lon, lat = to_wgs84.transform(schools.loc[has_coords, "Easting"].values, schools.loc[has_coords, "Northing"].values)
    schools.loc[has_coords, "lon"] = np.round(lon, 5)
    schools.loc[has_coords, "lat"] = np.round(lat, 5)
    missing = schools[~has_coords]
    if len(missing):
        lookup = requests.post(
            "https://api.postcodes.io/postcodes",
            json={"postcodes": missing.Postcode.dropna().tolist()},
            headers=HEADERS,
            timeout=60,
        ).json()["result"]
        coords = {r["query"]: r["result"] for r in lookup if r["result"]}
        for index, row in missing.iterrows():
            hit = coords.get(row.Postcode)
            if hit:
                schools.loc[index, ["lat", "lon"]] = [hit["latitude"], hit["longitude"]]
    print("schools:", len(schools), "without coordinates:", schools.lat.isna().sum())
    return schools.dropna(subset=["lat"]), mainstream


def parse_inspection(row, oeif_date_column, legacy=None):
    info = {}
    if pd.notna(row.get("Inclusion")):
        areas = {code: row[col] for col, code in REPORT_CARD_AREAS.items() if pd.notna(row.get(col)) and row[col] in REPORT_CARD_SCALE}
        levels = sorted(REPORT_CARD_SCALE[v] for v in areas.values())
        info.update(
            kind="rc",
            date=iso(row["Inspection start date"]),
            areas=areas,
            sg=row.get("Safeguarding standards"),
            bucket=levels[(len(levels) - 1) // 2] if levels else None,
            pred=row.get("Does the latest full inspection relate to the URN of the current school?") == "No",
        )
    elif pd.notna(row.get("Latest OEIF overall effectiveness")):
        overall = str(row["Latest OEIF overall effectiveness"])
        subs = {code: int(float(row[col])) for col, code in OEIF_SUB.items() if str(row.get(col)) in ("1", "2", "3", "4", "1.0", "2.0", "3.0", "4.0")}
        if overall in ("1", "2", "3", "4", "1.0", "2.0", "3.0", "4.0"):
            grade = int(float(overall))
            bucket = LEGACY_TO_BUCKET[grade]
        else:
            sub_levels = sorted(LEGACY_TO_BUCKET[v] for v in subs.values())
            bucket = sub_levels[(len(sub_levels) - 1) // 2] if sub_levels else None
            grade = None
        info.update(
            kind="oeif",
            date=iso(row[oeif_date_column]),
            grade=grade,
            subs=subs,
            bucket=bucket,
            pred=row.get("Does the latest OEIF graded inspection relate to the URN of the current school?") == "No",
        )
    elif legacy is not None and row.URN in legacy.index and pd.notna(legacy.at[row.URN, "Overall effectiveness"]):
        grade = int(legacy.at[row.URN, "Overall effectiveness"])
        info.update(kind="old", date=iso(legacy.at[row.URN, "Inspection start date"]), grade=grade, bucket=LEGACY_TO_BUCKET[grade])
    return info


def load_ofsted():
    latest = pd.read_csv(RAW / "ofsted_latest.csv", low_memory=False, encoding="utf-8-sig")
    legacy = pd.read_csv(RAW / "ofsted_legacy_2024-08-31.csv", low_memory=False, encoding="cp1252")
    legacy = legacy.set_index("URN")
    records = {}
    for _, row in latest.iterrows():
        info = parse_inspection(row, "Inspection start date of latest OEIF graded inspection", legacy)
        if pd.notna(row["Ungraded inspection overall outcome"]):
            ungraded_date = iso(row["Date of latest ungraded inspection"])
            if not info.get("date") or ungraded_date > info["date"]:
                info["ung"] = {"out": row["Ungraded inspection overall outcome"], "date": ungraded_date}
        if pd.notna(row["Most recent category of concern"]):
            info["concern"] = {"SM": "Special measures", "SWK": "Serious weaknesses", "RSI": "Requires significant improvement"}.get(
                row["Most recent category of concern"], row["Most recent category of concern"]
            )
        if pd.notna(row["The income deprivation affecting children index (IDACI) quintile"]):
            info["idaci"] = int(row["The income deprivation affecting children index (IDACI) quintile"])
        records[int(row.URN)] = {k: v for k, v in info.items() if v not in (None, {}, False)}

    independent = pd.read_csv(RAW / "ofsted_independent_latest.csv", low_memory=False, encoding="utf-8-sig")
    for _, row in independent.iterrows():
        info = parse_inspection(row, "Inspection start date of latest OEIF standard inspection")
        compliance = row.get("Most recent standard inspection: Overall compliance with ISS")
        if pd.notna(compliance):
            info["iss"] = compliance
        monitoring = row.get("Most recent progress monitoring: overall outcome")
        if pd.notna(monitoring):
            info["mon"] = {"out": monitoring, "date": iso(row["Most recent progress monitoring: start date"])}
        records[int(row.URN)] = {k: v for k, v in info.items() if v not in (None, {}, False)}

    title = (RAW / "ofsted_latest.title.txt").read_text().strip() if (RAW / "ofsted_latest.title.txt").exists() else ""
    return records, title


def load_offers():
    offers = pd.read_csv(latest_file("offers/AppsandOffers_*_SchoolLevel*.csv"), dtype=str, low_memory=False)
    offers = offers[offers.school_urn.str.isdigit().fillna(False)]
    for column in ["total_number_places_offered", "times_put_as_1st_preference", "times_put_as_any_preferred_school", "number_1st_preference_offers", "number_preferred_offers"]:
        offers[column] = number(offers[column])
    years = sorted(offers.time_period.unique())[-3:]
    latest_year = years[-1]
    numeric = ["total_number_places_offered", "times_put_as_1st_preference", "times_put_as_any_preferred_school", "number_1st_preference_offers", "number_preferred_offers"]
    offers = offers[offers.time_period.isin(years)].groupby(["school_urn", "school_phase", "entry_year", "time_period"], as_index=False)[numeric].sum()
    records = {}
    for (urn, phase, entry), group in offers.groupby(["school_urn", "school_phase", "entry_year"]):
        group = group.set_index("time_period")
        if latest_year not in group.index:
            continue
        row = group.loc[latest_year]
        places, first, offered_first = row.total_number_places_offered, row.times_put_as_1st_preference, row.number_1st_preference_offers
        history = {}
        for year in years:
            if year in group.index and group.at[year, "times_put_as_1st_preference"] > 0:
                history[f"{year[:4]}"] = round(100 * group.at[year, "number_1st_preference_offers"] / group.at[year, "times_put_as_1st_preference"])
        records.setdefault(int(urn), []).append(compact({
            "ph": phase,
            "entry": {"R": "Reception", "7": "Year 7", "9": "Year 9"}.get(entry, entry),
            "places": places,
            "first": first,
            "any": row.times_put_as_any_preferred_school,
            "got": offered_first,
            "pct": round(100 * offered_first / first) if first and first > 0 else None,
            "hist": history,
        }))
    return records, f"{latest_year[:4]}"


def load_catchments(urns):
    with open(CATCHMENTS / "sources.csv", newline="") as handle:
        source_rows = list(csv.DictReader(handle))
    sources, source_index = [], {}
    for row in source_rows:
        source_index[(row["borough"], row["phase"])] = len(sources)
        sources.append(compact({"la": row["borough"], "ph": row["phase"], "y": row["year"], "date": row["offer_date"], "meas": row["measure"] or None, "title": row["title"], "url": row["url"]}))

    records, problems = {}, []
    for path in sorted(CATCHMENTS.glob("*.csv")):
        if path.name == "sources.csv":
            continue
        borough = next((b for b, _ in source_index if b.lower().replace(" ", "-") == path.stem), None)
        with open(path, newline="") as handle:
            for line, row in enumerate(csv.DictReader(handle), start=2):
                where = f"{path.name}:{line} {row['school']}"
                if (borough, row["phase"]) not in source_index:
                    problems.append(f"{where}: no source for {borough} {row['phase']}")
                    continue
                if not row["urn"].isdigit() or int(row["urn"]) not in urns:
                    problems.append(f"{where}: URN {row['urn']!r} not in the school set")
                    continue
                rings = []
                for part in filter(None, row["rings"].split("|")):
                    label, _, metres = part.rpartition(":")
                    rings.append([label.strip(), int(metres)])
                if row["status"] not in ("all", "dist", "crit") or (row["status"] == "dist" and not rings) or (row["status"] == "all" and rings):
                    problems.append(f"{where}: status {row['status']!r} with rings {row['rings']!r}")
                    continue
                phase_key = "p" if row["phase"] == "primary" else "s"
                entry = records.setdefault(int(row["urn"]), {})
                if phase_key in entry:
                    problems.append(f"{where}: duplicate {row['phase']} row")
                entry[phase_key] = compact({"st": row["status"], "r": rings, "nt": row["note"] or None, "src": source_index[(borough, row["phase"])]})
    if problems:
        raise SystemExit("catchment data problems:\n" + "\n".join(problems))
    print("catchments:", sum(len(v) for v in records.values()), "entries for", len(records), "schools from", len(sources), "sources")
    return records, sources


def load_ks2():
    ks2 = pd.read_csv(RAW / "ks2.csv", dtype=str, low_memory=False)
    year = ks2.time_period.max()
    latest = ks2[ks2.time_period == year]
    total = latest[latest.breakdown == "Total"]
    rwm = total[total.subject == "Reading, writing and maths"].set_index("school_urn")
    reading = total[total.subject == "Reading"].set_index("school_urn")
    maths = total[total.subject == "Maths"].set_index("school_urn")
    gps = total[total.subject == "Grammar, punctuation and spelling"].set_index("school_urn")
    three_year = latest[(latest.breakdown == "3 year average") & (latest.subject == "Reading, writing and maths")].set_index("school_urn")
    frame = pd.DataFrame(
        {
            "exp": number(rwm.expected_standard_pupil_percent),
            "high": number(rwm.higher_standard_pupil_percent),
            "read": number(reading.average_scaled_score),
            "maths": number(maths.average_scaled_score),
            "gps": number(gps.average_scaled_score),
            "exp3": number(three_year.expected_standard_pupil_percent),
        }
    )
    frame.index = frame.index.astype(int)
    return frame, f"{year[:4]}/{year[4:]}"


def load_ks4():
    ks4 = pd.read_csv(RAW / "ks4.csv", dtype=str, low_memory=False)
    ks4 = ks4[(ks4.breakdown == "Total") & (ks4.establishment_type_group != "Independent schools")]
    year = ks4.time_period.max()
    latest = ks4[ks4.time_period == year].set_index("school_urn")
    frame = pd.DataFrame(
        {
            "att8": number(latest.attainment8_average),
            "em5": number(latest.engmath_95_percent),
            "em4": number(latest.engmath_94_percent),
            "ebacc": number(latest.attainment8ebacc_average),
            "n": number(latest.pupil_count),
            "p8": number(latest.progress8_average),
        }
    )
    frame.index = frame.index.astype(int)
    version = latest.version.iloc[0].lower()
    return frame, f"{year[:4]}/{year[4:]} ({version})"


def load_ks5():
    ks5 = pd.read_csv(RAW / "ks5.csv", dtype=str, low_memory=False)
    year = ks5.time_period.max()
    latest = ks5[(ks5.time_period == year) & (ks5.disadvantage_status == "Total")]
    alevel = latest[latest.exam_cohort == "A level"].set_index("school_urn")
    frame = pd.DataFrame(
        {
            "aps": number(alevel.aps_per_entry),
            "grade": alevel.aps_per_entry_grade.where(~alevel.aps_per_entry_grade.isin(["z", "c", "x", "u"])),
            "n": number(alevel.end1618_student_count),
            "va": alevel.progress_banding.where(~alevel.progress_banding.isin(["z", "c", "x", "u"])),
            "best3": alevel.best_three_alevels_grade.where(~alevel.best_three_alevels_grade.isin(["z", "c", "x", "u"])),
            "aab": number(alevel.aab_percent),
        }
    )
    frame.index = frame.index.astype(int)
    return frame, f"{year[:4]}/{year[4:]}"


def load_photos(urns):
    bindings = json.load(open(RAW / "wikidata_urn.json"))["results"]["bindings"]
    wikidata = {}
    for binding in bindings:
        urn = binding["urn"]["value"].strip()
        if not urn.isdigit() or int(urn) not in urns:
            continue
        entry = wikidata.setdefault(int(urn), {})
        if "image" in binding and "image" not in entry:
            entry["image"] = requests.utils.unquote(binding["image"]["value"].rsplit("/", 1)[-1])
        if "article" in binding:
            entry["wiki"] = binding["article"]["value"]

    titles = sorted({e["image"] for e in wikidata.values() if "image" in e})
    meta = {}
    for start in range(0, len(titles), 40):
        batch = titles[start : start + 40]
        response = requests.get(
            "https://commons.wikimedia.org/w/api.php",
            params={
                "action": "query",
                "titles": "|".join("File:" + t for t in batch),
                "prop": "imageinfo",
                "iiprop": "url|extmetadata",
                "iiurlwidth": 640,
                "format": "json",
                "formatversion": 2,
            },
            headers=HEADERS,
            timeout=60,
        ).json()
        normalized = {n["to"]: n["from"] for n in response["query"].get("normalized", [])}
        for page in response["query"]["pages"]:
            if "imageinfo" not in page:
                continue
            info = page["imageinfo"][0]
            ext = info.get("extmetadata", {})
            artist = pd.Series([ext.get("Artist", {}).get("value", "")]).str.replace(r"<[^>]+>", "", regex=True).iloc[0].strip()
            original_title = normalized.get(page["title"], page["title"]).removeprefix("File:")
            meta[original_title] = {
                "src": (info.get("thumburl") or "").split("?")[0] or None,
                "page": info.get("descriptionurl"),
                "by": artist[:80] or None,
                "lic": ext.get("LicenseShortName", {}).get("value"),
            }
    photos = {}
    for urn, entry in wikidata.items():
        record = {}
        if entry.get("image") in meta and meta[entry["image"]]["src"]:
            record["photo"] = {k: v for k, v in meta[entry["image"]].items() if v}
        if entry.get("wiki"):
            record["wiki"] = entry["wiki"]
        if record:
            photos[urn] = record
    print("photos:", sum("photo" in r for r in photos.values()), "wiki articles:", sum("wiki" in r for r in photos.values()))
    return photos


def quintile_rank(values):
    """Within-London quintile, 1 = top 20%."""
    ranked = values.rank(pct=True, ascending=False)
    return np.ceil(ranked * 5).clip(1, 5)


def main():
    schools, mainstream = load_schools()
    urns = set(schools.URN.astype(int))
    london_mainstream = urns & mainstream
    ofsted, ofsted_title = load_ofsted()
    ks2, ks2_year = load_ks2()
    ks4, ks4_year = load_ks4()
    ks5, ks5_year = load_ks5()
    offers, offers_year = load_offers()
    photos = load_photos(urns)
    catchments, catchment_sources = load_catchments(urns)

    def benchmarks(frame, columns):
        england = frame[frame.index.isin(mainstream)]
        london = england[england.index.isin(urns)]
        return {
            column: {"london": clean(london[column].median()), "england": clean(england[column].median())}
            for column in columns
        }

    london_ks2 = ks2[ks2.index.isin(urns)]
    london_ks4 = ks4[ks4.index.isin(urns)]
    london_ks5 = ks5[ks5.index.isin(urns)]
    ks2_quintile = quintile_rank(london_ks2.exp[london_ks2.index.isin(london_mainstream)].dropna())
    ks4_quintile = quintile_rank(london_ks4.att8[london_ks4.index.isin(london_mainstream)].dropna())
    ks5_quintile = quintile_rank(london_ks5.aps[london_ks5.index.isin(london_mainstream)].dropna())

    records = []
    for _, row in schools.iterrows():
        urn = int(row.URN)
        phase = phase_label(row)
        address = ", ".join(str(p) for p in [row.Street, row.Locality, row.Address3, row.Town] if pd.notna(p) and str(p).strip())
        head = " ".join(str(p) for p in [row["HeadTitle (name)"], row.HeadFirstName, row.HeadLastName] if pd.notna(p) and p != "Not applicable")
        website = row.SchoolWebsite if pd.notna(row.SchoolWebsite) else None
        if website and not website.lower().startswith("http"):
            website = "https://" + website
        record = {
            "id": urn,
            "n": row.EstablishmentName,
            "lat": row.lat,
            "lon": row.lon,
            "ph": phase,
            "ty": row["TypeOfEstablishment (name)"],
            "la": row["LA (name)"],
            "ad": address,
            "pc": row.Postcode,
            "web": website,
            "tel": phone(row.TelephoneNum),
            "head": head or None,
            "lo": row.StatutoryLowAge,
            "hi": row.StatutoryHighAge,
            "ind": bool(row.independent),
            "insp": row["InspectorateName (name)"] if row.independent and pd.notna(row["InspectorateName (name)"]) else None,
            "sex": row["Gender (name)"] if row["Gender (name)"] in ("Boys", "Girls") else "Mixed",
            "faith": row["ReligiousCharacter (name)"] if row["ReligiousCharacter (name)"] not in ("None", "Does not apply", "Not applicable") and pd.notna(row["ReligiousCharacter (name)"]) else None,
            "sel": row["AdmissionsPolicy (name)"] == "Selective",
            "six": row["OfficialSixthForm (name)"] == "Has a sixth form" or (row.independent and row.StatutoryHighAge >= 17),
            "pup": row.NumberOfPupils,
            "cap": row.SchoolCapacity,
            "fsm": row.PercentageFSM,
            "trust": row["Trusts (name)"] if pd.notna(row["Trusts (name)"]) else None,
            "closing": row["EstablishmentStatus (name)"] == "Open, but proposed to close",
        }
        record = {k: v for k, v in record.items() if v is not False}
        if urn in ofsted and ofsted[urn]:
            record["of"] = ofsted[urn]
        if urn in offers:
            record["adm"] = offers[urn]
        if urn in catchments:
            record["cat"] = catchments[urn]
        if urn in london_ks2.index and london_ks2.loc[urn].notna().any():
            record["k2"] = compact(london_ks2.loc[urn].to_dict())
            if urn in ks2_quintile.index:
                record["k2"]["q"] = int(ks2_quintile[urn])
        if not row.independent and urn in london_ks4.index and london_ks4.loc[urn, ["att8", "em5"]].notna().any():
            record["k4"] = compact(london_ks4.loc[urn].to_dict())
            if urn in ks4_quintile.index:
                record["k4"]["q"] = int(ks4_quintile[urn])
        if urn in london_ks5.index and london_ks5.loc[urn, ["aps"]].notna().any():
            record["k5"] = compact(london_ks5.loc[urn].to_dict())
            if urn in ks5_quintile.index:
                record["k5"]["q"] = int(ks5_quintile[urn])
        if urn in photos:
            record.update(photos[urn])
        records.append(compact(record))

    meta = {
        "built": date.today().isoformat(),
        "gias": Path(latest_file("edubasealldata*.csv")).stem.removeprefix("edubasealldata"),
        "ofsted": ofsted_title,
        "ks2": {"year": ks2_year, "bench": benchmarks(ks2, ["exp", "high", "read", "maths", "gps"])},
        "ks4": {"year": ks4_year, "bench": benchmarks(ks4, ["att8", "em5", "em4", "ebacc"])},
        "ks5": {"year": ks5_year, "bench": benchmarks(ks5, ["aps", "aab"])},
        "offers": offers_year,
        "catchment_sources": catchment_sources,
        "independent_ofsted": "Non-association independent schools: most recent inspections as at 31 July 2026",
    }
    OUT.mkdir(parents=True, exist_ok=True)
    with open(OUT / "schools.json", "w") as handle:
        handle.write('{"meta":' + json.dumps(meta, ensure_ascii=False, separators=(",", ":")) + ',"schools":[\n')
        handle.write(",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in records))
        handle.write("\n]}\n")
    shutil.copy(RAW / "london_boroughs.geojson", OUT / "boroughs.geojson")
    print("wrote", OUT / "schools.json", (OUT / "schools.json").stat().st_size // 1024, "KB,", len(records), "schools")
    print(json.dumps(meta, indent=1))


if __name__ == "__main__":
    main()
