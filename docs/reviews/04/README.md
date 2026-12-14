# Map review 04

[All reviews](../) · [Issue tracker](https://github.com/BarneyChambers/Elsewhere/issues)

Captured on 2026-12-14 at 06:45 UTC using a 1280 × 820 browser window. A repeatable random draw selects a different location at each of ten scales or settings. The review uses the same seed and camera for follow-up images.

Use the camera fragment after the filename in the address bar of the offline viewer. Coordinates are game metres and the last value is zoom. The OpenMapTiles links give the approximate equivalent ground scale at the chosen latitude. Compare land use, connectivity and which details are legible at that scale. The fictional and real areas have different histories and local conditions.

All embedded images come from Elsewhere. The real-world [OpenMapTiles](https://openmaptiles.org/) references use data by [OpenStreetMap contributors](https://www.openstreetmap.org/copyright) and are hosted by the project.

The follow-up uses commit `33ddb5f2` and viewer checksum `d77da3252897`. Each pair uses the same seed, zoom and camera.

## 01 · Open water

`#seed=Survey-37c131d3&x=-22749144&y=-18732364&z=4.42`

[Compare with East Asian coast, Korean Peninsula, Japan and Taiwan](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#3.83/32.16/126.8) · 4671.40 m/px · [#53](https://github.com/BarneyChambers/Elsewhere/issues/53) · [#54](https://github.com/BarneyChambers/Elsewhere/issues/54)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 01-world](01-world.webp)](01-world.webp) | [![Follow-up 01-world](01-world-after.webp)](01-world-after.webp) |

- [#53](https://github.com/BarneyChambers/Elsewhere/issues/53) Keep occupied islands visible beneath their city dots — The atlas samples small occupied islands locally. All 107 original city dots remain selectable, with none drawn on water compared with 20 before. The original 49 dots in view 01 include 高里 and Малинополь.
- [#54](https://github.com/BarneyChambers/Elsewhere/issues/54) Fit country names to their own territory — All 102 country-name centres in four atlas scenes fall on visible land in the right nation. All 108 displayed city dots are also on land. Ayhisar keeps its capital dot until there is room for both names.

## 02 · Highland

`#seed=Survey-d0d10597&x=-1360934&y=3180816&z=9.11`

[Compare with Darjeeling, Sikkim and the Himalayan foothills](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#8.59/27.245/88.393) · 180.97 m/px · [#55](https://github.com/BarneyChambers/Elsewhere/issues/55) · [#60](https://github.com/BarneyChambers/Elsewhere/issues/60) · [#61](https://github.com/BarneyChambers/Elsewhere/issues/61)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 02-biome](02-biome.webp)](02-biome.webp) | [![Follow-up 02-biome](02-biome-after.webp)](02-biome-after.webp) |

- [#55](https://github.com/BarneyChambers/Elsewhere/issues/55) Give rivers a downhill water surface — All 77 complete mountain sections now flow downhill, including মাধবখালী at 2,622 to 2,619 m. Checked 8,510 reaches across 40 more seeds with zero uphill profiles or mismatched junction levels. Select a river and drag the chart to follow it on the map.
- [#60](https://github.com/BarneyChambers/Elsewhere/issues/60) Generate protected landscapes with local names — Four national parks span 63–198 km² in the surveyed highlands. Each carries a Bengali name and a boundary that follows the terrain. None covers a town or city. The woodland control also kept its tags through a clipped export.
- [#61](https://github.com/BarneyChambers/Elsewhere/issues/61) Fit primary and secondary roads to mountain terrain — On primary and secondary roads, 65 of 4,326 half-kilometre intervals change more than 125 m in elevation, down from 163 of 4,267. The steepest N368 interval falls from 361 to 197 m and N340 from 292 to 141 m. All 130 route anchors in the view stay fixed, as do the tested urban parcels. Some climbs remain steep.

## 03 · Ortakaya

`#seed=Survey-5b6d82f1&x=5590&y=-5210&z=11.33`

[Compare with Ankara and the northern ring motorway](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#10.59/39.96/32.884) · 38.84 m/px · [#56](https://github.com/BarneyChambers/Elsewhere/issues/56)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 03-metro](03-metro.webp)](03-metro.webp) | [![Follow-up 03-metro](03-metro-after.webp)](03-metro-after.webp) |

- [#56](https://github.com/BarneyChambers/Elsewhere/issues/56) Show the destination of D15 at rural zoom — D15 and N73 now end at selectable destination dots and labels at z11 and z11.33. Only Gökyurt is promoted in the original view. Local streets and ordinary hamlet labels still appear at z12.

## 04 · Гороград

`#seed=Survey-b88cdd26&x=-15556952&y=-15294875&z=14.63`

[Compare with Fields and woods west of Veliky Novgorod](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#13.34/58.562/31.024) · 3.94 m/px · [#62](https://github.com/BarneyChambers/Elsewhere/issues/62) · [#76](https://github.com/BarneyChambers/Elsewhere/issues/76) · [#78](https://github.com/BarneyChambers/Elsewhere/issues/78)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 04-village](04-village.webp)](04-village.webp) | [![Follow-up 04-village](04-village-after.webp)](04-village-after.webp) |

- [#62](https://github.com/BarneyChambers/Elsewhere/issues/62) Extend farm access into large field systems — Cultivated field edges guide a through track and a short spur. Of 226 field centres, 72 are more than 1 km from a track, down from 148. The spur shares its junction with the original track.
- [#76](https://github.com/BarneyChambers/Elsewhere/issues/76) Follow field tracks in the walking planner — The walking planner reached all 47 track tips in the eight-area check and matched the detailed graph at each one. A spur includes its parent connection. Driving reached none of the restricted tracks.
- [#78](https://github.com/BarneyChambers/Elsewhere/issues/78) Switch between walking and driving — The same field spur gives a 1.69 km, 21 minute walk on desktop, two portrait phones and a landscape phone. Switching to Drive rejects the track. Switching back restores the walk without moving the pins.

## 05 · Yaylaorman

`#seed=Survey-92a93d38&x=16627753&y=-13360150&z=13.68`

[Compare with Avanos on the Kızılırmak](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.97/38.716/34.847) · 7.62 m/px

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 05-town](05-town.webp)](05-town.webp) | [![Follow-up 05-town](05-town-after.webp)](05-town-after.webp) |

## 06 · नंदगाँव

`#seed=Survey-2e9b09eb&x=232372&y=-219385&z=13.74`

[Compare with Malvan on the Konkan coast](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#13.33/16.061/73.463) · 7.31 m/px · [#57](https://github.com/BarneyChambers/Elsewhere/issues/57) · [#58](https://github.com/BarneyChambers/Elsewhere/issues/58) · [#59](https://github.com/BarneyChambers/Elsewhere/issues/59) · [#75](https://github.com/BarneyChambers/Elsewhere/issues/75)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 06-coast](06-coast.webp)](06-coast.webp) | [![Follow-up 06-coast](06-coast-after.webp)](06-coast-after.webp) |

- [#57](https://github.com/BarneyChambers/Elsewhere/issues/57) Connect the coastal railway station to a public path — The station search now leads to a platform beside the track. A 356.16 m walk reaches it with a 0.5 m snap limit. All 86 branch stations in 14 surveyed worlds were reachable, 15 by new paths.
- [#58](https://github.com/BarneyChambers/Elsewhere/issues/58) Start pier decks where footpaths meet the visible shore — Five landings gained 0.37 to 2.98 m of deck. Each of the ten approaches now joins its pier on dry ground and retains its previous distance to the ferry within 2 cm.
- [#59](https://github.com/BarneyChambers/Elsewhere/issues/59) Distinguish pedestrian and road crossings of railways — All eight pedestrian crossings in the station view use railway=crossing. All six vehicular crossings retain railway=level_crossing. The 120 m extract shares three correctly tagged nodes with their paths and tracks.
- [#75](https://github.com/BarneyChambers/Elsewhere/issues/75) Retain the station when its location coincides with a level crossing — Across 24 worlds, all 150 station names and railway tags survived export. At 130 sites sharing a location with a level crossing, the ways still use the crossing node and the station has its own ID.

## 07 · Kvarnträsk

`#seed=Survey-622b43f1&x=51307&y=777&z=13.57`

[Compare with Arboga and the Arbogaån](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.24/59.395/15.836) · 8.22 m/px · [#57](https://github.com/BarneyChambers/Elsewhere/issues/57)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 07-river](07-river.webp)](07-river.webp) | [![Follow-up 07-river](07-river-after.webp)](07-river-after.webp) |

- [#57](https://github.com/BarneyChambers/Elsewhere/issues/57) Connect the coastal railway station to a public path — The station search now leads to a platform beside the track. A 356.16 m walk reaches it with a 0.5 m snap limit. All 86 branch stations in 14 surveyed worlds were reachable, 15 by new paths.

## 08 · Planned avenues

`#seed=Survey-fabe7df2&x=2238&y=4407&z=16.29`

[Compare with Sapporo street grid north of the Toyohira](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.48/43.0542/141.3551) · 1.25 m/px

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 08-ward](08-ward.webp)](08-ward.webp) | [![Follow-up 08-ward](08-ward-after.webp)](08-ward-after.webp) |

## 09 · 北原公邸

`#seed=Survey-47a1ee31&x=-550&y=-735&z=17.23`

[Compare with Akasaka Palace, Tokyo](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#16.58/35.6793/139.7298) · 0.65 m/px · [#63](https://github.com/BarneyChambers/Elsewhere/issues/63)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 09-landmark](09-landmark.webp)](09-landmark.webp) | [![Follow-up 09-landmark](09-landmark-after.webp)](09-landmark-after.webp) |

- [#63](https://github.com/BarneyChambers/Elsewhere/issues/63) Give formal residences a distinct garden entrance — The residence now has a gate 20.52 m inside the private drive. Across 101 estates, 65 gained gates and 130 hedge segments cleared the paths, trees, beds and garden edges. The other 36 kept open frontages.

## 10 · تل الشمس

`#seed=Survey-3e84e718&x=-10363978&y=1490941&z=17.89`

[Compare with Old fishing harbour, Sidon](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.27/33.5642/35.3695) · 0.41 m/px · [#58](https://github.com/BarneyChambers/Elsewhere/issues/58)

| Reviewed | Follow-up |
| --- | --- |
| [![Reviewed 10-street](10-street.webp)](10-street.webp) | [![Follow-up 10-street](10-street-after.webp)](10-street-after.webp) |

- [#58](https://github.com/BarneyChambers/Elsewhere/issues/58) Start pier decks where footpaths meet the visible shore — Five landings gained 0.37 to 2.98 m of deck. Each of the ten approaches now joins its pier on dry ground and retains its previous distance to the ferry within 2 cm.

## Two details to explore

| Feature | Earlier map | Follow-up |
| --- | --- | --- |
| A foot trip through the fields | [![Field tracks with no route](field-walk.webp)](field-walk.webp) | [![An estimated 21 minute walk to the end of a spur](field-walk-after.webp)](field-walk-after.webp) |
| A Bengali national park | [![Highland woods and streams](national-park.webp)](national-park.webp) | [![The green dashed boundary follows the slopes](national-park-after.webp)](national-park-after.webp) |

**Try the walk** at `#seed=Survey-b88cdd26&x=-15557180&y=-15295000&z=15.73`. Press **D**, choose **Walk**, then pick the junction on Р-29 and the spur to the south. The dotted line follows the edge of the fields. Switch to **Drive** to see how the same endpoints work for a car. The example uses builds `2632ccd9` and `7f9ee289`. Compare [the cultivated plots near Veliky Novgorod](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.44/58.55645/31.06037).

**Inspect the park** at `#seed=Survey-d0d10597&x=-1420152.14&y=3185010.1&z=11.59`. Select the green name to inspect its protection class. A small village remains inside. The boundary follows the contours of the ridge. These images use builds `4f857476` and `ec85e0ea`.
