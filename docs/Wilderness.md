# Wilderness at regional scale

Open **Places → Wilderness** to find a quiet mountain region on your seed. Select a summit to look down either side of the ridge. **Biomes → Survey map centre** gives the elevation, soil, slope, water and terrain access. Mountain isolation appears where it affects settlement.

## West of Tirta Harapan

Use **Sorrel-1UOCYIS** at **5,191,907.1 m east, −9,859,210.7 m south**, looking northwest. In 3D the reference camera is at 218.3 m, heading 325°, pitch −7°. The atlas uses east and south coordinates, with negative south pointing north. In the survey, sector (40562, −77025) contains the camera. The seven columns from 40558 to 40564 and six rows from −77030 to −77025 cover **[5191360, −9859904, 5192256, −9859136]**. The first four columns end at x = 5191872, immediately west of the camera sector.

On [the earlier 3D build](https://github.com/BarneyChambers/Elsewhere-3D/tree/c3e4f754d19d0a7e2d707854d6bfd46f869363ff), all 24 western centres had desert climate and mapped sand. The full survival sector packets had no rooms, and 21 had no loot containers. Shifting this window two sectors south gives 23 empty sectors instead. The distinction matters because the north edge intersects the last streets of Wana Utara.

The [weathering field](../src/weathering.js) supplies four continuous weights. Bare rock breaks through on resistant benches. Troughs follow meandering drainage lines, with smaller gullies that taper at their heads. Dune trains follow the prevailing wind and die away at channels and exposed rock. These are local terrain profiles. A dry wash adds no waterway to the river graph. Rainfall, temperature, elevation, settlement and transport reservations control the resulting height. The map samples the same field for local hillshade. Walkers and vehicles use the finished 16 m control grid in both clients. Check [the survey](../tests/weathering.test.js) after changing these fields.

### From a street to open country

At zoom 14 and above the [outer settlement survey](../src/outskirts.js) measures frontage along each whole street before looking for land on either side. A settlement supplies demand according to its size and distance. Nearby sites share an industrial or residential tendency. The road can lead to a group of houses, a depot, a petrol station, a builder's yard or a lay-by. Outside the road corridors, climate, cultivation and exposed rock help determine where to look for smallholdings, camps, ruins, wells and quarries. Sparse country retains long gaps. Existing blocks, fields, surveyed works, water and access to earlier farms take priority.

Use **Nearby** to find **scrapyards** from [5191697, −9859447]. Walking and driving routes end inside the open entrance. In the dunes near [5191374, −9847948], look for a **petrol station** near Sawah Mulya. The forecourt, shop and access lane are separate features of one holding. A result's `fringe.id` identifies its parent parcel, `fringe.part` distinguishes the yard, rooms, utility feed and approach, and `fringe.road` identifies the original road before any bridge cuts. See the [crop, access and density checks](../tests/outskirts.test.js).

At [5191749, −9859492], follow the compacted drive west to the water tower, then the footpath to a cottage. Isolated plots can join a local street or a neighbour within 238 m. A third holding closer to both ends takes precedence over a diagonal shortcut. The survey checks each strip for crossings and samples the climb at intervals of at most 8 m. A steep slope, field, rail line, water or intervening yard can leave a place accessible only across open country. Paired footpaths carry both the starting parcel's `fringe.id` and the destination's `fringe.to`.

## Where the forest continues over the pass

[![A belt of rock cutting across the forest, with several small lakes and a river junction](images/remote-forest.webp)](images/remote-forest.webp)

```text
#seed=Jacaranda&x=-6819903&y=-949452&z=11.88
```

The ridges here reach almost 3,000 m. There is a chain of small lakes in the wooded valley and bare ground on the higher slopes. The purple line marks an administrative boundary. An early 78 × 34 km survey of this area found 61 peaks and 90 lakes or ponds, with no roads, buildings, railway, agricultural plots or settlement centres.

**Why a fertile valley can be empty.** The generator used to consider a sheltered pocket almost independently from the mountain range around it. A wet hollow could support a hamlet and farm. Nearby hamlets would then call for roads. Even areas with no major city could end up densely developed.

The new model estimates isolation from the range, moisture, elevation and distance from the area's regional centre. In remote wet uplands this reduces the suitability for new minor settlements and cultivated plots. The soil retains its fertility. Coastal settlements, major centres and nearby markets continue to support their hinterland. Existing roads can still cross a pass.

**What the shortcut checks.** A seeded scan ranks areas by relief, tree cover, rock and ice. It checks the actual settlement footprints, airport and other campus plans, and road and rail segments, including those extending in from outside. It tries successively smaller frames from 78 × 34 km down to 21.4 × 13 km. If the first search finds no suitable site, the shortcut can try up to three additional samples. The search can return fewer than three places or an empty list. Occasional tracks, farms or other small features are still possible. Opening the list never edits terrain or clears land.

```js
const [area] = world.wildernessDestinations()
if (area) {
  const summit = world.query(area.bounds, 12).find(f => f.id === area.peakId)
  const ground = world.contextAt(...area.peak)
  console.log(summit.tags.name, ground.elevation, ground.isolation)
}
```

Each result includes the survey centre `p`, `bounds`, `name`, `landscape`, peak coordinates `peak`, `peakId` and summit `elevation` in metres. The list is computed once per world when requested. The browser performs it in a worker. The land values `world.habitatAt(x, y).cultivation` and `world.contextAt(x, y).isolation` are relative scores from 0 to 1. Accessibility describes the terrain at the point. Isolation describes the surrounding mountain region.

## Survey controls

Each frame is 78 × 34 km. Coordinates are metres east and south. The counts below describe the [first forest build](https://github.com/BarneyChambers/Elsewhere/tree/1776d6a), before adding small tributaries. The 1 km sampling grid gives approximate elevation ranges. Lakes and ponds count distinct water features intersecting the frame.

| Seed | Centre | Sampled elevation | Peaks | Lakes and ponds | Buildings | Roads and paths |
| :-- | --: | --: | --: | --: | --: | --: |
| Jacaranda | −6,819,903 · −949,452 | 1,140–2,940 m | 61 | 90 | 0 | 0 |
| barney | 19,542,994 · 10,062,754 | 740–3,722 m | 66 | 47 | 0 | 0 |
| Halcyon | 2,733,261 · −19,815,254 | 0–1,766 m | 25 | 150 | 0 | 0 |
| Douglas | 13,110,626 · −764,846 | 799–3,928 m | 48 | 46 | 0 | 0 |
| Halcyon | 2,749,686 · −15,195,233 | 0–2,810 m | 20 | 144 | 130 | 158 |

The last frame has no settlement centre inside it. A village just outside the view contributes streets and buildings. This is why the checks include the edges of a settlement and the actual features at street zoom.

[![A forested valley below glacial peaks on seed Douglas](images/forest-and-ice.webp)](images/forest-and-ice.webp)

Run `node tools/wilderness-audit.mjs` for these frames and the ice control. For each one the tool joins 55 zoom 17 queries, counts unique IDs and clips lines and polygons to the frame. Run `node tools/wilderness-audit.mjs tour 100` for the separate seed sample. On the first forest build all 100 seeds returned a result. All 259 destinations matched a named peak and elevation in a fresh map query. The survey checks the peak and absence of settlement centres at each destination. Only the detailed controls test every building and road.

**The original water network.** Before [mountain streams and waterfalls](Headwaters.md), the Jacaranda frame had 198.36 km of mapped channels across 2,652 km², about 0.075 km/km². A [Willamette basin study](https://andrewsforest.oregonstate.edu/pubs/pdf/pub3955.pdf#page=2) reports approximately 3 km/km² in the Western Cascades and 1–2 km/km² in the more permeable High Cascades. Those are drainage densities, and a general-purpose map can omit many of the smallest channels. The useful lesson is that permeability affects where surface drainage develops.

## A valley without roads

![Glacial ridges, lakes, a wet valley and a national park on seed barney](images/ice-valley.webp)

Open the offline viewer with seed `barney` and go to **−18,319,072 · 17,715,336** at zoom **11.88**. The preview is 2,925 pixels wide. The same position on a smaller screen shows less land.

```text
#seed=barney&x=-18319072&y=17715336&z=11.88
```

The [baseline engine](https://github.com/BarneyChambers/Elsewhere/tree/0fa7103) generated no roads, buildings, settlements or agricultural plots in a 78 × 34 km window here. This check used 55 detailed queries at zoom 17, collecting distinct feature IDs across the window. The same queries returned 80 summit points, 14 lake or pond features and one protected area. Elevations at 2,652 points on a 1 km grid ranged from 201 to 2,542 m. Finer sampling can find lower hollows and higher summits.

The combination of bare rock, scree, heath and permanent ice covers much of this area. Only one mapped flowing reach appeared. This example is a control for ice and rock in the survey of remote, forested watersheds.
