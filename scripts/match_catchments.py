"""Fill the urn column of a borough catchment CSV by matching school names against GIAS.

Usage: match_catchments.py <raw_dir> <borough.csv> [--write] [--accept]
Prints each match with a score. Rows scoring below the threshold are left blank for a hand fix,
unless --accept is given after reviewing them.
"""
import csv
import re
import sys
from difflib import SequenceMatcher
from pathlib import Path

import pandas as pd

RAW = Path(sys.argv[1])
CATCHMENT_FILE = Path(sys.argv[2])
WRITE = "--write" in sys.argv
ACCEPT = "--accept" in sys.argv
THRESHOLD = 0.72
DROP = {"school", "schools", "primary", "the", "and", "nursery", "academy", "voluntary", "aided", "community", "of", "a"}


def normalise(name):
    text = name.lower().replace("&", " and ").replace("’", "'").replace("'", "")
    text = re.sub(r"\bst\b\.?", "saint", text)
    text = re.sub(r"church of england|\bc\s?of\s?e\b|\bcofe\b|\bce\b", " ce ", text)
    text = re.sub(r"\broman catholic\b|\brc\b", " catholic ", text)
    text = re.sub(r"\binfants\b", "infant", text)
    text = re.sub(r"\bjuniors\b", "junior", text)
    text = re.sub(r"[^a-z0-9 ]", " ", text)
    return [token for token in text.split() if token not in DROP]


def score(source_tokens, candidate_tokens):
    a, b = set(source_tokens), set(candidate_tokens)
    if not a or not b:
        return 0.0
    overlap = len(a & b) / len(a | b)
    ratio = SequenceMatcher(None, " ".join(source_tokens), " ".join(candidate_tokens)).ratio()
    return round(0.5 * overlap + 0.5 * ratio, 3)


def main():
    gias_path = sorted(RAW.glob("edubaseallstatefunded*.csv"))[-1]
    gias = pd.read_csv(gias_path, encoding="latin-1", low_memory=False)
    gias = gias[gias["GOR (name)"] == "London"]
    slug = CATCHMENT_FILE.stem
    borough = gias[gias["LA (name)"].str.lower().str.replace(" ", "-") == slug]
    if borough.empty:
        sys.exit(f"no GIAS LA matches slug {slug!r}")

    pools = {
        "primary": borough[borough.StatutoryLowAge <= 5],
        "secondary": borough[(borough.StatutoryLowAge <= 11) & (borough.StatutoryHighAge >= 12)],
    }
    london_pools = {
        "primary": gias[gias.StatutoryLowAge <= 5],
        "secondary": gias[(gias.StatutoryLowAge <= 11) & (gias.StatutoryHighAge >= 12)],
    }

    with open(CATCHMENT_FILE, newline="") as handle:
        rows = list(csv.DictReader(handle))
        fieldnames = list(rows[0].keys())

    used = {}
    for row in rows:
        if row["urn"]:
            used.setdefault((row["phase"], row["urn"]), []).append(row["school"])
            continue
        source_tokens = normalise(row["school"])
        best = []
        for pool in (pools[row["phase"]], london_pools[row["phase"]]):
            best = sorted(
                ((score(source_tokens, normalise(name)), int(urn), name, la) for urn, name, la in pool[["URN", "EstablishmentName", "LA (name)"]].itertuples(index=False)),
                reverse=True,
            )[:2]
            if best and best[0][0] >= THRESHOLD:
                break
        top = best[0]
        runner_up = f" | next {best[1][0]} {best[1][2]}" if len(best) > 1 else ""
        flag = "OK " if top[0] >= THRESHOLD else "?? "
        outside = f" [{top[3]}]" if top[3] != borough["LA (name)"].iloc[0] else ""
        print(f"{flag}{row['phase'][:3]} {row['school']!r} -> {top[1]} {top[2]!r}{outside} ({top[0]}){runner_up}")
        if top[0] >= THRESHOLD or ACCEPT:
            row["urn"] = str(top[1])
            used.setdefault((row["phase"], row["urn"]), []).append(row["school"])

    for (phase, urn), names in used.items():
        if len(names) > 1:
            print(f"DUPLICATE {phase} {urn}: {names}")

    if WRITE:
        with open(CATCHMENT_FILE, "w", newline="") as handle:
            writer = csv.DictWriter(handle, fieldnames=fieldnames, lineterminator="\n")
            writer.writeheader()
            writer.writerows(rows)
        print("wrote", CATCHMENT_FILE)


if __name__ == "__main__":
    main()
