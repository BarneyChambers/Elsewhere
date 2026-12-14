# Map review 01

[All reviews](../) · [Issue tracker](https://github.com/BarneyChambers/Elsewhere/issues)

Captured on 2026-12-14 at 03:46 UTC using a 1280 × 820 browser window. A repeatable random draw selects a different location at each of ten scales or settings. The review uses the same seed and camera for follow-up images.

Use the camera fragment after the filename in the address bar of the offline viewer. Coordinates are game metres and the last value is zoom. The OpenMapTiles links give the approximate equivalent ground scale at the chosen latitude. Compare land use, connectivity and which details are legible at that scale. The fictional and real areas have different histories and local conditions.

All embedded images come from Elsewhere. The real-world [OpenMapTiles](https://openmaptiles.org/) references use data by [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and are hosted by the project.

The follow-up uses commit `07659cd4` and viewer checksum `43f5590823d9`. Each pair uses the same seed, zoom and camera.

## 01 · Oakwood Sea

`#seed=Survey-7db42ee9&x=944033&y=574509&z=4.16`

[Compare with Mediterranean, Tyrrhenian Sea](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#3.42/40.2/12.5) · 5593.91 m/px · [#1](https://github.com/BarneyChambers/Elsewhere/issues/1) · [#14](https://github.com/BarneyChambers/Elsewhere/issues/14)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 01-world](01-world.webp)](01-world.webp) | [![Follow-up 01-world](01-world-after.webp)](01-world-after.webp) |

- [#1](https://github.com/BarneyChambers/Elsewhere/issues/1) Remove square seams from continuous open water — The visible seam fell from 456 discoloured pixels to zero, and the same 16,616-pixel water sample was uniform on screen and in PNG exports before and after a 37 px pan.
- [#14](https://github.com/BarneyChambers/Elsewhere/issues/14) Add a country and capital hierarchy to the continental view — The original viewport now has 34 country names and 36 national capitals available to label. All 804 names in a wider survey matched real capitals, with no sampled border points out at sea.

## 02 · Highland

`#seed=Survey-b44b0f74&x=1339889&y=7457016&z=8.07`

[Compare with Alps, Bolzano](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#7.18/46.49/11.35) · 372.12 m/px · [#12](https://github.com/BarneyChambers/Elsewhere/issues/12) · [#13](https://github.com/BarneyChambers/Elsewhere/issues/13)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 02-biome](02-biome.webp)](02-biome.webp) | [![Follow-up 02-biome](02-biome-after.webp)](02-biome-after.webp) |

- [#12](https://github.com/BarneyChambers/Elsewhere/issues/12) Show prominent mountain summits at regional scale — This alpine view now contains 56 candidate peaks with persistent names and elevations. Tests cover local maxima, neighbouring queries and the absence of peaks on the flat starting plain.
- [#13](https://github.com/BarneyChambers/Elsewhere/issues/13) Account for topography when aligning fast mountain routes — On the alpine sample, 500 m sections with more than 125 m of terrain change dropped from 136 to 35, retaining all 40 route endpoints. This measures terrain changes beneath the road. The model has no engineered vertical profile.

## 03 · सूरजतीर्थ

`#seed=Survey-00af9e7b&x=7372&y=-4104&z=11.76`

[Compare with Delhi, north of central district](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#11.22/28.668/77.234) · 28.83 m/px · [#9](https://github.com/BarneyChambers/Elsewhere/issues/9) · [#16](https://github.com/BarneyChambers/Elsewhere/issues/16) · [#17](https://github.com/BarneyChambers/Elsewhere/issues/17) · [#18](https://github.com/BarneyChambers/Elsewhere/issues/18)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 03-metro](03-metro.webp)](03-metro.webp) | [![Follow-up 03-metro](03-metro-after.webp)](03-metro-after.webp) |

- [#9](https://github.com/BarneyChambers/Elsewhere/issues/9) Keep the collector network connected in metropolitan overview maps — At zoom 11.76 the inland and bay views went from 1,680 and 1,366 unsupported collector ends to zero across 7,200 in-frame endpoints, with both zoom 16 driving graphs unchanged.
- [#16](https://github.com/BarneyChambers/Elsewhere/issues/16) Keep substantial green spaces visible at metropolitan zoom — At revision 79c6e3b the city view gained 187 parks covering 5.724 km². Tests check the same shapes and names from city to street zoom.
- [#17](https://github.com/BarneyChambers/Elsewhere/issues/17) Distinguish short local connectors from numbered national corridors — Review 02 removed 17 short national references. The test preserves 206 connector alignments and 11 through routes.
- [#18](https://github.com/BarneyChambers/Elsewhere/issues/18) Vary street and block density across downtown districts — The median street length in 12 centre windows fell from 18.52 to 15.29 km/km². The changes preserve the original markets, aligned street grids and large landmark reservations.

## 04 · গোপালগঞ্জ

`#seed=Survey-8d8afa50&x=-6695&y=-23010&z=13.67`

[Compare with Rural edge north of Kolkata, West Bengal](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#13.2/22.894/88.517) · 7.67 m/px · [#7](https://github.com/BarneyChambers/Elsewhere/issues/7)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 04-village](04-village.webp)](04-village.webp) | [![Follow-up 04-village](04-village-after.webp)](04-village-after.webp) |

- [#7](https://github.com/BarneyChambers/Elsewhere/issues/7) Join rural track chains to local roads and remove floating fragments — All 19 sampled tracks now join real roads to field corners with no obstacle crossings, and their geometry agrees across independent zoom 13, 14 and 15 queries.

## 05 · Roseton

`#seed=Survey-fe0e1d55&x=-54632&y=-99242&z=15.25`

[Compare with Winchester, Hampshire](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.23/51.072/-1.321) · 2.57 m/px · [#2](https://github.com/BarneyChambers/Elsewhere/issues/2)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 05-town](05-town.webp)](05-town.webp) | [![Follow-up 05-town](05-town-after.webp)](05-town-after.webp) |

- [#2](https://github.com/BarneyChambers/Elsewhere/issues/2) Space repeated street labels across adjoining road segments — Roseton’s closest pair of identical labels went from 82 to 218 px apart, with Cherry Street appearing twice and Oak Road three times.

## 06 · Rydstad Coast

`#seed=Survey-ca4a6c3c&x=279455&y=-176824&z=13.83`

[Compare with Varberg, Swedish headland](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.6/57.106/12.235) · 6.87 m/px · [#8](https://github.com/BarneyChambers/Elsewhere/issues/8)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 06-coast](06-coast.webp)](06-coast.webp) | [![Follow-up 06-coast](06-coast-after.webp)](06-coast-after.webp) |

- [#8](https://github.com/BarneyChambers/Elsewhere/issues/8) Finish clipped town arterials at junctions instead of open fields — All eight previously loose arterial ends in Sjösjö and Skäryd now meet real junctions, with four served tails retained as local streets and 452 frontage access paths verified across three towns.

## 07 · अशोकपट्टी हवाई अड्डा

`#seed=Survey-fc3c2768&x=-8789&y=21067&z=14.27`

[Compare with Delhi, Indira Gandhi International Airport](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#13.73/28.553/77.102) · 5.06 m/px · [#11](https://github.com/BarneyChambers/Elsewhere/issues/11)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 07-airport](07-airport.webp)](07-airport.webp) | [![Follow-up 07-airport](07-airport-after.webp)](07-airport-after.webp) |

- [#11](https://github.com/BarneyChambers/Elsewhere/issues/11) Differentiate airport infields, aprons and terminal grounds — Seven infields cover 47.7% of the single-runway site and 19 cover 44.4% of the dual-runway site, with no overlap into paved corridors, terminals or aprons and matching exported land use.

## 08 · Garden suburb

`#seed=Survey-22e0779f&x=2688&y=7062&z=16.55`

[Compare with Alvalade, Lisbon](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.84/38.755/-9.144) · 1.04 m/px · [#4](https://github.com/BarneyChambers/Elsewhere/issues/4) · [#5](https://github.com/BarneyChambers/Elsewhere/issues/5) · [#15](https://github.com/BarneyChambers/Elsewhere/issues/15)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 08-ward](08-ward.webp)](08-ward.webp) | [![Follow-up 08-ward](08-ward-after.webp)](08-ward-after.webp) |

- [#4](https://github.com/BarneyChambers/Elsewhere/issues/4) Show one-way travel direction on street maps — All 17 arrows drawn on 13 one-way sections in views 08–10 pointed along the correct street direction, and layer, bend, reversal and short-link tests passed.
- [#5](https://github.com/BarneyChambers/Elsewhere/issues/5) Give nearby independent shops distinguishable names — Matching venue-name pairs within 250 m fell from 92 to one across 916 Portuguese, English and Italian venues, and the three sample restaurants now have distinct names in Nearby, GeoJSON and OSM XML.
- [#15](https://github.com/BarneyChambers/Elsewhere/issues/15) Disambiguate intersecting streets with identical house numbers — Review 02 gave the intersecting branches distinct Portuguese names. All four properties now have different addresses in the map, Nearby and both exports.

## 09 · Olden House

`#seed=Survey-10d7022a&x=797&y=192&z=16.34`

[Compare with Washington, Executive Mansion](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.62/38.8977/-77.0365) · 1.21 m/px · [#4](https://github.com/BarneyChambers/Elsewhere/issues/4) · [#5](https://github.com/BarneyChambers/Elsewhere/issues/5) · [#6](https://github.com/BarneyChambers/Elsewhere/issues/6)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 09-landmark](09-landmark.webp)](09-landmark.webp) | [![Follow-up 09-landmark](09-landmark-after.webp)](09-landmark-after.webp) |

- [#4](https://github.com/BarneyChambers/Elsewhere/issues/4) Show one-way travel direction on street maps — All 17 arrows drawn on 13 one-way sections in views 08–10 pointed along the correct street direction, and layer, bend, reversal and short-link tests passed.
- [#5](https://github.com/BarneyChambers/Elsewhere/issues/5) Give nearby independent shops distinguishable names — Matching venue-name pairs within 250 m fell from 92 to one across 916 Portuguese, English and Italian venues, and the three sample restaurants now have distinct names in Nearby, GeoJSON and OSM XML.
- [#6](https://github.com/BarneyChambers/Elsewhere/issues/6) Connect customer car parks to real streets or skip unusable plots — Of 26 previously isolated customer lots, 25 retained a clear route to a public street within 5 cm snap tolerance and one unusable lot was omitted.

## 10 · Costa di Sopra

`#seed=Survey-6fa9cce3&x=78&y=186&z=18.41`

[Compare with Parco delle Basiliche, Milan](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.54/45.4584/9.1816) · 0.29 m/px · [#3](https://github.com/BarneyChambers/Elsewhere/issues/3) · [#4](https://github.com/BarneyChambers/Elsewhere/issues/4) · [#5](https://github.com/BarneyChambers/Elsewhere/issues/5) · [#10](https://github.com/BarneyChambers/Elsewhere/issues/10)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 10-street](10-street.webp)](10-street.webp) | [![Follow-up 10-street](10-street-after.webp)](10-street-after.webp) |

- [#3](https://github.com/BarneyChambers/Elsewhere/issues/3) Keep park trees clear of walking paths and neighbouring trunks — Six parks retained 125 trees while close pairs dropped from 11 to zero and trees within 2 m of paths dropped from 20 to zero.
- [#4](https://github.com/BarneyChambers/Elsewhere/issues/4) Show one-way travel direction on street maps — All 17 arrows drawn on 13 one-way sections in views 08–10 pointed along the correct street direction, and layer, bend, reversal and short-link tests passed.
- [#5](https://github.com/BarneyChambers/Elsewhere/issues/5) Give nearby independent shops distinguishable names — Matching venue-name pairs within 250 m fell from 92 to one across 916 Portuguese, English and Italian venues, and the three sample restaurants now have distinct names in Nearby, GeoJSON and OSM XML.
- [#10](https://github.com/BarneyChambers/Elsewhere/issues/10) Use a local numbering origin for long urban avenues — Avenue numbers on the Viale Dante sample now run from 20 to 100, down from 10,956 to 11,036. The two sides keep distinct number parity and the origin survives clipping.
