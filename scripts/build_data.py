"""Join GIAS, Ofsted, DfE performance data and Wikidata photos into site/data/schools.json."""
import csv
import glob
import json
import math
import re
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
    if establishment_type == "Other independent school":
        return "Independent"
    if establishment_type == "City technology college":
        return "Secondary"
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


INDEPENDENT_TYPES = {"Other independent school", "Other independent special school", "Non-maintained special school"}
SEN_COLS = [f"SEN{i} (name)" for i in range(1, 14)]


def spread_collisions(schools, radius_m=14.0):
    """Offset schools sharing exact coordinates on a tiny deterministic circle so every marker is clickable."""
    grouped = schools.groupby(["lat", "lon"]).groups
    nudged = 0
    for (lat, lon), indices in grouped.items():
        if len(indices) < 2:
            continue
        ordered = sorted(indices, key=lambda idx: int(schools.at[idx, "URN"]))
        cos_lat = math.cos(math.radians(lat))
        for k, idx in enumerate(ordered):
            angle = 2 * math.pi * k / len(ordered)
            schools.at[idx, "lat"] = round(lat + (radius_m * math.cos(angle)) / 111320.0, 5)
            schools.at[idx, "lon"] = round(lon + (radius_m * math.sin(angle)) / (111320.0 * cos_lat), 5)
            nudged += 1
    if nudged:
        print("spread coordinate collisions:", nudged, "schools")


def load_schools():
    state_funded = pd.read_csv(latest_file("edubaseallstatefunded*.csv"), encoding="latin-1", low_memory=False)
    london_urns = set(state_funded.loc[state_funded["GOR (name)"] == "London", "URN"])
    phases = state_funded.apply(phase_label, axis=1)
    mainstream = set(state_funded.loc[~phases.isin(["Special", "Alternative provision"]), "URN"].astype(int))
    gias = pd.read_csv(latest_file("edubasealldata*.csv"), encoding="latin-1", low_memory=False, dtype={"TelephoneNum": str})
    # City technology colleges (e.g. BRIT School) are state-funded but omitted from GIAS's state-funded extract.
    ctcs = gias[
        (gias["GOR (name)"] == "London")
        & gias["EstablishmentStatus (name)"].str.startswith("Open")
        & (gias["TypeOfEstablishment (name)"] == "City technology college")
    ]
    ctc_urns = set(ctcs.URN.astype(int))
    london_urns |= ctc_urns
    mainstream |= ctc_urns
    independent = gias[
        (gias["GOR (name)"] == "London")
        & gias["EstablishmentStatus (name)"].str.startswith("Open")
        & gias["TypeOfEstablishment (name)"].isin(INDEPENDENT_TYPES)
        & ~gias.URN.isin(london_urns)
    ]
    schools = gias[gias.URN.isin(london_urns) | gias.URN.isin(independent.URN)].copy()
    schools["independent"] = schools.URN.isin(independent.URN)
    print("independent schools:", len(independent), "state-funded:", len(schools) - len(independent))

    to_wgs84 = Transformer.from_crs("EPSG:27700", "EPSG:4326", always_xy=True)
    has_coords = schools.Easting.gt(0) & schools.Northing.gt(0)
    lon, lat = to_wgs84.transform(schools.loc[has_coords, "Easting"].values, schools.loc[has_coords, "Northing"].values)
    schools.loc[has_coords, "lon"] = np.round(lon, 5)
    schools.loc[has_coords, "lat"] = np.round(lat, 5)
    missing = schools[~has_coords]
    if len(missing):
        pc_cache_path = RAW / "postcode_coords.json"
        pc_cache = json.loads(pc_cache_path.read_text()) if pc_cache_path.exists() else {}
        to_fetch = [pc for pc in missing.Postcode.dropna().unique().tolist() if pc not in pc_cache]
        if to_fetch:
            try:
                lookup = requests.post(
                    "https://api.postcodes.io/postcodes",
                    json={"postcodes": to_fetch},
                    headers=HEADERS,
                    timeout=30,
                ).json()["result"]
                for r in lookup:
                    if r["result"]:
                        pc_cache[r["query"]] = [round(r["result"]["latitude"], 5), round(r["result"]["longitude"], 5)]
                pc_cache_path.write_text(json.dumps(pc_cache))
            except requests.RequestException as exc:
                print("postcodes.io lookup skipped (offline):", exc)
                existing = OUT / "schools.json"
                if existing.exists():
                    prev = {s["id"]: (s["lat"], s["lon"]) for s in json.loads(existing.read_text()).get("schools", [])}
                    for _, row in missing.iterrows():
                        if int(row.URN) in prev and pd.notna(row.Postcode):
                            pc_cache[row.Postcode] = list(prev[int(row.URN)])
                    if pc_cache:
                        pc_cache_path.write_text(json.dumps(pc_cache))
        for index, row in missing.iterrows():
            hit = pc_cache.get(row.Postcode)
            if hit:
                schools.loc[index, ["lat", "lon"]] = hit
    print("schools:", len(schools), "without coordinates:", schools.lat.isna().sum())
    schools = schools.dropna(subset=["lat"]).copy()
    spread_collisions(schools)
    la_code = pd.to_numeric(schools["LA (code)"], errors="coerce")
    est_num = pd.to_numeric(schools["EstablishmentNumber"], errors="coerce")
    valid_le = la_code.notna() & est_num.notna()
    schools.loc[valid_le, "laestab"] = (
        la_code.loc[valid_le].astype(int).astype(str).str.zfill(3)
        + est_num.loc[valid_le].astype(int).astype(str).str.zfill(4)
    )
    le_counts = schools["laestab"].value_counts()
    unique_le = schools[schools["laestab"].isin(le_counts[le_counts == 1].index)]
    urn_by_laestab = dict(zip(unique_le["laestab"], unique_le["URN"].astype(int).astype(str)))
    return schools, mainstream, urn_by_laestab


