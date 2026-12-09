# London schools map

An interactive map of every open school in the 33 London boroughs: 2,560 state-funded and 512 independent.

Hover over a school for a summary. Click it for address and contacts, the latest Ofsted or ISI inspection, KS2, GCSE and A level results compared with London and England medians, and September 2026 admissions (how many families put the school first, and how many of them got in). Search by name or postcode, and filter by type, borough, sector, ages, gender, faith, sixth form or selective admissions.

## Data

All school data is public:

- School details: [Get Information About Schools](https://get-information-schools.service.gov.uk/) (DfE)
- Inspections: Ofsted management information for [state-funded](https://www.gov.uk/government/statistical-data-sets/monthly-management-information-ofsteds-school-inspections-outcomes) and [non-association independent](https://www.gov.uk/government/statistical-data-sets/non-association-independent-schools-inspections-and-outcomes-management-information) schools
- Exam results and admissions: DfE via [Explore education statistics](https://explore-education-statistics.service.gov.uk/)
- Photos: Wikimedia Commons via Wikidata, credited on each card
- Borough boundaries: ONS. Basemap: [OpenFreeMap](https://openfreemap.org), © OpenMapTiles, © OpenStreetMap contributors. Postcode search: [postcodes.io](https://postcodes.io)

Contains public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/).

Things to keep in mind when reading the map:

- Ofsted report cards (from November 2025) have no overall grade, so on the map they are coloured by their middle area grade. Each school's card shows the full breakdown.
- Independent schools' GCSE scores are left out because IGCSEs don't count in DfE measures.
- Raw results reflect intake as well as teaching.

## Refreshing the data

Python 3.12 with pandas, numpy, requests and pyproj:

```sh
python scripts/fetch_data.py data/raw      # downloads ~500 MB of source files
python scripts/build_data.py data/raw site/data
```

`site/` is a static site; pushing changes under it to `main` redeploys GitHub Pages.
