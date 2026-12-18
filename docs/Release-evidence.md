# Release evidence

[Scoring rules](Readiness.md) · [Reference views](reviews/) · [Original realism audit](Realism.md)

The measurements below describe a particular candidate and sample. Reopen a check in the [release plan](Readiness.md) if its underlying behaviour changes. Keep negative results with the corresponding follow-up so it is possible to see why the rule changed.

## coast

**Reviewed on 14 December 2026** · [Candidate 5248e8b](https://github.com/BarneyChambers/Elsewhere/tree/5248e8bac0106090399dde181e9587de1db9db03) · [Survey code](../tools/harbour-audit.mjs)

A street-scale chart interpolates between samples 50 metres apart. A narrow spit can fall between them. Near a conflict the harbour planner now draws a finer shoreline and intersects it with the water visible on the map. It tries other breakwater roots, shortens decks before the opposite shore and moves landings along the waterfront until the whole approach stays dry.

| Set | Seeds | Full basins | Water samples | Piers with a joined walk | Failed marinas |
| :-- | --: | --: | --: | --: | --: |
| 1 · calibration | 72 | 142 | 2,579,454 | 708 | 0 |
| 2 · fresh | 72 | 135 | 2,486,757 | 673 | 0 |
| 3 · fresh | 72 | 129 | 2,273,139 | 639 | 0 |

Two independently drawn sets provided **264 fresh marinas, 4,759,896 water samples and 1,312 pier walks**. Across those 288 potential sites, 24 had no full basin. Of those 24, 17 already lacked a full basin at [the baseline](https://github.com/BarneyChambers/Elsewhere/tree/f15b80fdae17d6e9112f387897f9f1251912544f). All seven that changed had previously failed the same checks. All 171 formerly passing marinas retained their berth counts.

The initial calibration found a wall grazing land along two metres at `Harbour-126b7bef5b`. [Its regression test](../tests/harbour-audit.test.js) also disconnects a walk deliberately to check the detector. The two fresh series ran after the repair. An earlier [five-site regression](../tests/marina-shore.test.js) covers the narrow spit, curved approaches and offshore islands.

```sh
node tools/harbour-audit.mjs 72 1
node tools/harbour-audit.mjs 72 2
node tools/harbour-audit.mjs 72 3
node --test tests/harbour-audit.test.js tests/marina-shore.test.js tests/pier-shore.test.js tests/passenger-ferries.test.js
```

## seams

At [aedbf35](https://github.com/BarneyChambers/Elsewhere/tree/aedbf356448a8c6b499c5008eaa48563f48ee4e8) on 14 December the [ninth survey](reviews/09/checks.json) checked **132 views**. All 10 original views, 92 previous problem views and 30 independent cameras contributed to the 120,119 feature comparisons between four adjoining chunks and a continuous query. There were 40,528 comparisons at a closer zoom in 128 views. Neither check produced any duplicate, extra, missing or changed records within the tested overlap.

Four earlier views had no persistent features eligible at the closer zoom. They were 03/04-village, #61, #62 and #79. Pan checks still ran for each. A zoom comparison covers persistent places, stations and landmarks, plus detailed roads, rail and buildings from zoom 14. The pan check compares full tags and clipped geometry. Run `node tools/continuity-audit.mjs 9 30 --archive --strict` with the archived cameras from review 09. Further reviews can add replay locations.

## turns

Across 70 seeds the [motorway audit](../tools/interchange-audit.mjs) found 85 corridors and 194 exits. All 776 ramps carried the intended journey. At the merges and diverges the router took 776 legal manoeuvres and refused 776 prohibited ones starting part-way along the road. It took no wrong exits or merges.

A [separate XML reader](../tools/turn-xml.py) checked directions, bearings and the order of roads and via nodes in the exported restrictions. It verified 1,164 restrictions across 194 full exports and another 1,164 across 388 small crops with no discrepancies. Removing a relation in memory triggered the expected failure. This exercise covers motorway turns. Other driving rules still need separate testing.

Run these commands on the [tested revision](https://github.com/BarneyChambers/Elsewhere/tree/ddb3fc89d6187e45e5d01df740882cb6ae551ef7) using an empty output directory.

```sh
node --test tests/slip-turns.test.js tests/motorway-forks.test.js
node tools/interchange-audit.mjs 65 --turns --osm=qa/exits
python tools/turn-xml.py qa/exits
```

## housing

[Six neighbourhoods photographed without labels](Neighbourhoods.md) show the effect of narrow attached fronts, projecting entrance bays, side wings, detached gables, open courts and broad porches at a common scale. The examples are selected to illustrate those differences. Individual homes can look alike across regions.

On the [audited build](https://github.com/BarneyChambers/Elsewhere/tree/580c4d0393cae7daf84157e7f1e7992fd5817e46) the [housing audit](../tools/housing-audit.mjs) checked 67,136 homes, 37,828 doors and 9,678 tenants. The 72 reference windows included urban, village and coastal sites. A further 40 fresh windows contributed 32,770 of the homes. Five of the 112 windows had no relevant homes. No material, outline, placement or compact representation discrepancies remained. One building had an enclosed courtyard. The test checks the reversed inner outline separately. This check ends at the building wall. Street access is measured separately.

```sh
node --test tests/architecture.test.js tests/housing-audit.test.js
node tools/housing-audit.mjs 40 3
```

The basin check samples every two metres inside the polygon. Walks and ferry channels are checked every metre and at the last vertex. Decks and walls cross the uncertain shoreline, so their overwater checks start 26 metres from the root and always include the tip. These tests establish local geometry. The journey checks separately cover routing from town to the landing.

## identity

Tested [ef44a6b](https://github.com/BarneyChambers/Elsewhere/tree/ef44a6b8a07a09510a533af8f24cc0b5c7c55a22) on 14 December 2026 with Node 24 and offline Chrome. The [browser acceptance test](../tests/world-files.cjs) built two fresh copies, then deliberately changed the seed rule in just one of them. All checks used the same public version, 1.4.0.

| Measurement | SHA-256 |
| :-- | :-- |
| Original generator, both copies | `077e1cbd843d845130de8db5b1228b2caa47db5d55e9790fc50ca22012c752d2` |
| Original HTML, both copies | `06c60b5a86fdfd175c4d915440ee8e4424912dff63946621dc2493dfa5b6cfc4` |
| Modified generator | `6d11d4fa3f400f562062082fccf0765f513f723650c647261c2abd074674e596` |

The [identity tool](../tools/identity.mjs) hashes the normalized engine sources and geometry libraries. It excludes the renderer, styles, save codec and generated revision file. Even a harmless change to a hashed file can require the original engine. This deliberately favours reproducibility. Production builds check `node tools/identity.mjs --check` after building. The CLI also refused a stale revision when another edit was made mid-test. Running against the isolated source succeeded.

The game API, save, XML generator field, GeoJSON, local feature data, street data and command-line manifest all reported the same identity. The [viewer smoke test](../tests/browser.cjs) verified downloads including PNG with zero remote requests. PNG is a picture, so this check applies to data files.

## restore

The [round-trip test](../tests/saves.test.js) compared IDs, coordinates, geometry types and tags at zoom 18 in **20 distinct worlds**. Each comparison used a new instance with a different cache size. All 20 retained the full seed, sub-metre camera, layer flags and JSON game progress, including the stored identifier of an actual feature. The second serialization was identical.

An independent offline session opened a 3,207,109-byte HTML copy after the test update. The same scene in the new generator had different geometry. The preserved copy still produced the original map digest `485882e65febdd5cdd265730b89e5a5fee156930d45b0f8558872e66245673c6`. Re-saving from a 320 × 589 window gave identical HTML and the same 586-byte JSON. Another new session opened that copy and reproduced the original features. An HTML copy preserves the map engine and the optional JSON payload. A game that interprets those data must also retain its own code.

## integrity

The tests used truncated JSON, a changed score, edited schema and version, a different engine, invalid cameras and layers, oversize data, deep or circular objects and non-JSON game state. The updated browser refused malformed, damaged and incompatible files while preserving its title, seed, layer choices and view link. After an error in a fresh session, the original copy accepted the valid JSON and restored the scene. Text that looks like HTML remained data in both copies. The checksum can detect accidental changes. It does not establish authorship.

To reproduce the saved-world checks, start from the [reviewed source](https://github.com/BarneyChambers/Elsewhere/tree/ef44a6b8a07a09510a533af8f24cc0b5c7c55a22). The last two commands require Playwright and Chrome. They save diagnostics under the specified output directory.

```sh
node tools/build.mjs
node tools/identity.mjs --check
node --test tests/saves.test.js tests/exports.test.js
node tools/export.mjs qa/cli barney 100 100 500 500
node tests/browser.cjs qa/viewer
node tests/world-files.cjs qa/restore
```

## doors

Run `node tools/arrival-audit.mjs 40 9127`. The 18 December 2026 survey
on 1c689f8 inspected 316 sites across 64 seeds. All 195,439 distinct home
arrivals had both an approach and a matching wall point. All 185 school
walks reached the wall. Another 216 courtyard arrivals passed. The 40 fresh
seeds alone contributed 117,610 homes and 107 schools. The audit checks
each home approach against the street network and tests school routing.
It does not walk a player through every interior.

## landforms

On 18 December 2026, a 32-seed rerun of
`node tools/drainage-audit.mjs 32` followed 7,076 reaches at a radius of
152 km. It found 5,492 joins, 678 lake arrivals, 896 mouths and 10 sinks.
No uphill steps, unmatched levels, disconnected outlets, invalid banks,
cycles or unexpected crossings were recorded. The run includes 24 braided
branches and separately checks 24 tidal channels for water. The original
Delta-2 failure is covered in the drainage and floodplain tests.

`node tools/headwater-audit.mjs 20` checked 16,214 mountain channels,
344 falls and 2,633 traces across 26 frames without a reported error.
`node --test tests/tidelands.test.js tests/floodplain.test.js` checks
estuary mouths, creeks, mudflats, marsh fringes, bars, oxbow levels and
the transition from backswamp to meadow. These checks concern hydrology.
They do not establish the age or rate of sediment deposition.
