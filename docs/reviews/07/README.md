# Map review 07

[All reviews](../) · [Issue tracker](https://github.com/BarneyChambers/Elsewhere/issues)

Captured on 2026-12-14 at 09:45 UTC using a 1280 × 820 browser window. A repeatable random draw selects a different location at each of ten scales or settings. The review uses the same seed and camera for follow-up images.

Use the camera fragment after the filename in the address bar of the offline viewer. Coordinates are game metres and the last value is zoom. The OpenMapTiles links give the approximate equivalent ground scale at the chosen latitude. Compare land use, connectivity and which details are legible at that scale. The fictional and real areas have different histories and local conditions.

All embedded images come from Elsewhere. The real-world [OpenMapTiles](https://openmaptiles.org/) references use data by [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and are hosted by the project.

The follow-up uses commit `2e92f006` and viewer checksum `886c85ea5c02`. Each pair uses the same seed, zoom and camera.

## 01 · Norhaven

`#seed=Survey-f327cf18&x=12247378&y=6143696&z=5.36`

[Compare with Eastern North America, Atlantic shelf and Appalachians](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#4.57/42.2/-76.3) · 2434.89 m/px

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 01-world](01-world.webp)](01-world.webp) | [![Follow-up 01-world](01-world-after.webp)](01-world-after.webp) |

## 02 · Desert

`#seed=Survey-95354931&x=-6094019&y=1729490&z=7.65`

[Compare with Mangystau, the Caspian Desert coast near Aktau](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#6.8/44.67/51.83) · 497.88 m/px · [#95](https://github.com/BarneyChambers/Elsewhere/issues/95)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 02-biome](02-biome.webp)](02-biome.webp) | [![Follow-up 02-biome](02-biome-after.webp)](02-biome-after.webp) |

- [#95](https://github.com/BarneyChambers/Elsewhere/issues/95) Show connecting roads for isolated desert cities — Seventeen intercity links are visible at zoom 7, up from four. All six missing road references now connect across 178.79 km of existing geometry. The alignment matches zoom 8, where the frame shows 108 links. First visits to the region take more time to generate these routes.

## 03 · Göteborg

`#seed=Survey-8602edb7&x=8856&y=-1341&z=10.19`

[Compare with Greater Stockholm and the Mälaren corridor](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#8.87/59.33/18.07) · 85.61 m/px

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 03-metro](03-metro.webp)](03-metro.webp) | [![Follow-up 03-metro](03-metro-after.webp)](03-metro-after.webp) |

## 04 · Puncak Maju

`#seed=Survey-27879f9c&x=-17694777&y=-10496015&z=12.93`

[Compare with Sumbawa, fields and villages southeast of Sumbawa Besar](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.56/-8.585/117.526) · 12.81 m/px · [#96](https://github.com/BarneyChambers/Elsewhere/issues/96)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 04-village](04-village.webp)](04-village.webp) | [![Follow-up 04-village](04-village-after.webp)](04-village-after.webp) |

- [#96](https://github.com/BarneyChambers/Elsewhere/issues/96) Scale apartment heights and frequency to village size — Puncak Maju kept all 136 homes. Apartment buildings fell from 53 to eight, with none over four storeys. A 72-village panel kept 6,483 homes with 101 apartment buildings, down from 1,401. All 162 examples of five or more storeys cleared.

## 05 · हरिग्राम

`#seed=Survey-278a9113&x=-15133201&y=9202200&z=14.91`

[Compare with Kathgodam and northeast Haldwani, Uttarakhand](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.36/29.249/79.543) · 3.25 m/px · [#97](https://github.com/BarneyChambers/Elsewhere/issues/97) · [#98](https://github.com/BarneyChambers/Elsewhere/issues/98)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 05-town](05-town.webp)](05-town.webp) | [![Follow-up 05-town](05-town-after.webp)](05-town-after.webp) |

- [#97](https://github.com/BarneyChambers/Elsewhere/issues/97) Represent shared mainline tracks once at the station — Two duplicate spans measuring 405.92 m now each appear once. All four named lines still use the station. The 300 m XML extract has 12 distinct rail node pairs with no duplicates. Even a 12 m crop keeps four route relations. A test also checks the order of shared track across a viaduct.
- [#98](https://github.com/BarneyChambers/Elsewhere/issues/98) Give mainline stations a platform and walking access — Harigram has an 18.86 m public walk to a boarding point 5 m from the station marker. The previous nearest path was 33.64 m away. All 23 pinned stations plus Harigram and Älvstad had clear walks to a separate boarding point, found even with a 10 cm search radius. A flooded approach stayed closed.

## 06 · Уралоградск

`#seed=Survey-52b668ea&x=12117421&y=17394285&z=15.3`

[Compare with Balaklava harbour and seafront streets](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.46/44.4995/33.5993) · 2.48 m/px · [#90](https://github.com/BarneyChambers/Elsewhere/issues/90)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 06-coast](06-coast.webp)](06-coast.webp) | [![Follow-up 06-coast](06-coast-after.webp)](06-coast-after.webp) |

- [#90](https://github.com/BarneyChambers/Elsewhere/issues/90) Fit the marina and its entrance to the actual cove — The basin now occupies 23,542 m² of water. A 2 m grid found no dry points inside it. Its exit is wet and all five pier landings remain accessible. The existing island ferries still connect. Another 79 ports kept their five landings. In a narrower creek, Hartway now fits three walkable timber decks measuring 48–50 m without blocking the channel.

## 07 · Exit 31

`#seed=Survey-a27172ef&x=9898&y=1087&z=14.38`

[Compare with Manchester, M602 junction 3 by Regent Road](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#13.28/53.479/-2.282) · 4.69 m/px · [#91](https://github.com/BarneyChambers/Elsewhere/issues/91)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 07-interchange](07-interchange.webp)](07-interchange.webp) | [![Follow-up 07-interchange](07-interchange-after.webp)](07-interchange-after.webp) |

- [#91](https://github.com/BarneyChambers/Elsewhere/issues/91) Keep motorway traffic on the correct side at exit 31 — At exit 31 travel works from the correct side and an approach from the opposite carriageway cannot snap across. Across 65 seeds and 173 exits, 692 legal movements worked and all 692 opposite movements were blocked. Verified the members of 2,076 restrictions in 519 XML exports.

## 08 · Terraced streets

`#seed=Survey-0622b7ad&x=236&y=1795&z=16.66`

[Compare with Malmö, Möllevången near Triangeln station](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.48/55.5929/13.002) · 0.97 m/px · [#94](https://github.com/BarneyChambers/Elsewhere/issues/94)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 08-ward](08-ward.webp)](08-ward.webp) | [![Follow-up 08-ward](08-ward-after.webp)](08-ward-after.webp) |

- [#94](https://github.com/BarneyChambers/Elsewhere/issues/94) Connect residential doors to private approaches — In scenes 10 and 08 all 42 and 737 residential doors now connect. This added 17 and 330 private approaches. Existing addresses, doors, customer features and drives stayed in place. The check excludes commercial units.

## 09 · Museum Bachstadt

`#seed=Survey-7c776457&x=-1772&y=145&z=16.28`

[Compare with Berlin, museum grounds along the Spree](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.21/52.5208/13.3966) · 1.26 m/px · [#92](https://github.com/BarneyChambers/Elsewhere/issues/92) · [#93](https://github.com/BarneyChambers/Elsewhere/issues/93)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 09-landmark](09-landmark.webp)](09-landmark.webp) | [![Follow-up 09-landmark](09-landmark-after.webp)](09-landmark-after.webp) |

- [#92](https://github.com/BarneyChambers/Elsewhere/issues/92) Add a public garden approach from Blumenweg — The walk from Blumenweg fell from 838.47 m to 365.70 m. The original 68.56 m approach and two fountains remain. There are 78 extra approaches across 96 estates. All 16 private residences and two constrained public sites kept their original access.
- [#93](https://github.com/BarneyChambers/Elsewhere/issues/93) Keep roadside trunks clear of pedestrian paths — The museum approach and three smaller walks are clear. Three trunks moved along the street and one had no safe position. The other 89 stayed in place.

## 10 · حصن الخير

`#seed=Survey-8f0e547f&x=-170646&y=287437&z=18.8`

[Compare with Alexandria, shopping streets near El Raml](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#18.22/31.2005/29.9029) · 0.22 m/px · [#94](https://github.com/BarneyChambers/Elsewhere/issues/94) · [#99](https://github.com/BarneyChambers/Elsewhere/issues/99)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 10-street](10-street.webp)](10-street.webp) | [![Follow-up 10-street](10-street-after.webp)](10-street-after.webp) |

- [#94](https://github.com/BarneyChambers/Elsewhere/issues/94) Connect residential doors to private approaches — In scenes 10 and 08 all 42 and 737 residential doors now connect. This added 17 and 330 private approaches. Existing addresses, doors, customer features and drives stayed in place. The check excludes commercial units.
- [#99](https://github.com/BarneyChambers/Elsewhere/issues/99) Join school paths to a mapped doorway — At all three reported schools, a single node now joins the main door, school wall and footway. The 80 pinned buildings went from zero to 80 joined doors, each with a walk to a public street. Crops down to 0.5 m retain the connection.
