# Where the road doubles back

Open **Places → Mountain roads**, pick a road and click its centreline. Drag along the elevation chart or use the arrow keys to follow the small circle on the map. The chart shows the ground under the selected section. An uphill reading in one direction becomes a descent in the other.

## Same camera, same seed

The original view is on the left. Every image comes from the offline viewer at 1,280 × 820. Coordinates are in game metres.

| Earlier route | Route with terrain checks |
| :-- | :-- |
| ![Former straight road through low hills](images/foothill-before.webp) | ![Bends across the slope](images/foothill-after.webp) |
| **Low hills** · `Survey-b44b0f74` · 1736233, −767372 · z14.84 | A sharp bend avoids climbing straight through the ridge. This road stays below 500 m. |
| ![Former smooth road across a ridge](images/pass-before.webp) | ![Series of climbing turns on the same mountainside](images/pass-after.webp) |
| **High pass** · `Halcyon` · −1850202, 1774902 · z14.48 | Successive traverses meet the same village and avoid the summit. |
| ![Regular street grid on the slope](images/terraces-before.webp) | ![Long hillside streets and short links across the slope](images/terraces-after.webp) |
| **Hillside village** · `barney` · 224184, 2485776 · z15.18 | Streets follow the slope. The block boundaries and footprints follow those streets. |

## How the planner chooses

The earlier valley search only allowed progress towards the destination. The [local planner](../src/climbs.js) measures the change in ground height over distance. On a difficult climb it searches a strip around the original route, including moves back down the strip. It scores length, climb and the cost of a steep section. It rounds the corners, checks land, crossings, separation and the resulting height profile, then keeps the better route. The original town connections stay fixed. Low relief can keep a straight road, even high above sea level.

In smaller settlements on slopes, the street planner samples elevation across the whole neighbourhood. It lays out gently rising terraces and penalises steep connections between them before dividing the blocks into lots. Major regional roads, railways and large cities have their own planning rules.

## What changed in the survey

The comparison uses the [earlier generator](https://github.com/BarneyChambers/Elsewhere/tree/aabec0158c23615f267f05a3ba2bd003a6b21602) and the [new generator](https://github.com/BarneyChambers/Elsewhere/tree/4e02288a19d0f78b88d633d358451395bc7700e5). Distances are kilometres of centreline. A 16% slope here means the ground changed by more than 16 metres per 100 metres along the route.

| Sample | All roads, before → after | On slopes above 16%, before → after | On slopes above 25%, before → after |
| :-- | --: | --: | --: |
| 260 lowland links | 1,188.3 → 1,188.3 | 0 → 0 | 0 → 0 |
| 122 foothill links | 674.7 → 710.4 | 20.6 → 6.6 | 5.2 → 1.6 |
| 103 alpine links | 636.2 → 754.2 | 181.0 → 145.0 | 94.6 → 55.1 |
| 14 links in one high pass | 97.7 → 124.3 | 54.6 → 51.5 | 36.1 → 25.2 |
| Local streets in 55 villages | 122.9 → 105.0 | 37.2 → 9.5 | 17.3 → 3.3 |
| Local streets in four market towns | 190.3 → 153.7 | 19.7 → 12.9 | 8.2 → 5.1 |

The same 31 windows include places with no roads. The lowland geometry hash matched exactly. The inter-town measurements sample natural ground at intervals up to 100 m. Street measurements use the smoother planning surface at intervals up to 72 m. The settlements have fewer cross streets, which explains part of the reduction. These are targeted comparisons. Extreme slopes remain, particularly on high passes. The chart and survey cannot establish a safe driving gradient. The game has no full roadbed simulation of cuts, fills or tunnels for these streets.

A later check found that the regional ridge could be over a kilometre above a village on a low coastal shelf. The local survey now uses the shoreline adjustment and samples across 80% of the settlement radius. The open-country planner also leaves the full approach through existing blocks intact. The same 260 flat links still match. Ground above 16% now covers 8.4 km on the foothill links, 146.7 km on the alpine links and 52.0 km at the high pass. The village sample is selected by local slope, so it has changed. Existing addresses in Puncak Maju and Woodcombe are covered by separate tests.

Run the [survey](../tools/hillside-audit.mjs) from the new source. The optional directory points to the earlier source tree. The [tests](../tests/hillside-roads.test.js) also drive routes in both directions, check cropped OSM exports and look for spurious connections between adjacent bends.

```sh
node tools/hillside-audit.mjs ../earlier-build
node tools/hillside-audit.mjs
node --test tests/hillside-roads.test.js
node tools/build.mjs
node tests/road-profiles.cjs qa/hills
```

The browser test needs Playwright and Chrome. In a game, call `world.mountainRoads()` for suggested cameras. `world.roadProfile(feature)` returns ground elevations, signed slopes as ratios, the slope sampling distance and world coordinates for a selected road.
