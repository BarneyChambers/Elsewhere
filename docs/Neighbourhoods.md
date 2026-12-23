# Neighbourhoods without labels

Which details make a district recognisable before you can read a single sign?

Each image covers **about 403 × 256 metres** at zoom 17.8. Labels and points of interest are off. The examples were selected to show clear forms, then revisited with the same camera after the street changes. Roof colours reflect materials. The street edges, extensions and gardens are part of the generated map.

| Street fronts | Entrances and plots |
| :-- | :-- |
| ![Attached narrow buildings lining parallel streets](images/homes-rows.webp)<br>**Brick terraces** · Repeated narrow fronts, with small extensions into the back garden.<br>`Audit-138bdcf2` · 104, 3916 | ![Houses with narrow projecting central entrances](images/homes-villas.webp)<br>**Villas** · A narrow entrance bay projects in front of the wider house.<br>`Survey-a4d32b22` · 242, -407 |
| ![Compact homes with asymmetrical rear wings](images/homes-stone.webp)<br>**Stone houses** · Compact rooms extend on either side of the rear wall, forming short L shapes.<br>`Audit-20f2b1f8` · -116080.44, 285968.96 | ![Simple rectangular buildings in varied orientations](images/homes-timber.webp)<br>**Timber houses** · Simple gables, shallow rectangular plans and space between side walls.<br>`Unbound` · 363, -407 |
| ![U-shaped buildings with deep interior spaces](images/homes-courts.webp)<br>**Courtyard houses** · Pairs of long wings leave an open court behind a single street wall.<br>`Audit-ce088572` · 3180, -3744 | ![Wide front porches edging narrower houses](images/homes-verandas.webp)<br>**Veranda houses** · A continuous shallow porch faces the street. The side walls step in behind it.<br>`Audit-b746f504` · -135891.56, 331090.53 |

