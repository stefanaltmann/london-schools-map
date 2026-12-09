# Project: London schools map

---

## What This Project Is

An interactive web map of every open school in the 33 London boroughs: 2,560 state-funded plus 512 independent (419 mainstream, 93 independent/non-maintained special). Hover for a summary; click for a card with address, contacts, inspection outcome, KS2/GCSE/A level results versus London and England state-school medians, 2026 admissions (first-choice offer rates), and a photo where one exists. Built for personal use and to share with friends.

---

## Goal / Deliverable

A static site (`site/`), live at https://stefanaltmann.github.io/london-schools-map/ (repo: github.com/stefanaltmann/london-schools-map, public). Refresh by re-running the two scripts and pushing; `.github/workflows/pages.yml` redeploys on changes under `site/`.

---

## Tech Stack

- Language: Python 3.12 (conda env `london-schools-map`) for data; plain HTML/CSS/JS for the site
- Key tools: pandas, pyproj, requests; Leaflet 1.9.4 + MapLibre GL 5.24.1 via `@maplibre/maplibre-gl-leaflet`
- Basemap: OpenFreeMap vector tiles (`positron` / `dark` styles). No API key needed. CARTO raster tiles now need a key, so they were dropped.
- Data sources (all fetched by `scripts/fetch_data.py`):
  - GIAS (Get Information About Schools): full establishment CSV plus the "open state-funded schools" list, which defines the school set. Downloads go through a form POST, see `fetch_gias.py`.
  - Ofsted management information, "latest inspections" CSV (newest month), plus the 31 Aug 2024 file for schools last graded before Sept 2019 (their grade isn't in current files)
  - Ofsted non-association independent schools MI: "most recent inspections data" CSV (newest). ISI-inspected independents have no grades in any open dataset.
  - DfE "Primary and secondary school applications and offers": school-level supporting file (last 3 entry years), found via the release page's `api/releases/{id}/files` zip
  - Explore Education Statistics public API (`api.education.gov.uk/statistics/v1/data-sets/{id}/csv`): KS2, KS4 and 16 to 18 school-level data. Dataset IDs are in `fetch_data.py`.
  - Wikidata (P2253 = DfE URN, P18 = image) and the Commons API for photo thumbnails and credits
  - ONS borough boundaries (LAD May 2026 BGC)
  - Browser-side: postcodes.io for postcode search

---

## Key Files / Structure

```
london-schools-map/
├── scripts/
│   ├── fetch_gias.py     # GIAS form-download helper (tag arg selects the extract)
│   ├── fetch_data.py     # downloads every raw input into data/raw/
│   └── build_data.py     # joins everything -> site/data/schools.json + boroughs.geojson
├── data/raw/             # ~500 MB of downloads, not for git
└── site/                 # the deployable static site
    ├── index.html, style.css, app.js
    └── data/schools.json (~1.5 MB), data/boroughs.geojson
```

Refresh: `conda run -n london-schools-map python -I scripts/fetch_data.py data/raw && conda run -n london-schools-map python -I scripts/build_data.py data/raw site/data`
Preview: `cd site && python3 -m http.server 8765` then open http://127.0.0.1:8765

---

## Current Status

- Status: live on GitHub Pages since 2026-12-09; tested on desktop and at 390px width, light and dark modes
- Last worked on: 2026-12-09
- Catchments (2026 entry, Reception + Year 7) live for 29 boroughs. Both phases: Barking and Dagenham, Barnet, Brent, Bromley, Camden, Croydon, Ealing, Enfield, Hackney, Hammersmith and Fulham, Haringey, Harrow, Havering, Hillingdon, Hounslow, Islington, Kensington and Chelsea, Lambeth, Lewisham, Merton, Newham, Redbridge, Sutton, Waltham Forest, Wandsworth, Westminster. Reception only: Southwark (community schools only), Kingston. Year 7 only: Richmond. Lewisham covers community schools only.
- No 2026 school-level data found: Bexley, Tower Hamlets, Greenwich (interactive map only), City of London, Southwark Year 7 (its brochure has none), Kingston Year 7, Richmond Reception.
- Getting files: Chrome blocks a second script-triggered download per site, but navigating the tab straight to a document URL still downloads it. Several councils (RBKC, Westminster, Camden, H&F) publish the previous year's results inside the next year's admissions brochure, often one box per school; `pdfplumber` crops of the "How places were offered" box extract them.
- Next step: re-check the missing boroughs next year; optional mobile check of the catchment card
- Decided: no photo scraping; Commons photos plus school website and Street View links are enough

---

## Constraints & Gotchas

- Repo-local git `user.email` is the GitHub noreply address, which keeps the personal email out of public commits. Keep it that way.
- A claude.ai artifact can't host this: its CSP blocks remote tiles, remote images and fetch to postcodes.io
- Ofsted's new report cards (Nov 2025 onward) have no overall grade. The map colours them by their median area grade. Inspections from Sept 2024 to Nov 2025 have "Not judged" overall and are coloured by their median sub-grade. Legacy grade 3 (RI) shares a colour bucket with "Needs attention".
- A level (16 to 18): the Nov 2026 "16 to 19 performance" release has 2025/26 only at national/regional/LA level; the school-level dataset still ends at 2024/25. Re-run fetch when DfE adds 2025/26 school-level data.
- Catchments: `data/catchments/<borough>.csv` + `sources.csv`, hand-transcribed from borough allocation PDFs (format in `data/catchments/README.md`). `scripts/pdf_text.py` dumps PDF text/tables; `scripts/match_catchments.py <raw> <csv> [--write] [--accept]` fills URNs (review every `??` line). Raw PDFs go in `data/raw/catchments/<borough>/`. Some council sites (Camden) 403 scripted downloads: ask the user to download, don't work around it.
- KS4 2025/26 is provisional, and Progress 8 isn't published for 2024/25 or 2025/26. KS2 2025/26 school-level data wasn't out as of Dec 2026 (latest is 2024/25), and KS2 has no progress measure.
- Benchmarks (medians) and quintile ranks use mainstream state schools only (no special schools, AP or independents)
- Independents: KS4 hidden on purpose (IGCSEs are excluded from DfE measures, so A8 understates). A level shown. No admissions data (not in the coordinated round).
- Admissions: older years list multi-site schools once per site, so rows are summed per URN, phase, entry year and year. `pct` = 1st-preference offers / 1st-preference applications.
- One London school sits outside London: Bowden House, a Tower Hamlets special school in Seaford, East Sussex
- Photos: 336 of 3,072 schools have a Commons image (mostly secondaries and larger independents); every card has a Street View link
- GIAS CSVs are latin-1; the newer Ofsted MI is utf-8-sig, the 2024 one cp1252
