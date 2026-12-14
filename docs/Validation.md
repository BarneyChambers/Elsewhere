# How we test a fictional world

[Street ends and reachability](Fairport.md) · [Hillside streets in Longdale](Frontage.md) · [Frontage plots and access](V2-parcels.md) · [Bridge approaches](Bridge-approaches.md) · [Civil aviation surveys](Aviation.md#reproduce-the-survey)

[Generator and OSM conventions](OSM-and-generation.md) · [Visual comparisons](reviews/) · [Performance](Performance.md) · [Mapnik rendering](../carto/)

Three checks answer different questions. A route test asks whether a person can reach a building. A data check asks whether mapping tools can read the result. A visual comparison asks whether the important features still make sense when the camera moves away.

## Passenger airports

[Airport samples and route checks](Aviation.md#passenger-airports-in-500-worlds) cover 4,529 sites in the design survey. The offline tests in `tests/aviation.cjs` exercise 17 tours. Three start at two-hall airports. They check both search entries, the selected hall after a change, exact walking and driving destinations, returns to search and the length of each transfer after switching modes.

## Reference district

The following snapshot records [**Elsewhere 1.4.0**](https://github.com/BarneyChambers/Elsewhere/tree/8389b73392d6a8108121f71be77889d4ef6b4c04) with seed `Halcyon`. The 3,200 × 2,600 m window is centred at X 0, Y −165. Regenerate it from the project root.

```sh
node tools/export.mjs exports Halcyon 0 -165 3200 2600
python -m pip install osmium shapely
python tests/geometry.py exports/region.osm exports/region.geojson exports/world.json
python tests/density.py exports/region.osm 50.63 -30 1600
```

| Check | Result for this window |
| --- | ---: |
| Game features | 27,400 |
| Building features including multipolygons | 8,600 |
| Driving graph nodes / edges | 8,014 / 8,482 |
| OSM nodes / ways / relations | 77,852 / 15,968 / 78 |
| Missing references, including relation members | 0 |
| Invalid rings | 0 |
| Overlapping buildings | 0 |
| Buildings intersecting water or tested road centrelines | 0 |

The SHA-256 of the uncompressed XML is `9ab5cfd4a1d79201559f946f690ae362fc47d720aee9b4b0b4b1f002ce6848d1`. Regenerating after a generator upgrade can change the expected result. [The import and rendering guide](../carto/) runs Osmium, osm2pgsql, PostGIS and all 81 Carto layers on the extract.

The Python geometry test reconstructs multipolygons, checks way lengths and references, checks winding in GeoJSON and validates local and geographic polygons. It ignores tiny numerical overlaps, bridges and paths in the road collision count. It checks road centrelines, so it cannot certify clearance to every pavement edge. A passing district is evidence for that window.

## Scale comparison

The middle **1.6 × 1.6 km** of the export was measured with the same script used for six real places in Luxembourg. The reference is © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), available under the ODbL through [Geofabrik](https://download.geofabrik.de/europe/luxembourg.html). It was used only for aggregate measurements. No reference features are in the game.

| Area | Side, km | Buildings/km² | Footprint | Street km/km² | Service km/km² |
| --- | ---: | ---: | ---: | ---: | ---: |
| **Northwick, generated** | 1.6 | **973** | **24.97%** | **17.12** | **2.14** |
| Luxembourg Centre | 1.6 | 754 | 18.70% | 14.07 | 5.76 |
| Gare | 1.2 | 1,345 | 33.61% | 16.36 | 4.48 |
| Belair | 1.6 | 1,208 | 20.95% | 12.70 | 2.95 |
| Esch-sur-Alzette | 1.6 | 1,606 | 22.76% | 14.12 | 4.67 |
| Mersch | 1.6 | 563 | 12.59% | 8.10 | 5.70 |
| Rural west | 3.2 | 51 | 1.22% | 1.33 | 0.18 |

Northwick’s building density and footprint coverage fall inside the urban sample range. Its ordinary street length per square kilometre is 4.6% above the densest comparison, Gare. For [the previous snapshot](https://github.com/BarneyChambers/Elsewhere/tree/cb94fbd8adfe5d4af9b81ee6af844cb4849d2a58), the difference was 32.6%. The six references come from one country. They offer a scale check for particular kinds of towns.

### Street spacing across twelve city centres

![Street length per square kilometre in the same twelve city centres across two builds, compared with the range from four urban reference windows.](images/street-density.svg)

Each run covers the central 1.6 × 1.6 km square at X 0, Y −165. Larger city blocks brought the median down from 18.52 to 15.29 km of streets per km². Three cities exceed the upper end of the urban reference range, down from ten. Median building coverage moved from 24.65% to 23.60%. The new distribution is narrower than the one in the previous build. The next question is how spacing should vary with terrain, development history and local transport.

Repeat the twelve-window check with `python tools/density-audit.py`. The script accepts a list of seeds for other comparisons. [Download both runs as CSV](street-density.csv).

### Intersection patterns

Street length can look right while almost every turn ends at a T-junction. We used the same road classes in the twelve generated centres at [293f948](https://github.com/BarneyChambers/Elsewhere/tree/293f9484e0064a5c4ec47a30a9faf4d8d843dad2) and the six reference windows above. [Compare the measurements](street-form.csv).

| Sample | Junctions/km² | Four or more arms | Median distance between junctions |
| --- | ---: | ---: | ---: |
| Halcyon | 126.17 | 3.41% | 80.77 m |
| barney | 93.75 | 4.58% | 89.78 m |
| Wintersea | 50.39 | 47.29% | 119.08 m |
| Luxembourg Centre | 73.44 | 19.15% | 82.21 m |
| Gare | 102.78 | 20.95% | 80.85 m |
| Belair | 76.56 | 17.86% | 79.47 m |
| Esch-sur-Alzette | 97.66 | 23.60% | 65.85 m |

Eleven of the twelve generated centres had fewer than 8% four-way junctions. Wintersea's planned grid was the outlier. The gap points to a design question. When a neighbourhood grows on both sides of a street, how often should the side streets continue straight across it? The four urban references illustrate possible outcomes. They cannot define a worldwide target.

The [street check](../tests/street_form.py) counts distinct neighbours at shared OSM nodes. A straight continuation, curve or change of road name adds no junction. It counts each physical connection once regardless of direction. Three or more arms make a junction. One arm means the ordinary street ends, even when a service road or path continues. A roundabout can contain several junctions. Distances follow complete streets between junctions, through any shape points, inside the sample. Roads cut off by the export must have enough surrounding context to avoid false ends. The audit supplies a 300 m margin.

Run `python tests/test_street_form.py` for the small geometry examples. Both density commands also print these measurements.

[The survey script](../tests/density.py) counts simple closed building ways by centroid. It excludes buildings represented only by relations. It clips street centrelines to the sampling box, counts service roads separately, and excludes paths from the ordinary street column. Extremely long ways starting over 5 km outside the measurement margin can be missed. Footprint percentages sum areas of buildings selected by centroid. Different local mapping practices affect the counts.

To repeat the reference calculation, run `python tests/density.py /path/to/luxembourg.osm.pbf`. The measured snapshot was dated 12 December 2026 at 21:21:21 UTC. Its SHA-256 was `ed71d0e9970d231061dc1ec9c85ad94fa12e9baaadfe6d364c545aa42f3fd607`. Current extracts will differ.

## What changed after the second visual review

The [second review](reviews/02/) identified tight blocks, repeated services and very small supermarkets. We ran the same twelve seeds and measurement windows on [the incoming build](https://github.com/BarneyChambers/Elsewhere/tree/d6a94a3) and again after revising street spacing and commerce. Values below are medians per km². The last column spans the four urban reference windows above.

| Measure | Before | After | Luxembourg urban range |
| --- | ---: | ---: | ---: |
| Ordinary streets, km | 18.52 | 15.29 | 12.70–16.36 |
| Service roads, km | 2.00 | 1.59 | 2.95–5.76 |
| Buildings | 1,056 | 936 | 754–1,606 |
| Post offices | 10.16 | 0.78 | 0–0.78 |
| Pharmacies | 9.57 | 3.91 | 0.78–4.86 |
| Banks | 21.68 | 8.20 | 1.17–10.55 |
| Restaurants | 65.04 | 59.97 | 7.81–66.67 |
| Cafés | 51.76 | 16.99 | 1.17–14.58 |
| Bookshops | 14.64 | 2.54 | 0.39–2.34 |
| Supermarkets | 13.67 | 3.32 | 0.78–9.03 |
| Hotels | 10.75 | 7.81 | 0.78–16.67 |

Only three generated centres now exceed the highest reference street density. Commercial areas still lean toward cafés and bookshops. Service roads are particularly sparse. These measurements are useful for finding implausible concentrations. Different regions can sustain very different mixes.

The scripts count tags on nodes and on simple closed ways whose centroids fall inside each window. They do not combine separate OSM objects describing the same establishment. The source for the comparison is the Geofabrik snapshot credited above. Run `python tools/density-audit.py` for the current world rules.

## How far should a town extend?

A town outline helps the generator cut street blocks. Using that outline to decide the location of every last house created the sharp edge in [Vikslätt](reviews/02/05-town.webp). We measured street ends within one metre of the planning line, including footpaths. The count fell from 38 to eight there and from 982 to 432 across 31 inland towns. The remaining ends can serve houses, public sites or connecting roads. Houses now also follow existing approaches beyond the last closed block.

`node tools/town-audit.mjs` repeats that set. With `22` as its argument the survey included 101 towns, 2,478 roadside plots and 218 new side streets. All 218 returned a driving route to their town centre. No plot intersected an earlier plot or the planning outline. A second, narrower camera in each town reproduced the sampled buildings and tags. The checks cover inland towns with existing roads. A coast, mountain or other obstacle can still stop growth abruptly.

## When does a lake become an inlet?

![A four-tile lake beside an inlet with a narrow water connection](images/shore-check.svg)

[Review 6, issue #87](https://github.com/BarneyChambers/Elsewhere/issues/87) identified a lake that crossed four tiles. The [reviewed build](https://github.com/BarneyChambers/Elsewhere/tree/154a403701080ac3630897d2131b5bc5f2351e27) tagged each piece as sea. The inlet on the right illustrates why a single tile, or even a full grid of 50 m samples, can be misleading.

Run `node tools/basin-audit.mjs` to compare terrain, habitat, the detailed shoreline and a clipped map export for seven enclosed basins and the inlet. The diagnostic samples the underlying geography independently. It follows connected water at 5 m spacing and looks for dry ground every metre along a rectangle surrounding the entire pool. A second test follows the inlet for 38,747 m, checking for dry ground at intervals of half a metre or less.

To check another location, pass the seed and world coordinates. For example, `node tools/basin-audit.mjs Survey-54a97865 7363678.5 6692714.63` inspects the lake on the left. Copy X and Y from the map. The tool estimates the surface area of enclosed pools. It checks the sea-level field, which excludes river channels and lakes generated separately by the drainage system. A search limit or an unclear rim leaves the result open. Even a long continuous passage cannot establish whether water reaches the ocean somewhere beyond the search area.

## Can a car turn onto the wrong slip road?

Starting a route at the tip of a ramp loses the direction of arrival. The original audit reached the other end of all 692 ramps across 65 seeds. Moving the start and end inside the connecting segments exposed [a wrong-side turn](https://github.com/BarneyChambers/Elsewhere/issues/91) on each ramp. At `90299d0` the route planner allowed 346 incorrect exits and 346 incorrect merges. The immediate turns measured 172–176°. Each had a valid approach on the other side.

`node tools/interchange-audit.mjs 60 --turns` tries both approaches at each ramp and reports the two results separately. A direct movement must agree with the local direction of travel. A driver approaching from the other side has to take a detour or find no route within that window. The diagnostic exits with a failure while any invalid direct turn remains.

After [the approach-direction change](https://github.com/BarneyChambers/Elsewhere/commit/2e5c0f2), the same 65 seeds gave 692 correct approaches, 692 blocked reverse movements and zero missed ramp connections. We also checked 519 complete and clipped XML windows around 173 exits. All 2,076 exported turn restrictions had valid way members meeting at their via node. This check covers the generated motorway slips. Other kinds of restricted junction would need their own rules.

## Remote mountain forests

[Mountain water checks](Headwaters.md#how-much-water-is-mapped) compare game terrain, channel profiles, connections, basin identifiers, waterfall nodes and route samples in the same views. Run `node tools/headwater-audit.mjs 100` and `node tests/surveys.cjs` for the geographic sample and offline viewer. The browser check requires Playwright and Chrome.

The [wilderness audit](Wilderness.md#survey-controls) separates the absence of a town centre from the absence of buildings and roads. It includes an occupied edge case. The independent tour check looks up every recommended summit in the engine. The offline browser test in `tests/tours.cjs` covers the list across tab changes, filtering by name, keyboard selection and the resulting camera at two screen widths.

## Regression checks

```sh
node --test
node tools/drainage-audit.mjs 32
node tools/network-audit.mjs --routes
node tools/town-audit.mjs 22
node tools/interchange-audit.mjs 60
node tools/mountain-audit.mjs
node tools/landmark-audit.mjs
node --expose-gc tools/benchmark.mjs
```

The browser checks require Playwright and a local Chrome installation. Playwright can be installed separately in a development environment. The game itself has no package installation step.

```sh
node tools/build.mjs
node tests/browser.cjs qa
node tests/viewport.cjs
node tests/layers.cjs
node tests/countries.cjs qa
node tests/tours.cjs
```

The smoke tests open the local HTML, inspect features, search, plan a route, trigger downloads, exercise layer changes and jump between zooms. The country test uses desktop and phone viewports. It checks that a map link survives a pending pan, distinguishes a small island's capital from its country name at two scales and follows the country search result to its capital.

## How visual reviews work

Each [review](reviews/) preserves the ten camera fragments, dimensions and initial viewer checksum. A repeatable random draw samples different seeds and zooms. The reviewer chooses a comparable setting in OpenMapTiles and checks land use, connectivity, labelling and feature density. A visual difference is a lead. Re-querying the geometry, checking the graph or measuring the rendered pixels establishes what is happening.

For a generated map at zoom z, the camera covers 100,000 ÷ 2ᶻ metres per CSS pixel. For a 512-pixel vector map at latitude φ, the corresponding zoom is log₂(78,271.51696 × cos φ ÷ metres per pixel). At continental scale the centres match only approximately because Mercator scale varies with latitude. The game has a flat coordinate system.

Reproduction steps, evidence and verification targets belong in the [issue tracker](https://github.com/BarneyChambers/Elsewhere/issues). Reports link to live OpenMapTiles pages. The embedded screenshots show generated data. A follow-up captures the original cameras after a fix so that unrelated changes of seed or scale cannot disguise the result.