The seed and two coordinates below each picture let you revisit these areas. They are game metres, with east first and south second. [The source for these views](https://github.com/BarneyChambers/Elsewhere/tree/ddb3fc89d6187e45e5d01df740882cb6ae551ef7) contains all six plans. They are tendencies within a region. New developments can mix in other styles. A single rectangular building might belong to several traditions.

[Regional construction](../src/architecture.js) uses climate, elevation and regional practice. A change of language alone leaves the house plan intact. [The housing audit](../tools/housing-audit.mjs) checks wall and roof combinations, simple footprints, courtyard orientation, door positions and tenants. It also compares the full features with the compact map representation.

## Streets at the landing

When a shoreline cuts every housing block off from the waterfront, the [harbour planner](../src/harbour-blocks.js) tries a second layout around the surviving high street. It measures the two verges, the slope, both representations of the waterline and the railway reservation before subdividing the land. If a school approach is the only public path left, the planner reserves its grounds and walk first. In Österyd the new streets turn around the existing school, preserving its entrance within a centimetre. A narrow inlet can cut into a schoolyard or a home even when all four corners clear the water. The lot check samples each edge before committing the plot.

The [service lane check](../src/harbour-access.js) can open a short section of an ordinary paved path to reach an inhabited side street. It leaves restricted paths, piers and pedestrian promenades separate. If no safe layout fits, the earlier plan remains.

Run `node tools/neighbourhood-review.mjs` to repeat the destination search. The 23 December review reached 188 of 188 selected entrances, including 160 businesses with addresses and opening hours, 7 schools and 21 parks. The previous map reached 175 of 180. The search reranks when a new street adds shops, so these totals describe the destinations on each map. The [school](../tests/school-frontages.test.js), [park](../tests/concave-parks.test.js) and [harbour](../tests/harbour-blocks.test.js) cases also check specific sites and dry approaches.

## How streets meet

Two lanes arriving on opposite sides of a street can share one crossing if their angles, setbacks and remaining plots allow it. Keeping some staggered junctions prevents an old centre from turning into a uniform grid. The neighbourhood chooses these alignments independently of which map tiles have already loaded.

The numbers compare the same 1.6 km squares in the [original street survey](street-form.csv) with [the new street generator](https://github.com/BarneyChambers/Elsewhere/tree/8e9071e1a8e483b44c27c2b62b68cc5ab5041ecd). The measurements come from the exported OSM files. Four-arm share includes junctions with more than four approaches. The lengths use complete street spans between junctions in the sample.

| Seed | Four or more arms (%) | Dead ends per km² | Median length (m) | Under 30 m (%) |
| :-- | --: | --: | --: | --: |
| `Halcyon` | 3.41 → 10.93 | 8.98 → 10.16 | 80.77 → 83.62 | 16.44 → 12.18 |
| `barney` | 4.58 → 9.21 | 6.64 → 6.64 | 89.78 → 94.4 | 11.98 → 9.97 |
| `Survey-6fa9cce3` | 3.69 → 12.32 | 3.91 → 3.12 | 88.36 → 97.33 | 14.75 → 10.92 |
| `Survey-00af9e7b` | 2.4 → 8.47 | 8.59 → 7.42 | 85.07 → 88.24 | 17.06 → 13.76 |
| `Survey-10d7022a` | 2.38 → 10.48 | 0.78 → 0.78 | 90.23 → 99.18 | 12.08 → 7.85 |
| `Survey-22e0779f` | 2.8 → 10.34 | 8.2 → 7.42 | 82.47 → 89.38 | 12.81 → 9.7 |
| `Caldera` | 1.75 → 9.81 | 5.08 → 4.69 | 82.45 → 86.23 | 13.89 → 10.88 |
| `Solace` | 4.74 → 8.85 | 13.67 → 13.67 | 86.23 → 89.9 | 11.54 → 8.77 |
| `Alpine` | 2.52 → 12.29 | 8.98 → 8.98 | 77.36 → 84.69 | 15.56 → 10.87 |
| `Tango` | 7.54 → 10.88 | 5.47 → 5.47 | 96.61 → 97.67 | 12.63 → 10.75 |
| `Orion` | 1.17 → 11.69 | 5.08 → 5.08 | 73.97 → 78.97 | 18.14 → 12.05 |
| `Wintersea` | 47.29 → 47.29 | 0 → 0 | 119.08 → 119.08 | 2.96 → 2.96 |

Across the first eleven centres the median four-arm share rose from **2.8% to 10.48%**. The median density of dead ends stayed at **6.64 per km²** and the share of short stretches fell from **13.89% to 10.87%**. Wintersea kept its planned grid. The result still falls below the 17.86–23.60% four-arm share in the four urban Luxembourg examples. Those places are a limited comparison and other cities can have very different street patterns.

To repeat the street counts, run `python tools/density-audit.py` with the dependencies in [Validation](Validation.md). [Crossing tests](../tests/historic-junctions.test.js) also check that the new junctions have distinct arms and that the grid keeps its previous structure.

## Replaying the twelve centres

Run `python -B tools/street-continuity.py` in the atlas checkout. Python 3.10 or newer and Node are sufficient. It exports the original 2.2 km windows around [0, −165], reads shared OSM node references and counts the inner 1.6 km using [the original span measure](../tests/street_form.py). It prints the before and after counts as JSON. The [baseline](street-form.csv) remains unchanged.

The 18 December 2026 replay found longer median spans, more four-arm junctions and fewer short connectors in all eleven low-continuity centres than at `293f948`. Nine also held or reduced the density of dead ends. Halcyon and Tango acquired more dead ends, so the check excludes them from its nine improvements. Across those eleven centres, median dead-end density rose from 6.64 to 7.03 per km². Median four-arm share rose from 2.80% to 10.48%, median span increased from 85.07 to 89.38 m and the share under 30 m fell from 13.89% to 9.98%. Wintersea retained its grid.

| Centre | Four or more arms (%) | Dead ends per km² | Median length (m) | Under 30 m (%) | Complete spans |
| :-- | --: | --: | --: | --: | --: |
| `Halcyon` | 10.93 | 10.16 | 83.62 | 12.18 | 427 |
| `barney` | 9.21 | 6.64 | 94.40 | 9.97 | 321 |
| `Survey-6fa9cce3` | 12.44 | 3.91 | 98.07 | 9.97 | 291 |
| `Survey-00af9e7b` | 8.66 | 7.03 | 88.68 | 12.42 | 322 |
| `Survey-10d7022a` | 10.48 | 0.78 | 99.18 | 7.85 | 331 |
| `Survey-22e0779f` | 10.34 | 7.42 | 89.38 | 9.70 | 371 |
| `Caldera` | 9.81 | 5.08 | 87.54 | 10.32 | 378 |
| `Solace` | 8.89 | 13.28 | 90.03 | 8.47 | 307 |
| `Alpine` | 12.41 | 8.98 | 84.75 | 9.98 | 411 |
| `Tango` | 10.66 | 7.03 | 97.67 | 10.95 | 283 |
| `Orion` | 11.73 | 5.08 | 79.30 | 11.62 | 439 |
| `Wintersea` | 47.29 | 0.00 | 119.08 | 2.96 | 203 |

Run [the driving replay](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tools/through-streets.mjs) with `node tools/through-streets.mjs` in Elsewhere 3D. For each seed it selects the nearest suitable aligned pair of historic side streets, falling back to a through avenue where no pair qualifies. It then routes 12 m each side of the shared junction and drives both ways with the normal car hull and navigator. The first replay checked 24 traversals, ten historic alignments and 2,320 positions. Moving traffic is outside this static clearance check.
