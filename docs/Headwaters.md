# From a forest spring to a lake

[Explore wilderness](Wilderness.md) · [Game API](OSM-and-generation.md) · [Survey tool](../tools/headwater-audit.mjs)

**Vargfallet** drops 17 metres in a wooded hollow. Click the blue waterfall, follow the elevation chart, then choose **Follow full river**. The route starts upstream, passes the waterfall and joins the trunk partway along its course. Select **Outlet** to see the lake.

```text
#seed=Jacaranda&x=-6819810.56&y=-948928.52&z=15.45
```

[![The 17 m drop in the profile of Vargfallet](images/vargfallet.webp)](images/vargfallet.webp)

[![The selected 26.25 km route across nine reaches to a lake](images/vargfallet-trace.webp)](images/vargfallet-trace.webp)

## Six waterfalls in Halcyon

Open **Places → Landforms → Waterfalls**. Select the lip or foot on the survey and follow the stream downstream. In Elsewhere 3D, the Waterfalls shelf opens beside each of the same pools.

| Form | What to look for |
| --- | --- |
| Cascade | Several short flights of white water separated by shelves |
| Plunge | A narrowing jet that leaves the cliff |
| Horsetail | A fan of water that spreads down the sloping face |
| Tiered falls | Two drops separated by a long, gently sloping shelf |
| Wide curtain | Water spreading across a broad lip |
| Steep single drop | One short run with nearly vertical flow |

The tour samples real tributaries. A bounded search may return fewer than six forms on other seeds. The map and the game use the same coordinates, channel vertices and water levels. Each station on the fall records distance from the lip, elevation and wet width in metres. A short outflow drops another four millimetres across the pool to keep its course downhill.

## Where a channel starts

1. An existing river supplies surveyed outlets. Wet, isolated mountain catchments compete for land around them. A cell can drain only to a reach it actually meets.
2. A flood search works uphill over a staggered triangular mesh. Long detours and crossings of local divides cost more. Moisture, warmth and the permeability of the underlying rock determine how much surface water each point contributes.
3. Contributions accumulate downstream. Only paths carrying enough water become mapped streams. Across long slopes a finer relief sample favours the lower side of the path. The ground model follows each water level into the bank.
4. On a steep reach with resistant bedrock, the model compares the ground on both sides of a possible ledge. A waterfall concentrates part of the available drop there. Its lip and foot remain present even in a widely spaced survey.

This calculation uses no settlement plan. Roads, farmland, building clearance, the map and game queries can use the result without a circular dependency. The viewer shows larger branches at zoom 11 and finer ones from zoom 12. It can hide labels that would overlap.

## Read the feature in a game

```js
import { World } from './src/index.js'

const world = new World('Jacaranda')
const waterfall = 'brook/-236/326/4824/fall'
const reach = world.riverProfile(waterfall)
const [lip, foot] = reach.points.filter(q => q.waterfall === waterfall)
const terrain = world.contextAt(...lip.p)
const journey = world.traceRiver(waterfall, { spacing: 150 })
const line = journey.sections.flatMap((s, i) => {
  const points = world.riverProfile(s.id).points
  const end = s.endIndex == null ? points.length : s.endIndex + 1
  return points.slice((s.startIndex ?? 0) + (i ? 1 : 0), end).map(q => q.p)
})
console.log(lip.elevation - foot.elevation, terrain.basin.id, journey.basinId, line.length)
```

- A stream ID starts with `brook/`. The optional `/fall` suffix resolves to the same channel only when it has a waterfall. A profile gives the whole reach. The receiving profile's vertex at `joinIndex` is the shared junction.
- A trace starting on a small stream can enter a longer river mid-reach. The receiving section then has a `startIndex`. Its distance, fall and samples count only the part travelled. `tributaries` contains other branches at the upstream end. Each entry in `laterals` identifies a side stream, the receiving vertex index and the distance from that section's start in metres.
- A floodplain thread splits off and rejoins the same river. Its profile has a `splitIndex` and a `joinIndex` on the parent. Tracing that thread gives the parent twice, ending at the split and resuming at the join. Section indices include both endpoints. Runoff describes the contributing catchment, so the two branches must not be added together.
- A profile's `waterfall` sample property identifies both ends of a step. The point returned by `query` carries the height in metres and its stream ID in `channel`. OSM exports put the [waterfall node](https://wiki.openstreetmap.org/wiki/Tag:waterway%3Dwaterfall) on the [stream way](https://wiki.openstreetmap.org/wiki/Tag:waterway%3Dstream). Geographic exports store map tags. Keep the seed and generator identity for the numerical survey.

## How much water is mapped

The same 78 × 34 km [Jacaranda frame](Wilderness.md#survey-controls) went from 198.36 to 924.73 km of channels. The latter is about 0.35 km/km². The map still omits most tiny channels. A [study of the Willamette basin](https://andrewsforest.oregonstate.edu/pubs/pdf/pub3955.pdf#page=2) gives about 3 km/km² in the Western Cascades and 1–2 km/km² in the High Cascades. The study describes physical drainage at a different scale. These measurements give context for the remaining gap without setting a universal density target.

| Frame | Mapped channels | Total length | Waterfalls |
| :-- | --: | --: | --: |
| Jacaranda forest | 840 | 924.73 km | 19 |
| barney forest | 552 | 610.94 km | 17 |
| Halcyon cliffs | 148 | 324.39 km | 2 |
| Douglas valley | 956 | 1,190.66 km | 9 |
| Halcyon inhabited edge | 12 | 147.76 km | 0 |
| barney ice valley | 1 | 15.80 km | 0 |

```sh
node tools/wilderness-audit.mjs all
node tools/headwater-audit.mjs 100
node --test tests/headwaters.test.js
```

The mountain survey used six fixed windows and the first wilderness destination in each of 100 fresh `RangeAudit-` worlds. All returned a destination. Eight of the 106 windows had no qualifying fine channels. The survey checked 57,002 fine reaches, 1,237 waterfalls, 1,005,444 water-level samples and 9,231 traces. It found no broken joins, unconnected interior crossings, uphill sections or inconsistent water samples. Tests also cover cache eviction, zoom changes, clipping and the shared coordinates in both exports.

**Open issue.** In this targeted sample 9,164 traces ended at a lake and 67 at the coast. Many traces share the same trunk. The regional graph treats local low points as terminal lakes. Humid mountain basins still need overflow and inter-basin drainage. The fine model also omits seasonal snowmelt, groundwater, physical discharge and erosion over time. The measured slopes and runoff weights are synthetic. The trace checks establish connectivity within this model. They cannot establish a realistic water balance.