def remap_predecessor_urns(df, urn_by_laestab, active_urns, value_col=None, group_cols=()):
    """Map predecessor school_urn rows (e.g. pre-academy conversion) to current open URN via school_laestab."""
    if not urn_by_laestab or "school_laestab" not in df.columns:
        return df
    df = df.copy()
    urn = df["school_urn"].astype(str)
    laestab = df["school_laestab"].astype(str).str.replace(r"\.0$", "", regex=True)
    target = laestab.map(urn_by_laestab)
    needs = ~urn.isin(active_urns) & target.notna()
    if not needs.any():
        return df
    df.loc[needs, "school_urn"] = target.loc[needs]
    if value_col is not None:
        df["_has_val"] = number(df[value_col]).notna()
        df["_is_orig"] = ~needs
        df = df.sort_values(["_has_val", "_is_orig"], ascending=False)
        dedup_cols = list(group_cols) + ["school_urn"]
        df = df.drop_duplicates(subset=dedup_cols, keep="first").drop(columns=["_has_val", "_is_orig"])
    return df


def parse_inspection(row, oeif_date_column, legacy=None):
    info = {}
    if pd.notna(row.get("Inclusion")):
        areas = {code: row[col] for col, code in REPORT_CARD_AREAS.items() if pd.notna(row.get(col)) and row[col] in REPORT_CARD_SCALE}
        levels = sorted(REPORT_CARD_SCALE[v] for v in areas.values())
        sg = row.get("Safeguarding standards")
        sg_val = sg if pd.notna(sg) else None
        # Conservative median on ties (picks the worse middle grade when count is even).
        bucket = levels[len(levels) // 2] if levels else None
        has_weak = any(v >= 4 for v in levels) or (sg_val is not None and sg_val != "Met")
        info.update(
            kind="rc",
            date=iso(row["Inspection start date"]),
            areas=areas,
            sg=sg_val,
            bucket=bucket,
            flag=True if (has_weak and bucket is not None and bucket <= 3) else None,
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
            bucket = sub_levels[len(sub_levels) // 2] if sub_levels else None
            grade = None
        has_weak = any(v >= 3 for v in subs.values())
        info.update(
            kind="oeif",
            date=iso(row[oeif_date_column]),
            grade=grade,
            subs=subs,
            bucket=bucket,
            flag=True if (has_weak and bucket is not None and bucket <= 2) else None,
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
        info["ind_of"] = True
        records[int(row.URN)] = {k: v for k, v in info.items() if v not in (None, {}, False)}

    title = (RAW / "ofsted_latest.title.txt").read_text().strip() if (RAW / "ofsted_latest.title.txt").exists() else ""
    ind_title = (
        (RAW / "ofsted_independent_latest.title.txt").read_text().strip()
        if (RAW / "ofsted_independent_latest.title.txt").exists()
        else "Non-association independent schools: most recent inspections"
    )
    return records, title, ind_title


def load_offers(urn_by_laestab, active_urns):
    offers = pd.read_csv(latest_file("offers/AppsandOffers_*_SchoolLevel*.csv"), dtype=str, low_memory=False)
    offers = offers[offers.school_urn.str.isdigit().fillna(False)]
    numeric = [
        "total_number_places_offered",
        "times_put_as_1st_preference",
        "times_put_as_any_preferred_school",
        "number_1st_preference_offers",
        "offers_to_applicants_from_another_LA",
    ]
    for column in numeric:
        offers[column] = number(offers[column])
    years = sorted(offers.time_period.unique())[-3:]
    latest_year = years[-1]
    offers = offers[offers.time_period.isin(years)].copy()
    # Remap predecessor URNs via school_laestab only when the current URN isn't already present for that period/entry.
    existing_keys = set(zip(offers.school_urn, offers.entry_year, offers.time_period))
    laestab = offers["school_laestab"].astype(str).str.replace(r"\.0$", "", regex=True)
    target = laestab.map(urn_by_laestab)
    needs = ~offers.school_urn.isin(active_urns) & target.notna()
    remapped = 0
    for idx in offers.index[needs]:
        new_urn = target.at[idx]
        if (new_urn, offers.at[idx, "entry_year"], offers.at[idx, "time_period"]) not in existing_keys:
            offers.at[idx, "school_urn"] = new_urn
            remapped += 1
    if remapped:
        print("offers remapped via LAESTAB:", remapped, "rows")
    offers = offers.groupby(["school_urn", "school_phase", "entry_year", "time_period"], as_index=False)[numeric].sum()
    records = {}
    for (urn, phase, entry), group in offers.groupby(["school_urn", "school_phase", "entry_year"]):
        group = group.set_index("time_period")
        if latest_year not in group.index:
            continue
        row = group.loc[latest_year]
        places, first, offered_first = row.total_number_places_offered, row.times_put_as_1st_preference, row.number_1st_preference_offers
        xla_offers = row.offers_to_applicants_from_another_LA
        history = {}
        for year in years:
            if year in group.index and group.at[year, "times_put_as_1st_preference"] > 0:
                history[f"{year[:4]}"] = round(100 * group.at[year, "number_1st_preference_offers"] / group.at[year, "times_put_as_1st_preference"])
        records.setdefault(int(urn), []).append(compact({
            "entry": {"R": "Reception", "7": "Year 7", "9": "Year 9"}.get(entry, entry),
            "places": places,
            "first": first,
            "any": row.times_put_as_any_preferred_school,
            "pct": round(100 * offered_first / first) if first and first > 0 else None,
            "xla": round(100 * xla_offers / places) if places and places > 0 and pd.notna(xla_offers) else None,
            "hist": history,
        }))
    return records, f"{latest_year[:4]}"


def load_catchments(urns):
    with open(CATCHMENTS / "sources.csv", newline="") as handle:
        source_rows = list(csv.DictReader(handle))
    sources, source_index, latest_source_by_bp = [], {}, {}
    for row in source_rows:
        idx = len(sources)
        source_index[(row["borough"], row["phase"], row["year"])] = idx
        bp = (row["borough"], row["phase"])
        if bp not in latest_source_by_bp or row["year"] > sources[latest_source_by_bp[bp]]["y"]:
            latest_source_by_bp[bp] = idx
        sources.append(compact({"la": row["borough"], "ph": row["phase"], "y": row["year"], "date": row["offer_date"], "meas": row["measure"] or None, "title": row["title"], "url": row["url"]}))

    raw_entries, problems = {}, []
    for path in sorted(CATCHMENTS.glob("*.csv")):
        if path.name == "sources.csv":
            continue
        borough = next((b for b, _ in latest_source_by_bp if b.lower().replace(" ", "-") == path.stem), None)
        with open(path, newline="") as handle:
            for line, row in enumerate(csv.DictReader(handle), start=2):
                where = f"{path.name}:{line} {row['school']}"
                row_year = (row.get("year") or "").strip()
                src_idx = source_index.get((borough, row["phase"], row_year)) if row_year else None
                if src_idx is None:
                    src_idx = latest_source_by_bp.get((borough, row["phase"]))
                if src_idx is None:
                    problems.append(f"{where}: no source for {borough} {row['phase']} {row_year}")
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
                yr = row_year or sources[src_idx]["y"]
                bucket = raw_entries.setdefault((int(row["urn"]), phase_key), {})
                if yr in bucket:
                    problems.append(f"{where}: duplicate {row['phase']} {yr} row")
                bucket[yr] = compact({"st": row["status"], "r": rings, "nt": row["note"] or None, "src": src_idx})
    if problems:
        raise SystemExit("catchment data problems:\n" + "\n".join(problems))

    records = {}
    for (urn, phase_key), by_year in raw_entries.items():
        years = sorted(by_year.keys(), reverse=True)
        latest = dict(by_year[years[0]])
        if len(years) > 1:
            latest["hist"] = {y: compact({"st": by_year[y]["st"], "r": by_year[y].get("r")}) for y in years[1:]}
        records.setdefault(urn, {})[phase_key] = latest
    print("catchments:", sum(len(v) for v in records.values()), "entries for", len(records), "schools from", len(sources), "sources")
    return records, sources


def load_ks2(urn_by_laestab, active_urns):
    ks2 = pd.read_csv(RAW / "ks2.csv", dtype=str, low_memory=False)
    year = ks2.time_period.max()
    latest = ks2[ks2.time_period == year]
    total = latest[latest.breakdown == "Total"]
    rwm = remap_predecessor_urns(total[total.subject == "Reading, writing and maths"], urn_by_laestab, active_urns, "expected_standard_pupil_percent").set_index("school_urn")
    reading = remap_predecessor_urns(total[total.subject == "Reading"], urn_by_laestab, active_urns, "average_scaled_score").set_index("school_urn")
    maths = remap_predecessor_urns(total[total.subject == "Maths"], urn_by_laestab, active_urns, "average_scaled_score").set_index("school_urn")
    three_year = remap_predecessor_urns(latest[(latest.breakdown == "3 year average") & (latest.subject == "Reading, writing and maths")], urn_by_laestab, active_urns, "expected_standard_pupil_percent").set_index("school_urn")
    disadv = remap_predecessor_urns(latest[(latest.breakdown == "Disadvantaged") & (latest.subject == "Reading, writing and maths")], urn_by_laestab, active_urns, "expected_standard_pupil_percent").set_index("school_urn")
    non_disadv = remap_predecessor_urns(latest[(latest.breakdown == "Not known to be disadvantaged") & (latest.subject == "Reading, writing and maths")], urn_by_laestab, active_urns, "expected_standard_pupil_percent").set_index("school_urn")
    frame = pd.DataFrame(
        {
            "exp": number(rwm.expected_standard_pupil_percent),
            "high": number(rwm.higher_standard_pupil_percent),
            "read": number(reading.average_scaled_score),
            "maths": number(maths.average_scaled_score),
            "exp3": number(three_year.expected_standard_pupil_percent),
            "d_exp": number(disadv.expected_standard_pupil_percent),
            "nd_exp": number(non_disadv.expected_standard_pupil_percent),
        }
    )
    frame.index = frame.index.astype(int)
    return frame, f"{year[:4]}/{year[4:]}"


def load_ks4(urn_by_laestab, active_urns):
    ks4 = pd.read_csv(RAW / "ks4.csv", dtype=str, low_memory=False)
    ks4 = ks4[ks4.establishment_type_group != "Independent schools"]
    year = ks4.time_period.max()
    total = ks4[ks4.breakdown == "Total"]
    latest = remap_predecessor_urns(total[total.time_period == year], urn_by_laestab, active_urns, "attainment8_average").set_index("school_urn")

    # Latest Progress 8 (2023/24 is the last published year while P8 is paused for 2024/25–2025/26).
    total_p8 = total.assign(_p8=number(total.progress8_average))
    p8_years = sorted(total_p8.loc[total_p8._p8.notna(), "time_period"].unique())
    p8_year = p8_years[-1] if p8_years else None
    p8_df = remap_predecessor_urns(total_p8[total_p8.time_period == p8_year], urn_by_laestab, active_urns, "progress8_average") if p8_year else None
    p8_series = p8_df.set_index("school_urn")._p8 if p8_df is not None else pd.Series(dtype=float)

    # Disadvantaged vs non-disadvantaged Attainment 8 for latest year.
    dis_latest = ks4[(ks4.time_period == year) & (ks4.breakdown_topic == "Disadvantage status")]
    d_att8 = number(remap_predecessor_urns(dis_latest[dis_latest.breakdown == "Disadvantaged"], urn_by_laestab, active_urns, "attainment8_average").set_index("school_urn").attainment8_average)
    nd_att8 = number(remap_predecessor_urns(dis_latest[dis_latest.breakdown == "Not known to be disadvantaged"], urn_by_laestab, active_urns, "attainment8_average").set_index("school_urn").attainment8_average)

    # Earlier years' Attainment 8 for trajectory context.
    prev_years = sorted(y for y in total.time_period.unique() if y < year)[-2:]
    prev_att8 = {
        f"{y[:4]}/{y[4:]}": number(remap_predecessor_urns(total[total.time_period == y], urn_by_laestab, active_urns, "attainment8_average").set_index("school_urn").attainment8_average)
        for y in prev_years
    }

    frame = pd.DataFrame(
        {
            "att8": number(latest.attainment8_average),
            "em5": number(latest.engmath_95_percent),
            "em4": number(latest.engmath_94_percent),
            "em7": number(latest.engmath_97_percent),
            "ebacc": number(latest.attainment8ebacc_average),
            "n": number(latest.pupil_count),
            "p8": p8_series,
            "d_att8": d_att8,
            "nd_att8": nd_att8,
        }
    )
    frame.index = frame.index.astype(int)
    hist = {}
    for label, series in prev_att8.items():
        for urn, val in series.dropna().items():
            hist.setdefault(int(urn), {})[label] = round(float(val), 1)
    version = latest.version.iloc[0].lower()
    p8_label = f"{p8_year[:4]}/{p8_year[4:]}" if p8_year else None
    return frame, f"{year[:4]}/{year[4:]} ({version})", p8_label, hist


def load_ks5(urn_by_laestab, active_urns):
    ks5 = pd.read_csv(RAW / "ks5.csv", dtype=str, low_memory=False)
    year = ks5.time_period.max()
    latest = ks5[(ks5.time_period == year) & (ks5.disadvantage_status == "Total")]
    alevel = remap_predecessor_urns(latest[latest.exam_cohort == "A level"], urn_by_laestab, active_urns, "aps_per_entry").set_index("school_urn")
    voc = remap_predecessor_urns(latest[latest.exam_cohort == "Applied general"], urn_by_laestab, active_urns, "aps_per_entry").set_index("school_urn")
    suppressed = ["z", "c", "x", "u", "NE", "NP", "SUPP", "NA"]
    frame = pd.DataFrame(
        {
            "aps": number(alevel.aps_per_entry),
            "grade": alevel.aps_per_entry_grade.where(~alevel.aps_per_entry_grade.isin(suppressed)),
            "n": number(alevel.end1618_student_count),
            "va": alevel.progress_banding.where(~alevel.progress_banding.isin(suppressed)),
            "best3": alevel.best_three_alevels_grade.where(~alevel.best_three_alevels_grade.isin(suppressed)),
            "aab": number(alevel.aab_percent),
            "ret": number(alevel.retained_2nd_year_percent),
            "voc_aps": number(voc.aps_per_entry),
            "voc_g": voc.aps_per_entry_grade.where(~voc.aps_per_entry_grade.isin(suppressed)),
            "voc_n": number(voc.end1618_student_count),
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

    cache_path = RAW / "commons_meta.json"
    meta = json.loads(cache_path.read_text()) if cache_path.exists() else {}
    titles = sorted({e["image"] for e in wikidata.values() if "image" in e and e["image"] not in meta})
    if titles:
        try:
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
                    timeout=30,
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
            cache_path.write_text(json.dumps(meta, ensure_ascii=False))
        except requests.RequestException as exc:
            print("commons fetch skipped (offline):", exc)
            existing = OUT / "schools.json"
            if existing.exists():
                prev = {s["id"]: s for s in json.loads(existing.read_text()).get("schools", [])}
                for urn, entry in wikidata.items():
                    if "image" in entry and urn in prev and "photo" in prev[urn]:
                        meta[entry["image"]] = prev[urn]["photo"]
                if meta:
                    cache_path.write_text(json.dumps(meta, ensure_ascii=False))
    photos = {}
    for urn, entry in wikidata.items():
        record = {}
        if entry.get("image") in meta and meta[entry["image"]].get("src"):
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


def percentile_rank(values):
    """Within-London percentile (1..99, 99 = top 1%)."""
    n = len(values)
    if n == 0:
        return pd.Series(dtype=int)
    ranked = (values.rank(method="average", ascending=True) - 0.5) / n * 100
    return ranked.round().clip(1, 99).astype(int)


def build_stations():
    src = RAW / "tfl_stations.json"
    if not src.exists():
        return
    raw = json.loads(src.read_text())
    suffix_re = re.compile(r"\s+(?:Underground|DLR|Rail|Overground)\s+Station$|\s+Tram\s+Stop$|\s+Station$", re.I)
    merged = []
    for sp in raw:
        lat, lon = float(sp["lat"]), float(sp["lon"])
        # Keep Greater London and immediate TfL border stations (exclude far outer Berkshire/Bucks).
        if not (51.24 <= lat <= 51.72 and -0.58 <= lon <= 0.36):
            continue
        name = suffix_re.sub("", sp["name"]).strip()
        hit = None
        for existing in merged:
            if existing["n"].lower() == name.lower() and abs(existing["lat"] - lat) < 0.0025 and abs(existing["lon"] - lon) < 0.004:
                hit = existing
                break
        if hit:
            n_pts = hit["_c"] + 1
            hit["lat"] = (hit["lat"] * hit["_c"] + lat) / n_pts
            hit["lon"] = (hit["lon"] * hit["_c"] + lon) / n_pts
            hit["_c"] = n_pts
            hit["m"] = sorted(set(hit["m"]) | set(sp["modes"]))
            hit["l"] = sorted(set(hit["l"]) | set(sp["lines"]))
        else:
            merged.append({"n": name, "lat": lat, "lon": lon, "m": sorted(sp["modes"]), "l": sorted(sp["lines"]), "_c": 1})
    out = [
        {"n": s["n"], "lat": round(s["lat"], 5), "lon": round(s["lon"], 5), "m": s["m"], "l": s["l"]}
        for s in sorted(merged, key=lambda x: x["n"])
    ]
    (OUT / "stations.json").write_text(json.dumps(out, ensure_ascii=False, separators=(",", ":")))
    print("wrote", OUT / "stations.json", (OUT / "stations.json").stat().st_size // 1024, "KB,", len(out), "stations")


def main():
    schools, mainstream, urn_by_laestab = load_schools()
    urns = set(schools.URN.astype(int))
    active_urns = {str(u) for u in urns}
    london_mainstream = urns & mainstream
    ofsted, ofsted_title, ofsted_ind_title = load_ofsted()
    ks2, ks2_year = load_ks2(urn_by_laestab, active_urns)
    ks4, ks4_year, ks4_p8_year, ks4_hist = load_ks4(urn_by_laestab, active_urns)
    ks5, ks5_year = load_ks5(urn_by_laestab, active_urns)
    offers, offers_year = load_offers(urn_by_laestab, active_urns)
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
    ks2_main = london_ks2.exp[london_ks2.index.isin(london_mainstream)].dropna()
    ks4_main = london_ks4.att8[london_ks4.index.isin(london_mainstream)].dropna()
    ks5_main = london_ks5.aps[london_ks5.index.isin(london_mainstream)].dropna()
    ks2_quintile, ks2_pct = quintile_rank(ks2_main), percentile_rank(ks2_main)
    ks4_quintile, ks4_pct = quintile_rank(ks4_main), percentile_rank(ks4_main)
    ks5_quintile, ks5_pct = quintile_rank(ks5_main), percentile_rank(ks5_main)

    records = []
    for _, row in schools.iterrows():
        urn = int(row.URN)
        phase = phase_label(row)
        address = ", ".join(str(p) for p in [row.Street, row.Locality, row.Address3, row.Town] if pd.notna(p) and str(p).strip())
        head = " ".join(str(p) for p in [row["HeadTitle (name)"], row.HeadFirstName, row.HeadLastName] if pd.notna(p) and p != "Not applicable")
        website = row.SchoolWebsite if pd.notna(row.SchoolWebsite) else None
        if website and not website.lower().startswith("http"):
            website = "https://" + website
        rp_raw = row.get("TypeOfResourcedProvision (name)")
        rp = rp_raw if pd.notna(rp_raw) and rp_raw != "Not applicable" else None
        sen_codes = []
        for col in SEN_COLS:
            val = row.get(col)
            if pd.notna(val) and str(val).strip() and not str(val).startswith("Not Applicable"):
                code = str(val).split(" - ")[0].strip()
                if code and code != "OTH" and code not in sen_codes:
                    sen_codes.append(code)
        open_iso = iso(row.get("OpenDate"))
        open_year = int(open_iso[:4]) if open_iso else None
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
            "nur": row.get("NurseryProvision (name)") == "Has Nursery Classes" or phase == "Nursery",
            "rp": rp,
            "sen": sen_codes or None,
            "brd": row.get("Boarders (name)") in ("Boarding school", "College / FE residential accommodation"),
            "open": open_year if (open_year and open_year >= 2010) else None,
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
                record["k2"]["p"] = int(ks2_pct[urn])
        if not row.independent and urn in london_ks4.index and london_ks4.loc[urn, ["att8", "em5"]].notna().any():
            k4_rec = compact(london_ks4.loc[urn].to_dict())
            if urn in ks4_quintile.index:
                k4_rec["q"] = int(ks4_quintile[urn])
                k4_rec["p"] = int(ks4_pct[urn])
            if urn in ks4_hist:
                k4_rec["hist"] = ks4_hist[urn]
            record["k4"] = k4_rec
        if urn in london_ks5.index and london_ks5.loc[urn, ["aps", "voc_aps"]].notna().any():
            record["k5"] = compact(london_ks5.loc[urn].to_dict())
            if urn in ks5_quintile.index:
                record["k5"]["q"] = int(ks5_quintile[urn])
                record["k5"]["p"] = int(ks5_pct[urn])
        if urn in photos:
            record.update(photos[urn])
        records.append(compact(record))

    meta = {
        "built": date.today().isoformat(),
        "gias": Path(latest_file("edubasealldata*.csv")).stem.removeprefix("edubasealldata"),
        "ofsted": ofsted_title,
        "ks2": {"year": ks2_year, "bench": benchmarks(ks2, ["exp", "high", "read", "maths"])},
        "ks4": {"year": ks4_year, "p8_year": ks4_p8_year, "bench": benchmarks(ks4, ["att8", "em5", "em4", "em7", "ebacc", "p8"])},
        "ks5": {"year": ks5_year, "bench": benchmarks(ks5, ["aps", "aab", "ret", "voc_aps"])},
        "offers": offers_year,
        "catchment_sources": catchment_sources,
        "independent_ofsted": ofsted_ind_title,
    }
    OUT.mkdir(parents=True, exist_ok=True)
    with open(OUT / "schools.json", "w") as handle:
        handle.write('{"meta":' + json.dumps(meta, ensure_ascii=False, separators=(",", ":")) + ',"schools":[\n')
        handle.write(",\n".join(json.dumps(r, ensure_ascii=False, separators=(",", ":")) for r in records))
        handle.write("\n]}\n")
    shutil.copy(RAW / "london_boroughs.geojson", OUT / "boroughs.geojson")
    build_stations()
    print("wrote", OUT / "schools.json", (OUT / "schools.json").stat().st_size // 1024, "KB,", len(records), "schools")
    print(json.dumps(meta, indent=1))


if __name__ == "__main__":
    main()
