# Catchment data ("last distance offered")

London has no central dataset of how far away each school offered its last place. Each borough publishes its own allocation report (usually a PDF) after national offer day. These files transcribe them.

## `sources.csv`

One row per borough and phase: `borough` (GIAS "LA (name)"), `phase` (`primary` = Reception entry, `secondary` = Year 7 entry), `year` (entry year), `offer_date`, `measure` (`straight line`, `walking`, or blank if the document doesn't say), `title`, `url`.

## `<borough>.csv`

One row per school:

| column | meaning |
|---|---|
| `phase` | `primary` or `secondary` |
| `school` | name as printed in the source |
| `urn` | DfE URN (filled by `scripts/match_catchments.py`, then checked by hand) |
| `status` | `all`: every applicant was offered a place there or at a higher preference. `dist`: places went by distance; see `rings`. `crit`: places ran out before distance was reached, or no distance is published; see `note` |
| `rings` | Furthest distances offered in metres, `label:metres` joined by `\|`. Blank label for a single distance, e.g. `429` or `Band A:2659\|Band B:1848` |
| `note` | Short context (priority areas, banding, faith places, measuring point) |

Distances are as published, usually on national offer day, before waiting-list movement.
