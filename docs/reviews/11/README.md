# Map review 11

[All reviews](../) · [Issue tracker](https://github.com/BarneyChambers/Elsewhere/issues)

Captured on 2026-12-14 at 13:45 UTC using a 1280 × 820 browser window. A repeatable random draw selects a different location at each of ten scales or settings. The review uses the same seed and camera for follow-up images.

Use the camera fragment after the filename in the address bar of the offline viewer. Coordinates are game metres and the last value is zoom. The OpenMapTiles links give the approximate equivalent ground scale at the chosen latitude. Compare land use, connectivity and which details are legible at that scale. The fictional and real areas have different histories and local conditions.

All embedded images come from Elsewhere. The real-world [OpenMapTiles](https://openmaptiles.org/) references use data by [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and are hosted by the project.

The follow-up uses commit `49e056b2` and viewer checksum `6e08ea77d8a6`. Each pair uses the same seed, zoom and camera.

## 01 · دار الذهب

`#seed=Survey-8efbdceb&x=-17991476&y=-708203&z=4.32`

[Compare with Eastern Mediterranean, Anatolia and West Asia](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#3.68/34.8/37.4) · 5006.69 m/px · [#130](https://github.com/BarneyChambers/Elsewhere/issues/130)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 01-world](01-world.webp)](01-world.webp) | [![Follow-up 01-world](01-world-after.webp)](01-world-after.webp) |

- [#130](https://github.com/BarneyChambers/Elsewhere/issues/130) Keep maritime boundary loops anchored to islands at atlas scale — The original atlas view now has 12 closed limits, all anchored to land, down from 49. The closer view has 9 instead of 27. Five independent coasts retained 18 valid loops and no unsupported ones. Tests cover adjacent sheets, island holes, actual land and the boundary toggle.

## 02 · Savanna

`#seed=Survey-81b1dcd4&x=3810504&y=2422700&z=9.31`

[Compare with Extremadura pasture and oak country around Cáceres](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#8.58/39.54/-6.38) · 157.55 m/px · [#131](https://github.com/BarneyChambers/Elsewhere/issues/131)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 02-biome](02-biome.webp)](02-biome.webp) | [![Follow-up 02-biome](02-biome-after.webp)](02-biome-after.webp) |

- [#131](https://github.com/BarneyChambers/Elsewhere/issues/131) Use local water geography when naming coastal settlements — All 95 settlements stayed in place in the original inland view. Explicit nautical names fell from 15 to zero. Independent windows retained names on actual shores, at ports and near rivers and lakes.

## 03 · Santa Cruz do Campo

`#seed=Survey-6d03dc1b&x=-2658&y=304235&z=10.43`

[Compare with Rio de Janeiro and Guanabara Bay](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#9.96/-22.877/-43.185) · 72.49 m/px · [#132](https://github.com/BarneyChambers/Elsewhere/issues/132)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 03-metro](03-metro.webp)](03-metro.webp) | [![Follow-up 03-metro](03-metro-after.webp)](03-metro-after.webp) |

- [#132](https://github.com/BarneyChambers/Elsewhere/issues/132) Smooth the right-angle transition from Estrada do Sol onto the A2 — The 90.31° corner on the A2 now has a 30 km/h curve and an 80 km/h taper. Eight directed trips passed and no conflicts were found among 1,634 buildings and local roads at three scales. Across five windows 50 approaches now have at most 14.76° deflection per vertex. Four others had more than one arm and were assessed in #134.

## 04 · Piano di Levante

`#seed=Survey-fcff897e&x=9398702&y=11523700&z=14.48`

[Compare with Möðrudalur, isolated Icelandic highland settlement](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.86/65.374/-15.883) · 4.38 m/px · [#133](https://github.com/BarneyChambers/Elsewhere/issues/133)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 04-village](04-village.webp)](04-village.webp) | [![Follow-up 04-village](04-village-after.webp)](04-village-after.webp) |

- [#133](https://github.com/BarneyChambers/Elsewhere/issues/133) Give populated one-road villages an inhabited street frontage — Piano di Levante now has 30 homes and two workshops, with 8,397 m² of residential floorspace. All 32 street-to-door checks passed, retaining the private parts of the walks. In 104 villages across eight biomes the count with no homes dropped from two to zero.

## 05 · Loma Nueva

`#seed=Survey-f7d31c3c&x=-21782708&y=-17295222&z=13.57`

[Compare with Medina del Campo, Castile](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.8/41.308/-4.917) · 8.22 m/px · [#134](https://github.com/BarneyChambers/Elsewhere/issues/134)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 05-town](05-town.webp)](05-town.webp) | [![Follow-up 05-town](05-town-after.webp)](05-town-after.webp) |

- [#134](https://github.com/BarneyChambers/Elsewhere/issues/134) Separate high-speed motorway movements at the Loma Nueva junction — Loma Nueva now has staged slowdown and a 25 km/h one-way roundabout. All 12 directed trips passed at four zooms. A-1 to A-40 spans 419.69 m. Across five 362 km windows the number of high-speed multi-arm terminals fell from 112 to zero. Constrained banks keep slower at-grade junctions.

## 06 · Бороворечье

`#seed=Survey-56b607d7&x=18242634&y=-18096231&z=15.24`

[Compare with Sochi marina and seafront](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.42/43.5791/39.718) · 2.58 m/px · [#135](https://github.com/BarneyChambers/Elsewhere/issues/135)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 06-coast](06-coast.webp)](06-coast.webp) | [![Follow-up 06-coast](06-coast-after.webp)](06-coast-after.webp) |

- [#135](https://github.com/BarneyChambers/Elsewhere/issues/135) Keep residential zoning off unreachable vacant plots along the south cove — All three unreachable zones and the isolated shed disappeared from the original cove. A 46-scene check counted 1,648 residential polygons after the change, down from 1,668. Remote empty plots fell from 18 to zero, sheds-only plots from three to zero. All 19,978 other structures survived.

## 07 · Exit 18

`#seed=Survey-eaa4c681&x=3821&y=9119&z=15.05`

[Compare with Katy Freeway at Heights Boulevard and Yale Street, Houston](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.49/29.7764/-95.3985) · 2.95 m/px · [#136](https://github.com/BarneyChambers/Elsewhere/issues/136)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 07-interchange](07-interchange.webp)](07-interchange.webp) | [![Follow-up 07-interchange](07-interchange-after.webp)](07-interchange-after.webp) |

- [#136](https://github.com/BarneyChambers/Elsewhere/issues/136) Carry pedestrian pavements across the М-14 overpass at exit 18 — Trips on either side of exit 18 now take 42.173 m on the deck, down from 1,085.014 m and 745.334 m. Six additional frames contained 52 raised pavements with both ends joined. The checks include vehicle restrictions, the separate grade levels in XML and three crops.

## 08 · Mixed neighbourhood

`#seed=Survey-f1900bf6&x=-1931&y=-387&z=16.83`

[Compare with Shalimar Gardens, Lahore](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#16.25/31.5856/74.3817) · 0.86 m/px · [#137](https://github.com/BarneyChambers/Elsewhere/issues/137)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 08-ward](08-ward.webp)](08-ward.webp) | [![Follow-up 08-ward](08-ward-after.webp)](08-ward-after.webp) |

- [#137](https://github.com/BarneyChambers/Elsewhere/issues/137) Represent the garden entrance where a formal residence walk meets the rear wall — All ten residences now share wall vertices with both private entrances and their walks. Seventy walks retained their geometry, IDs and tags. Maximum footprint area change was below 0.000001 m². The original 930.491 m of walks remain private where required.

## 09 · Menara Tegal Wangi

`#seed=Survey-ce34989c&x=-109996&y=285949&z=17.55`

[Compare with Monas and Merdeka Square, Jakarta](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.19/-6.1746/106.827) · 0.52 m/px · [#138](https://github.com/BarneyChambers/Elsewhere/issues/138)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 09-landmark](09-landmark.webp)](09-landmark.webp) | [![Follow-up 09-landmark](09-landmark-after.webp)](09-landmark-after.webp) |

- [#138](https://github.com/BarneyChambers/Elsewhere/issues/138) Describe observation tower supports without orphan building parts — Ten towers between 173 and 411 m now have 40 stone columns, down from 40 unsupported building parts to zero. All 50 walks retained their IDs and geometry. XML for the 408 m sample has one named tower and four columns. The entrance walks remain 168.483 m and 180.185 m.

## 10 · Campo Blanco

`#seed=Survey-87f89cf3&x=-66&y=72&z=17.81`

[Compare with Justicia shopping streets, Madrid](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.06/40.424/-3.697) · 0.44 m/px · [#139](https://github.com/BarneyChambers/Elsewhere/issues/139)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 10-street](10-street.webp)](10-street.webp) | [![Follow-up 10-street](10-street-after.webp)](10-street-after.webp) |

- [#139](https://github.com/BarneyChambers/Elsewhere/issues/139) Label named service alleys that carry street addresses in Campo Blanco — Both names now appear in full renders of the reported streets. Across 11 centres 241 of 247 public named alleys and 155 of 158 named service streets fit at z18.5, matching the geometry controls. Neither class had any labels before. Private, parking and driveway controls stay hidden.
