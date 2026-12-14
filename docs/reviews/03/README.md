# Map review 03

[All reviews](../) · [Issue tracker](https://github.com/BarneyChambers/Elsewhere/issues)

Captured on 2026-12-14 at 05:45 UTC using a 1280 × 820 browser window. A repeatable random draw selects a different location at each of ten scales or settings. The review uses the same seed and camera for follow-up images.

Use the camera fragment after the filename in the address bar of the offline viewer. Coordinates are game metres and the last value is zoom. The OpenMapTiles links give the approximate equivalent ground scale at the chosen latitude. Compare land use, connectivity and which details are legible at that scale. The fictional and real areas have different histories and local conditions.

All embedded images come from Elsewhere. The real-world [OpenMapTiles](https://openmaptiles.org/) references use data by [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and are hosted by the project.

The follow-up uses commit `c1cf5306` and viewer checksum `f38769321712`. Each pair uses the same seed, zoom and camera.

## 01 · Open water

`#seed=Survey-c10e4630&x=17005240&y=8028344&z=4.92`

[Compare with Central Mediterranean, Sardinia, Sicily and North Africa](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#4.21/38.5/11.2) · 3303.18 m/px

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 01-world](01-world.webp)](01-world.webp) | [![Follow-up 01-world](01-world-after.webp)](01-world-after.webp) |

## 02 · مرج البحر

`#seed=Survey-a030d190&x=2976968&y=1711452&z=7.84`

[Compare with Tunis, Cap Bon and the Gulf of Hammamet](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#7.17/36.76/10.31) · 436.44 m/px · [#41](https://github.com/BarneyChambers/Elsewhere/issues/41)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 02-capital](02-capital.webp)](02-capital.webp) | [![Follow-up 02-capital](02-capital-after.webp)](02-capital-after.webp) |

- [#41](https://github.com/BarneyChambers/Elsewhere/issues/41) Keep regional primary links visible at zoom seven — At zoom 7.84 all 27 regional primary links are now drawn beneath the trunk roads. Cities farther than 1,150 m from any visible road dropped from 23 of 34 to ten.

## 03 · Лесноград

`#seed=Survey-951a746e&x=-52142&y=316848&z=10.53`

[Compare with Odesa and the northwestern Black Sea](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#9.64/46.51/30.71) · 67.63 m/px · [#45](https://github.com/BarneyChambers/Elsewhere/issues/45) · [#49](https://github.com/BarneyChambers/Elsewhere/issues/49) · [#50](https://github.com/BarneyChambers/Elsewhere/issues/50) · [#51](https://github.com/BarneyChambers/Elsewhere/issues/51) · [#64](https://github.com/BarneyChambers/Elsewhere/issues/64) · [#77](https://github.com/BarneyChambers/Elsewhere/issues/77)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 03-metro](03-metro.webp)](03-metro.webp) | [![Follow-up 03-metro](03-metro-after.webp)](03-metro-after.webp) |

- [#45](https://github.com/BarneyChambers/Elsewhere/issues/45) Plan dry continuations for roads clipped by the bay — All 192 coastal avenues in 24 bays now form continuous routes. All 384 ends connect to the centre. Both Р-41 and Р-6 carry through trips around the original inlets and avoid unmarked rail crossings.
- [#49](https://github.com/BarneyChambers/Elsewhere/issues/49) Trim subway extensions and avoid isolated one-stop services — The first T3 tunnel now ends 91.53 m beyond the platform, down from 7,549.70 m. Across 48 cities all 273 retained subway sections serve at least two stations. All 5,104 retained stations and the surface rail lines matched the originals.
- [#50](https://github.com/BarneyChambers/Elsewhere/issues/50) Keep independent subway tunnels separate in OSM exports — The 492 false subway junctions found across 48 cities are gone. Adjacent extracts now keep T2 and T3 separate even at coincident crop edges, while same-service tracks, explicit switches, stations and surface intersections still connect.
- [#51](https://github.com/BarneyChambers/Elsewhere/issues/51) Resolve overlapping approaches to the same village — All 13 near-parallel pairs now share a road into town. No pair of the 84 remaining shared endpoints ran within 10 m after the first 100 m. Р-60 joins Р-41 roughly 1.34 km before Озероречье, with a three-way junction and a drivable path.
- [#64](https://github.com/BarneyChambers/Elsewhere/issues/64) Reserve rail ends when a district is divided into streets — In the original 168 bay windows the 484 local track crossings dropped to 46, with none below 15°. Both closely spaced pairs are gone. Across 48 cities all 150 sampled drives still work and the 133 new buffer stops share a terminal rail node in the export.
- [#77](https://github.com/BarneyChambers/Elsewhere/issues/77) Connect residential groups at the metropolitan fringe — All 40 original streets in eleven isolated groups now have two-way access. The ten streets beside N-20 share a 102 m route from the surveyed corner. The dry waterfront stretch is continuous and the river example has a 35.9 m bridge.

## 04 · Vila das Palmeiras

`#seed=Survey-20a6d913&x=12499326&y=9065441&z=13.35`

[Compare with Ribeira de Odivelas near Ferreira do Alentejo, Portugal](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.65/38.16/-8.154) · 9.58 m/px · [#37](https://github.com/BarneyChambers/Elsewhere/issues/37) · [#38](https://github.com/BarneyChambers/Elsewhere/issues/38)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 04-village](04-village.webp)](04-village.webp) | [![Follow-up 04-village](04-village-after.webp)](04-village-after.webp) |

- [#37](https://github.com/BarneyChambers/Elsewhere/issues/37) Keep benches and play areas clear of pedestrian paths — Retained 66 benches across four test areas with at least 2.2 m clearance. None of the 49 play areas intersected a path. The river town alone had 12 conflicts beforehand.
- [#38](https://github.com/BarneyChambers/Elsewhere/issues/38) Move zebra crossings out of junctions — Moved each reported crossing 12 m along its own street. The nearest other road centreline is now 11.42 m away in the river town and 13.94 m in the shopping district. All 77 crossings in five checked views cleared junctions.

## 05 · باب الشمس

`#seed=Survey-986148f6&x=12642405&y=5494638&z=14.44`

[Compare with Zagazig, Egypt, around the Bahr Mois canal](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#13.87/30.59/31.509) · 4.50 m/px · [#37](https://github.com/BarneyChambers/Elsewhere/issues/37) · [#38](https://github.com/BarneyChambers/Elsewhere/issues/38) · [#40](https://github.com/BarneyChambers/Elsewhere/issues/40) · [#42](https://github.com/BarneyChambers/Elsewhere/issues/42) · [#48](https://github.com/BarneyChambers/Elsewhere/issues/48)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 05-town](05-town.webp)](05-town.webp) | [![Follow-up 05-town](05-town-after.webp)](05-town-after.webp) |

- [#37](https://github.com/BarneyChambers/Elsewhere/issues/37) Keep benches and play areas clear of pedestrian paths — Retained 66 benches across four test areas with at least 2.2 m clearance. None of the 49 play areas intersected a path. The river town alone had 12 conflicts beforehand.
- [#38](https://github.com/BarneyChambers/Elsewhere/issues/38) Move zebra crossings out of junctions — Moved each reported crossing 12 m along its own street. The nearest other road centreline is now 11.42 m away in the river town and 13.94 m in the shopping district. All 77 crossings in five checked views cleared junctions.
- [#40](https://github.com/BarneyChambers/Elsewhere/issues/40) Measure long road addresses from the local town — Regional roads now count from the local end. The three examples changed from 33523, 25446 and 18823 to 86, 39 and 6. All three districts have zero addresses above 2,000 in their 1.9 km samples.
- [#42](https://github.com/BarneyChambers/Elsewhere/issues/42) Distinguish adjacent roads with duplicate addresses — The two Åkerby streets have separate names. Repeated full addresses in the four sample districts fell from 1,558 to 22 across 22,497 addressed buildings. No remaining repeats were within 200 m of one another in those windows.
- [#48](https://github.com/BarneyChambers/Elsewhere/issues/48) Route across the street at paired pavements — The 1,285.73 m detour is now a direct 8.30 m walk. All 27 pairs of pavements connect at their marked street node in both the route graph and extract with 30 cm snapping, without adding any driving shortcuts.

## 06 · Заречинск

`#seed=Survey-6b2d9feb&x=-21445557&y=4040572&z=14.01`

[Compare with Zelenogradsk on the Baltic coast](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.86/54.958/20.482) · 6.06 m/px · [#30](https://github.com/BarneyChambers/Elsewhere/issues/30) · [#31](https://github.com/BarneyChambers/Elsewhere/issues/31) · [#32](https://github.com/BarneyChambers/Elsewhere/issues/32) · [#37](https://github.com/BarneyChambers/Elsewhere/issues/37) · [#38](https://github.com/BarneyChambers/Elsewhere/issues/38) · [#43](https://github.com/BarneyChambers/Elsewhere/issues/43) · [#44](https://github.com/BarneyChambers/Elsewhere/issues/44) · [#46](https://github.com/BarneyChambers/Elsewhere/issues/46) · [#48](https://github.com/BarneyChambers/Elsewhere/issues/48)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 06-coast](06-coast.webp)](06-coast.webp) | [![Follow-up 06-coast](06-coast-after.webp)](06-coast-after.webp) |

- [#30](https://github.com/BarneyChambers/Elsewhere/issues/30) Connect clipped promenades to town — Removed two isolated fragments totalling 684.3 m. All six reachable promenade sections and the ferry walk survived. In 36 more coastal cities all 218 retained promenade sections reached the road network.
- [#31](https://github.com/BarneyChambers/Elsewhere/issues/31) Keep coastal avenues and pavements out of bays — Kept 1,155.65 m of the inner avenue on land. Across 105 coastal seeds, none of 402 sampled road and pavement paths entered the sea at 2 m intervals.
- [#32](https://github.com/BarneyChambers/Elsewhere/issues/32) Keep driveways on dry land — Checked three coastal squares, each 440 m across. All 147 retained approaches in the final build reached a road. Every corner of the 279 inspected footprints was on dry ground.
- [#37](https://github.com/BarneyChambers/Elsewhere/issues/37) Keep benches and play areas clear of pedestrian paths — Retained 66 benches across four test areas with at least 2.2 m clearance. None of the 49 play areas intersected a path. The river town alone had 12 conflicts beforehand.
- [#38](https://github.com/BarneyChambers/Elsewhere/issues/38) Move zebra crossings out of junctions — Moved each reported crossing 12 m along its own street. The nearest other road centreline is now 11.42 m away in the river town and 13.94 m in the shopping district. All 77 crossings in five checked views cleared junctions.
- [#43](https://github.com/BarneyChambers/Elsewhere/issues/43) Remove overlapping harbour approaches and duplicate pavements — Across 37 coastal towns, 6,620.25 m of duplicated road in 27 pairs fell to zero. Заречинск has one avenue with two pavements. Two partial approaches retained their uncovered 86.37 m and 224.22 m sections.
- [#44](https://github.com/BarneyChambers/Elsewhere/issues/44) Keep buildings and playgrounds within the published campus — Kept all 283 school buildings in 296 coastal sites. Four were reduced to fit their grounds. All 145 playgrounds were retained and 84 additional yards now fit. Five walking routes reached school walls with 30 cm snapping.
- [#46](https://github.com/BarneyChambers/Elsewhere/issues/46) Refine small enclosed pools and classify them as inland water — The four-corner 610 m² patch became a 66-point, 2,424.11 m² pond, within 0.3% of a one-metre contour. Checked a pond straddling a sheet edge, a real inlet and the OSM output.
- [#48](https://github.com/BarneyChambers/Elsewhere/issues/48) Route across the street at paired pavements — The 1,285.73 m detour is now a direct 8.30 m walk. All 27 pairs of pavements connect at their marked street node in both the route graph and extract with 30 cm snapping, without adding any driving shortcuts.

## 07 · مطار حصن السدرة

`#seed=Survey-60582809&x=21588&y=6419&z=14.09`

[Compare with Milan Malpensa twin runways and Terminal 1](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#13.22/45.63/8.723) · 5.73 m/px · [#33](https://github.com/BarneyChambers/Elsewhere/issues/33) · [#34](https://github.com/BarneyChambers/Elsewhere/issues/34) · [#52](https://github.com/BarneyChambers/Elsewhere/issues/52)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 07-airport](07-airport.webp)](07-airport.webp) | [![Follow-up 07-airport](07-airport-after.webp)](07-airport-after.webp) |

- [#33](https://github.com/BarneyChambers/Elsewhere/issues/33) Eliminate a duplicate taxiway — Overlapping taxiway length fell from 229.995 m to zero in the generated and exported linework. The apron still connects all nine stands and both runways.
- [#34](https://github.com/BarneyChambers/Elsewhere/issues/34) Connect buses to passenger entrances — A main entrance now joins the bus and forecourt. All six walking routes passed across two airports, and cars could not follow either footpath. The terminal outline and door share an OSM node.
- [#52](https://github.com/BarneyChambers/Elsewhere/issues/52) Provide ground service roads to hangars — All six hangars at both tested airports now have private service roads sharing a node with each rear entrance. Public routes still reach the car parks and stay off the service lanes.

## 08 · Old quarter

`#seed=Survey-10e39129&x=-620&y=-381&z=16.86`

[Compare with Malmö old town and the gardens of Kungsparken](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.68/55.604/12.9905) · 0.84 m/px · [#35](https://github.com/BarneyChambers/Elsewhere/issues/35) · [#36](https://github.com/BarneyChambers/Elsewhere/issues/36) · [#37](https://github.com/BarneyChambers/Elsewhere/issues/37) · [#38](https://github.com/BarneyChambers/Elsewhere/issues/38) · [#40](https://github.com/BarneyChambers/Elsewhere/issues/40) · [#42](https://github.com/BarneyChambers/Elsewhere/issues/42) · [#48](https://github.com/BarneyChambers/Elsewhere/issues/48)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 08-ward](08-ward.webp)](08-ward.webp) | [![Follow-up 08-ward](08-ward-after.webp)](08-ward-after.webp) |

- [#35](https://github.com/BarneyChambers/Elsewhere/issues/35) Keep flowerbeds clear of the residence walks — Moved two pairs of flowerbeds. In four residences, all 24 beds clear the paved walks. Approaches remain private.
- [#36](https://github.com/BarneyChambers/Elsewhere/issues/36) Make customer entrances reachable on foot — All 382 premises in the three street views have customer approaches. All 376 checked home approaches remain private. A 289 m walk links the two sampled shop doors.
- [#37](https://github.com/BarneyChambers/Elsewhere/issues/37) Keep benches and play areas clear of pedestrian paths — Retained 66 benches across four test areas with at least 2.2 m clearance. None of the 49 play areas intersected a path. The river town alone had 12 conflicts beforehand.
- [#38](https://github.com/BarneyChambers/Elsewhere/issues/38) Move zebra crossings out of junctions — Moved each reported crossing 12 m along its own street. The nearest other road centreline is now 11.42 m away in the river town and 13.94 m in the shopping district. All 77 crossings in five checked views cleared junctions.
- [#40](https://github.com/BarneyChambers/Elsewhere/issues/40) Measure long road addresses from the local town — Regional roads now count from the local end. The three examples changed from 33523, 25446 and 18823 to 86, 39 and 6. All three districts have zero addresses above 2,000 in their 1.9 km samples.
- [#42](https://github.com/BarneyChambers/Elsewhere/issues/42) Distinguish adjacent roads with duplicate addresses — The two Åkerby streets have separate names. Repeated full addresses in the four sample districts fell from 1,558 to 22 across 22,497 addressed buildings. No remaining repeats were within 200 m of one another in those windows.
- [#48](https://github.com/BarneyChambers/Elsewhere/issues/48) Route across the street at paired pavements — The 1,285.73 m detour is now a direct 8.30 m walk. All 27 pairs of pavements connect at their marked street node in both the route graph and extract with 30 cm snapping, without adding any driving shortcuts.

## 09 · Kedai Kopi Tanjung Harapan

`#seed=Survey-a87bd493&x=-10254022&y=-16991204&z=17.49`

[Compare with Jalan Malioboro commercial district, Yogyakarta](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.12/-7.7955/110.3654) · 0.54 m/px · [#36](https://github.com/BarneyChambers/Elsewhere/issues/36) · [#37](https://github.com/BarneyChambers/Elsewhere/issues/37) · [#38](https://github.com/BarneyChambers/Elsewhere/issues/38) · [#40](https://github.com/BarneyChambers/Elsewhere/issues/40) · [#42](https://github.com/BarneyChambers/Elsewhere/issues/42) · [#47](https://github.com/BarneyChambers/Elsewhere/issues/47) · [#48](https://github.com/BarneyChambers/Elsewhere/issues/48)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 09-shopping](09-shopping.webp)](09-shopping.webp) | [![Follow-up 09-shopping](09-shopping-after.webp)](09-shopping-after.webp) |

- [#36](https://github.com/BarneyChambers/Elsewhere/issues/36) Make customer entrances reachable on foot — All 382 premises in the three street views have customer approaches. All 376 checked home approaches remain private. A 289 m walk links the two sampled shop doors.
- [#37](https://github.com/BarneyChambers/Elsewhere/issues/37) Keep benches and play areas clear of pedestrian paths — Retained 66 benches across four test areas with at least 2.2 m clearance. None of the 49 play areas intersected a path. The river town alone had 12 conflicts beforehand.
- [#38](https://github.com/BarneyChambers/Elsewhere/issues/38) Move zebra crossings out of junctions — Moved each reported crossing 12 m along its own street. The nearest other road centreline is now 11.42 m away in the river town and 13.94 m in the shopping district. All 77 crossings in five checked views cleared junctions.
- [#40](https://github.com/BarneyChambers/Elsewhere/issues/40) Measure long road addresses from the local town — Regional roads now count from the local end. The three examples changed from 33523, 25446 and 18823 to 86, 39 and 6. All three districts have zero addresses above 2,000 in their 1.9 km samples.
- [#42](https://github.com/BarneyChambers/Elsewhere/issues/42) Distinguish adjacent roads with duplicate addresses — The two Åkerby streets have separate names. Repeated full addresses in the four sample districts fell from 1,558 to 22 across 22,497 addressed buildings. No remaining repeats were within 200 m of one another in those windows.
- [#47](https://github.com/BarneyChambers/Elsewhere/issues/47) Scale zebra markings to their painted road width — Paint now spans 23.90 CSS pixels across the 27 px road at the original camera, up from 10.62. Checked 60 combinations of road width, zoom and display scale.
- [#48](https://github.com/BarneyChambers/Elsewhere/issues/48) Route across the street at paired pavements — The 1,285.73 m detour is now a direct 8.30 m walk. All 27 pairs of pavements connect at their marked street node in both the route graph and extract with 30 cm snapping, without adding any driving shortcuts.

## 10 · Suka Utara

`#seed=Survey-8dfade37&x=-18216&y=327378&z=18.87`

[Compare with Pasar Baru shopping lanes, Jakarta](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#18.51/-6.1652/106.8341) · 0.21 m/px · [#36](https://github.com/BarneyChambers/Elsewhere/issues/36) · [#39](https://github.com/BarneyChambers/Elsewhere/issues/39) · [#42](https://github.com/BarneyChambers/Elsewhere/issues/42) · [#48](https://github.com/BarneyChambers/Elsewhere/issues/48)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 10-street](10-street.webp)](10-street.webp) | [![Follow-up 10-street](10-street-after.webp)](10-street-after.webp) |

- [#36](https://github.com/BarneyChambers/Elsewhere/issues/36) Make customer entrances reachable on foot — All 382 premises in the three street views have customer approaches. All 376 checked home approaches remain private. A 289 m walk links the two sampled shop doors.
- [#39](https://github.com/BarneyChambers/Elsewhere/issues/39) Give grid streets numeric addresses on both arms — The 185 addresses in Suka Utara are distinct and numeric. Across the 1.9 km square, numbers ending in A fell from 7,637 to 101 of 11,622. Riverbank and avenue numbering still permits suffixes.
- [#42](https://github.com/BarneyChambers/Elsewhere/issues/42) Distinguish adjacent roads with duplicate addresses — The two Åkerby streets have separate names. Repeated full addresses in the four sample districts fell from 1,558 to 22 across 22,497 addressed buildings. No remaining repeats were within 200 m of one another in those windows.
- [#48](https://github.com/BarneyChambers/Elsewhere/issues/48) Route across the street at paired pavements — The 1,285.73 m detour is now a direct 8.30 m walk. All 27 pairs of pavements connect at their marked street node in both the route graph and extract with 30 cm snapping, without adding any driving shortcuts.

## Street-level checks

These close-ups show details that are small or invisible at the original zoom. Each pair covers the same 945 × 594 pixels of map in the two builds. Select an image to enlarge it.

| Check | Before · `071d4e9` | After · `c1cf530` |
| --- | --- | --- |
| **[Shore frontage · #32](https://github.com/BarneyChambers/Elsewhere/issues/32)**<br>Compare the plots that lead to the water.<br>View 06 · `-21448752.93, 4039858.89` · z18.56 | [![Shore frontage before](detail-shore.webp)](detail-shore.webp) | [![Shore frontage after](detail-shore-after.webp)](detail-shore-after.webp) |
| **[Airport forecourt · #34](https://github.com/BarneyChambers/Elsewhere/issues/34)**<br>Follow the walk from the terminal door to the bus stop.<br>View 07 · `21217, 6492` · z18.37 | [![Airport forecourt before](detail-terminal.webp)](detail-terminal.webp) | [![Airport forecourt after](detail-terminal-after.webp)](detail-terminal-after.webp) |
| **[Formal garden · #35](https://github.com/BarneyChambers/Elsewhere/issues/35)**<br>Look for paths running through flowerbeds.<br>View 08 · `-540, -480` · z18.44 | [![Formal garden before](detail-residence.webp)](detail-residence.webp) | [![Formal garden after](detail-residence-after.webp)](detail-residence-after.webp) |
| **[Park paths · #37](https://github.com/BarneyChambers/Elsewhere/issues/37)**<br>Check where the park walks cross the play equipment.<br>View 05 · `12642465.47, 5493439.08` · z18.81 | [![Park paths before](detail-play.webp)](detail-play.webp) | [![Park paths after](detail-play-after.webp)](detail-play-after.webp) |
| **[Zebra crossing · #38](https://github.com/BarneyChambers/Elsewhere/issues/38)**<br>Follow the crossing away from the middle of the junction.<br>View 09 · `-10253848.4, -16991250.59` · z19 | [![Zebra crossing before](detail-zebra.webp)](detail-zebra.webp) | [![Zebra crossing after](detail-zebra-after.webp)](detail-zebra-after.webp) |
| **[Regional frontage · #40](https://github.com/BarneyChambers/Elsewhere/issues/40)**<br>Read the numbers on the houses facing the regional road.<br>View 05 · `12643349, 5495203` · z19 | [![Regional frontage before](detail-street.webp)](detail-street.webp) | [![Regional frontage after](detail-street-after.webp)](detail-street-after.webp) |
| **[Street names · #42](https://github.com/BarneyChambers/Elsewhere/issues/42)**<br>Compare the street signs on the two nearby residential roads.<br>View 08 · `-1052, -453` · z18.71 | [![Street names before](detail-streetnames.webp)](detail-streetnames.webp) | [![Street names after](detail-streetnames-after.webp)](detail-streetnames-after.webp) |

### How often did an address repeat?

Run `node tools/address-audit.mjs 3` in the checkout to count addresses in 32 squares, each 1.9 km across. The study covers views 04–10 and 25 additional seeds. Each square is counted independently. A repeat is a second or subsequent building footprint with the same city, street and house number. A shop point sharing an address with its building does not count.

| Measure | Before | After |
| --- | ---: | ---: |
| Addressed buildings | 115,200 | 113,797 |
| Repeated addresses | 8,608 | 601 |
| Repeats less than 200 m from an earlier match | 765 | 6 |
| Numbers ending in A | 16,990 | 2,869 |
| Numbers above 2,000 | 437 | 96 |

The coastal fixes changed which buildings fit, so the two totals differ. Views 05, 08, 09 and 10 provide a separate comparison with 22,497 buildings in both builds. Repeats fell from 1,558 to 22, including a drop from 318 to zero for nearby matches. Repeated numbers can be legitimate. The counts flag locations worth checking.

### Further coastal checks

The harbour inset in [Заречинск](coast-access.webp) exposed two named roads sharing 316 m of pavement. A [small playground overhang](school-context.webp) prompted a check of 37 coastal towns. Two clearer examples show the school boundary in [برج البحر](school-close.webp) and [Colegio Buen de Mar](school-other.webp). These four insets show build `c1cf530`.

### Transport and water diagnostics

These follow-up comparisons use the same build as the inset above. The previews help explain the local setting. Distances and connectivity come from the generated features and export.

| Elsewhere | Reference at matching scale | What to inspect |
| --- | --- | --- |
| [Coastal trunks](check-bay-trunk.webp) | [Promenade des Anglais, Nice](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#13.61/43.6912/7.26045) | Look for the two clipped ends of Р-41, 2.26 km apart. [Р-6](check-bay-primary.webp) shows a second gap.<br>`#seed=Survey-951a746e&x=-58794&y=329866&z=14.43` |
| [Enclosed water](check-diamond.webp) | [Pond and paths in Zelenogradsk](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.41/54.963/20.48932) | The four-sided blue pool in the housing block covers a quarter of the area found by sampling the same field at one metre.<br>`#seed=Survey-6b2d9feb&x=-21448752.93&y=4039858.89&z=18.56` |
| [Zebra markings](check-cross.webp) | [Malioboro, Yogyakarta](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#18.63/-7.7955/110.3654) | The seven stripes at pixel (688, 483) span 10.6 px on a 27 px street.<br>`#seed=Survey-a87bd493&x=-10253848.4&y=-16991250.59&z=19` |
| [Pedestrian routes](check-walk.webp) | [Central Zagazig](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.9/30.5895/31.5031) | The two separate pavements on the southern riverbank are 8.3 m apart at the marked crossing.<br>`#seed=Survey-986148f6&x=12641728.66&y=5494413.8&z=18.47` |
| [Subway termini](check-tails.webp) | [South of Copenhagen, M1 approaching Vestamager](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#11.53/55.632/12.582) | Follow T3 from the forest towards the city. Its first stop is 7.55 km from the tunnel end.<br>`#seed=Survey-951a746e&x=-68760&y=337012&z=12.71` |
| [Subway junctions](check-underground.webp) | [Green and red lines, Prague](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.52/50.08/14.43) | A shared node between T2 and T3 lies at the map centre. The nearest station is 578 m away. Inspect the export to see the connection.<br>`#seed=Survey-951a746e&x=-62460.49&y=327295.68&z=16.51` |
| [Shared approach](check-merge.webp) | [Roads at a suburban junction near Odesa](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.47/46.478/30.647) | Two arterial roads serving Озероречье travel within 10 m of one another for the last 208 m.<br>`#seed=Survey-951a746e&x=-23762.39&y=317561.86&z=16.36` |
| [Service roads](check-hangars.webp) | [Malpensa apron and service roads](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.29/45.619/8.718) | Three hangars appear on this side of the airfield. The service road ends near the car park.<br>`#seed=Survey-60582809&x=20789&y=5562&z=16.16` |
| [Railway terminus](rail-end.webp) | [Approach to Odesa-Holovna](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.31/46.46672/30.7406) | The last stretch of the railway overlaps a residential street at an angle of 5.16°.<br>`#seed=Survey-951a746e&x=-24343.07&y=313786.3&z=18.2` |

A follow-up check in another seed found two crossings only 1.46 m apart. See the [town overview](rail-overview.webp) and [junction detail](rail-inset.webp) in `tidal-11` at `x=142011.56&y=298496.73&z=18.11`. Compare the [approach to Penzance](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.55/50.12176/-5.53266) at the scale of the overview.

The same [town](rail-overview-after.webp) and [junction](rail-inset-after.webp) after the change retain the roads and houses. The track now ends near its last station. At `#seed=tidal-11&x=141247.36&y=299635.02&z=18.3`, the small crossbar on the rail is a shared [railway buffer stop](https://wiki.openstreetmap.org/wiki/Tag:railway%3Dbuffer_stop) in the OSM export. [Tests](../../../tests/rail-termini.test.js) cover road access, stations and the shared node.

### Repeat the checks

`node tools/pedestrian-audit.mjs 3` checks five 1.56 km squares with a 90 m margin. It found 47 crossing points and 26 with two existing public pavements. With a 30 cm snapping tolerance, 24 of those walks exceeded three times the direct distance. Eight exceeded 100 m. A route can vary with the size of the graph.

`node tools/metro-audit.mjs 24` checks a bay city and an inland city in each of 24 seeds. Use `--detail` after `24` for the individual coordinates. The initial sample had 26 coastal artery splits, 16 subway sections with fewer than two stations and 13 approaches where roads remained within 10 m for at least 100 m. Review each case in context. For example, short sidings and closely spaced parallel carriageways can both be legitimate.

### Can residents leave the neighbourhood?

| Check | Before · `2632ccd9` | After · `7f9ee289` |
| --- | --- | --- |
| The link to N-20 | [![A group of ten disconnected streets](fringe-group.webp)](fringe-group.webp) | [![A new side street connects the houses to N-20](fringe-group-after.webp)](fringe-group-after.webp) |
| The waterfront bend | [![An isolated turning head on the shore](strand-lane.webp)](strand-lane.webp) | [![The street follows a strip of dry land](strand-lane-after.webp)](strand-lane-after.webp) |

The first example is in `tidal-5` at `x=4089.49&y=344487.22&z=16.39`. Compare the [wooded hillside beside Oviedo](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.58/43.377/-5.864). Keeping one section of the original street plan lets a driver or a pedestrian reach N-20 in 102 m from the selected corner. All ten streets in this group remain.

The second example is in the original bay city at `#seed=Survey-951a746e&x=-57907.99&y=329155.07&z=17.92`. Compare [the waterfront at Odesa](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.03/46.4367/30.77). The old shoreline setback removed 80 m of a dry street. The [regression checks](../../../tests/fringe-access.test.js) sample both verges and keep a genuine inlet open.

At 276 original rail endpoints across 48 cities, we looked for public streets within 480 m that could reach neither a road outside the ward network nor the edge of the 3.2 km survey square. The number fell from 27 of 7,741 to zero of 7,739. Larger windows around the affected sites found eleven groups containing forty streets. We confirmed a route in each direction from every street midpoint. These counts cover the surveyed windows.
