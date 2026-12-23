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

That candidate hashed normalized engine text and geometry libraries. Edits to comments could require the original engine. Production builds check `node tools/identity.mjs --check` after building. The CLI also refused a stale revision when another edit was made mid-test. Running against the isolated source succeeded.

The game API, save, XML generator field, GeoJSON, local feature data, street data and command-line manifest all reported the same identity. The [viewer smoke test](../tests/browser.cjs) verified downloads including PNG with zero remote requests. PNG is a picture, so this check applies to data files.

On 21 December the [identity tool](../tools/identity.mjs) switched to parsed engine syntax with a separate application version. The geometry libraries retain their byte checks. The known equivalent syntax digest maps to the existing generator ID. Unknown engine changes produce a new ID. The clean build and changed seed experiment passed again. Existing current-stage worlds keep their original schema. A saved high or low lake stage has a separate schema so an older viewer refuses it. The game also refuses stages it cannot render.

The map bridge, shared route planner and lake save update used the same engine as [the published districts](https://github.com/BarneyChambers/Elsewhere/tree/1566824d85dda864bd27d683e0fd7b06ab7793f4). The parsed generator input matched before and after that change. The identity tool records this match for `b577f6796e6b`. Current lake levels retain the ordinary save format. Low and high stages use `elsewhere.world/lake-1` and require the atlas.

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

## Paired review on 21 December 2026

These results cover viewer code at `4de7b68` with review tools through `e7e2ccb`. The initial browser reports identify the same offline HTML by SHA-256 `cb2556e1e3e6d0d07ddaa974af20cb9d9d08c748862cbbc3e2afb83755369911` and generator `eaa07b5649d0d58beb3882557589692ed29e560666416c55c5ba59cbaac3f2f0`. Reference hardware was an Apple M5 Max with 48 GiB of memory. The scripts used Node 22.24 and headless Chrome 158.0.8127.108 unless indicated. Raw local reports are under `dist/review` in the respective checkouts.

## boarding

[Railway boarding](../tools/railway-boarding.mjs) selected stations independently of the presence of a platform. Halcyon, Survey-5e84131d and tidal-5 each had 36 connected mainline stations. They had 40, 41 and 68 connected surface stops respectively. All 108 mainline and 149 surface stations passed. None required an exception.

## multimodal

The game's `node tools/passenger-journeys.mjs` exercised boarding, transfers, alighting and the final walk in the same three cities. Journeys covered 2,212.63 m, 3,146 m and 962.41 m with six rides, 67 sectors and 37,266 checks. The [cycle commute](../tests/cycle-commute.test.js) verifies each ridden way against bicycle permissions, parks at a public stand and walks to Castille & Fils. [Parking controls](../tests/cycle-parking.test.js) include a closed gate and an absent stand.

## streets

Run [street continuity](../tools/street-continuity.py) with Python 3.12. Nine of 12 original 1.6 km squares improved against `293f948`. Each had more four-way junctions by share, longer median spans, fewer spans under 30 m by share and no increase in dead-end density. Halcyon, Tango and Wintersea missed at least one condition. Wintersea kept the highest share of four-way junctions at 47.29%. [Historic junction tests](../tests/historic-junctions.test.js) distinguish new cross streets, staggered lanes and an aligned grid.

## growth

[Neighbourhood review](../tools/neighbourhood-review.mjs) measured the 12 nearest inland towns to (72000, 67000) in Halcyon. Footprint area by building centroid divided by ground area estimated on a 40 m grid was 26.47% within 500 m and 8.86% at 500–1,000 m. At 1–2.4 km the share was 2.19% within 60 m of ordinary roads and 0.007% elsewhere. All 12 centres exceeded their middle rings. [Farmyard checks](../tests/farmyards.test.js) inspect 12 yards in Survey-ae7c4dfd and 18 in barney for a joined approach, dry plots, house and barn sizes, outlines and building counts.

### Open findings for destinations

The full `node tools/neighbourhood-review.mjs` replay on 23 December used generator `b577f6796e6b`. In 16 Halcyon regions, 175 of 180 public routes (97.2%) reached a working door or park path within 5 cm. The sample included 150 businesses, eight schools and 22 parks. No edge from the 58,543 private ways entered the public walking graph. The 98% check remains open.

* At Hirschels, a street setback and a pond each prevent all eight school layouts from fitting at the selected centre.
* At Fonte del Sole, the concave park's initial centre falls in the sea. Moving the search pin into the park does not create a path.
* At Praia da Serra, dry street fragments lie outside the connected network. A school and two parks lack a public approach.

The earlier sample in 16 Halcyon language regions yielded 150 businesses, eight schools and 21 parks. From a street at least 100 m away, 174 of 179 routes reached a door or park path within 5 cm (97.2%). No edges from 59,210 private ways entered the public walking graph. Two schools (German and Portuguese) lacked a main door, one Italian park lacked a walking entrance and two Portuguese park paths could not be reached from the sampled street. The command returns a failure until the access threshold is met. All 150 businesses had an address and a weekly schedule with open hours. The Portuguese centre had no business in the sample. The separate service checks below cover demand and utility sites.

## formats

Run `node tools/district-survey.mjs dist/review/districts`, then `python3 tools/district-check.py --corpus dist/review/districts --controls`. The [independent parser](../tools/district-check.py) read 20 districts, 57,514 features in each of the native and GeoJSON sets, 17,619 street edges and 133,883 XML nodes, 32,392 ways and 148 relations. All nine deliberately damaged controls were rejected. No valid district failed.

## integration

From Elsewhere 3D, run `node tools/district-replay.mjs --corpus ../Elsewhere/dist/review/districts`. The independent reader reproduced 20 lookups and 19 routes with 1,100 points and 15,676.06 m using only exported data. The sample includes a 200 × 160 m crop and a roadless waterfall where only a lookup is expected.

## latency

[Latency review](../tools/latency-review.mjs) sampled a dense city, street, mountains, regional view and world view at 1,440 × 900. Across 15 cold loads the median first complete frame took 767 ms. Across 75 pans the 95th percentile was 183 ms. All five cameras also passed individually.

## memory

[Memory review](../tools/memory-review.mjs) alternated Halcyon and Cedar over 200 changes and 129 revisits. It saw 40 cached views and 16 evicted frames. Retained JS heap went from 59,390,868 to 62,498,936 bytes. The separate eviction exercise checked promotion and rebuilding of a culture entry. Cache bounds, post-clear recovery and stale-result checks passed. This finite run does not establish a long-term memory ceiling.

## slow

[Phone review](../tools/phone-review.mjs) emulated a 390 × 844 touch screen at DPR 2 on the reference Mac. Three trials each at home and in the dense city ran at normal speed and with 4× CPU slowdown. The slowest preview under throttling took 680 ms. The recovery exercise below interrupted both map and export work. A physical low-end phone remains untested.

## mobile

[Navigation review](../tools/mobile-review.mjs) passed 14 runs across seven sizes from 320 to 1,440 px including landscape. Each size exercised touch and keyboard exploration, nearby search, directions, inspection, focus, clipping and export. On macOS the keyboard test uses native select type-ahead. The sample journey to Cambrook Coffee covered 355 m on foot.

## recovery

[Recovery review](../tools/recovery-review.mjs) exercised worker startup, worker reply and message errors, a stalled map and a cancelled export. The world survived retry, the final view contained 4,279 features and three downloads completed. The [world file test](../tests/world-files.cjs) also verifies invalid input and a fresh browser session. The packaged 3D check returned from Cedar to Halcyon and verified live survivor progress after export and reopening.

## engines

[Offline engines](../tools/offline-engines.mjs) passed loading, navigation and generated downloads in Chrome 158 and WebKit 27.2 with no remote requests. Use `--webkit` with Playwright. Firefox could not open a profile on this host and is unverified here.

## holdout

The 3D tool `node tools/atlas-roundtrip.mjs 47b3063b-dd12-4e79-a098-0df051255a80 100` replays the fresh series drawn for this review. No tuning used this series. All 100 seeds restored the same camera, progress, feature IDs, coordinates and tags. Each seed sampled one 128 m sector within 512 m of the origin along each axis. There were 9,074 atlas features, 8,292 IDs shared with 3D and 422,500 finite terrain heights. The clients render different feature subsets. Each sector required shared IDs. This checks local agreement and excludes distant geography. Omit the arguments to draw a new independent series.

## crossings

The [crossing review](../tools/crossing-review.mjs) sampled the first eight walkable river decks in each 7.2 km square centred at the origin in Halcyon, Survey-5e84131d and tidal-5. All 24 passed. Each had a raised layer, an odd number of river-axis crossings, an endpoint gradient within 15%, dry approach samples over the first eight metres or the full shorter arm, and a walk via the deck for every pair of approaches. The first pass required matching street IDs and flagged Survey-5e84131d at (0, 0). The deck ends at a junction there. The revised check follows every joined public arm and tests both streets. [Meander tests](../tests/metro-meanders.test.js) also exercise roads that must stay on the same bank. This measures endpoint grade, not a continuous deck survey.

## services

The [neighbourhood sample](../tools/neighbourhood-review.mjs) searched every language region. All 150 sampled businesses had a street, number, city, weekly opening interval and connected customer door. The Portuguese search returned civic and leisure results only. [Commerce tests](../tests/commerce.test.js) checked district demand in a separate sample of over 150 riverfront businesses in Survey-5a47af32. They verify service counts, minimum floorspace and allocation per block for pharmacies and post offices. The postal search and export checks cover translated service categories. [Opening hours](../tests/opening-hours.test.js) include split shifts, overnight trade and closed-day filtering. [Hydropower tests](../tests/hydropower.test.js) verify the utility site's approach, working watercourse, entrance, search and export. Access to the five school and park destinations remains a separate open check.

## labels

The [label review](../tools/label-review.mjs) captured 30 matched Halcyon views offline at 780 × 540 in Chrome. Ten language destinations (English, Arabic, French, German, Hindi, Italian, Japanese, Chinese, Russian and Spanish) used zooms 10.5, 14.5 and 17.5. Comparing the first capture with `a43cfd2` exposed two street-scale problems. Northwick appeared twice at its station and entrance. A traffic signal overlapped Via del Porto in Fonte del Sole. The viewer now reserves room for signals and avoids repeating a visible station label at its linked exit. An independently named entrance keeps its own label.

The recheck recorded identical strings and coordinates in 23 views. In the seven changed street views I checked the new positions, including the single Northwick label and unobstructed signals. Town names, route shields and nearby service labels remained readable in the reviewed map interiors. Long streets can legitimately repeat their name further along. This visual check excludes text clipped at the edge of the viewport and does not certify translations. The updated offline HTML has SHA-256 `647ce1f796358412dfd640aee8551254f7f43bb2e70a2b6263696bfc21ec3e54`. Its generator is unchanged.

## clean

Both source trees were clean for the packaged candidate `324551e` paired with 3D `5c0bc54`. The independent atlas build and the one from the game's committed submodule matched in source, inventory, format, generator, byte count and HTML hash. The atlas SHA-256 was `647ce1f796358412dfd640aee8551254f7f43bb2e70a2b6263696bfc21ec3e54`. The 3D SHA-256 was `d2bd020cc6f28a8ddf93916af58e57236d665f8daa422ff700d8e867ba7da433`. The game includes its Git revision, so a subsequent documentation pin changes its hash. Use the local manifests to verify that pair.

The complete suites passed 952 atlas and 2,985 game tests. The later floor retry and label changes received focused checks. The clean candidate reran 32 atlas and 47 game checks including integration, navigation, geography and saves. Both code maps passed, and 3,400 relative file links in the maps, player guide, release plan and evidence resolved. The final offline game check switched seeds and reopened a downloaded standalone atlas. On Apple silicon the vegetation fixture uses exact placement and mesh digests reproduced on the unmodified game and the original fixture revision. Other platforms keep their previous expectations.

Run `node tools/artifact.mjs` and `node tools/identity.mjs --check` in Elsewhere. In Elsewhere 3D run `pnpm atlas:check`, `pnpm lint` and `pnpm verify:release`. Compare receipts from the independent atlas checkout with `node tools/artifact.mjs --compare dist/atlas-manifest.json ../Elsewhere-3D/Elsewhere/dist/atlas-manifest.json`. Packaging checks do not clear the destination failures above.
