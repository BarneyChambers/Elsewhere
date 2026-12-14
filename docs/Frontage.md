# Longdale · Space for homes between streets

[Validation](Validation.md) · [Street generation](../src/city.js) · [Regression tests](../tests/frontage-depth.test.js)

A hillside street could follow a contour for over a kilometre almost alongside another residential street. The subdivision step looked at the total land area on both sides. A long, thin strip passed that check even when a house could never fit across it.

The generator now samples along the proposed curve and checks how long it stays close to a drivable edge on either side. A short taper at a junction is fine. If a long stretch leaves too little depth, the planner tries another cut or leaves the block intact. This keeps the original slope and water checks.

## Same seed, same camera

Open the offline viewer and append `#seed=Halcyon&x=3836479.45&y=-4072553.07&z=18.20`. Both images use a 3,435 × 1,272 browser window. Click either image for its full resolution.

**Before** · [20088c9](https://github.com/BarneyChambers/Elsewhere/tree/20088c9ce776bdbc4850c0acdb6df419295c7dc6)

[![Longdale before the fix, showing bands of residential roads with little land between them](images/longdale-before.webp)](images/longdale-before.webp)

**After** · [a2c6e41](https://github.com/BarneyChambers/Elsewhere/tree/a2c6e41315e9e9654edc1902a979993499710301)

[![The same hillside with fewer parallel streets and wider occupied plots](images/longdale-after.webp)](images/longdale-after.webp)

The close-up check counts house, detached, semidetached_house and apartments footprints by centroid in a fixed window spanning 1,718 map pixels east and west and 609 north and south of the camera. That count rose from **785 to 941**. Each apartment building counts once regardless of its number of units. The test also drives to the centre from Pine Street, Washington Street and Central Road, checks a second crop from a fresh world and verifies the local extract.

## A repeatable check across 52 city plans

Run the [audit](../tools/frontage-audit.mjs) against the [same locations](../tools/frontage-sites.json) in each revision. The optional path points to a checkout containing the earlier generator's `src` directory.

```sh
node tools/frontage-audit.mjs
node tools/frontage-audit.mjs ../Elsewhere-before
node --test tests/frontage-depth.test.js
```

The audit samples street centrelines at intervals of up to eight metres. It counts pairs of residential and living streets that stay less than 16 m apart and within 15° of parallel for at least 180 m. It skips bridges and tunnels. A flagged pair calls for inspection, since some parallel roads serve different levels or separate districts.

| Sample | Pairs before | Pairs after |
| --- | ---: | ---: |
| Longdale | 38 | 0 |
| Three other known cases | 63 | 0 |
| 24 plains cities | 9 | 0 |
| 24 hillside cities | 1,153 | 2 |
| **Total** | **1,263** | **2** |

The two remaining plans have close streets on different blocks. At zoom 14 the 266 m run in `Terrace-914f5ed0f` near (−2,333,672, 42,253,012) still appears in the queried road network. The 200 m run in `Terrace-c6b87ceb7` near (−45,058,436, −69,937,922) no longer passes the audit after the waterfront road is processed. These counts describe the selected sample. Other places can still contain narrow streets and unoccupied plots.

The generator revision has changed. Regenerating an existing seed can change local roads, lots, addresses and feature IDs. Keep the original build with saved games that depend on those IDs.
