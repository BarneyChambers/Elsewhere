# Underworld railway contract

[Network generator](../src/underworld.js) · [Vertical survey](../src/railway-survey.js) · [Access survey](../src/detail.js) · [Design references](underworld-references.md) · [Validation](../tools/underworld.mjs)

Elsewhere owns the city, lines, stations, construction order, elevations and street entrances. The game reads the same data through its pinned `Elsewhere` submodule. Its [station builder](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/underworld-station.js), [tunnel builder](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/underworld-tunnel.js) and [encounters](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/underworld-encounters.js) turn those records into playable spaces.

## Choose a query

Run this example from the repository root with Node in module mode.

```js
import { World, UNDERWORLD_VERSION } from './src/index.js'

const world = new World('Survey-5e84131d')
const diagram = world.undergroundDiagram()
if (diagram?.version !== UNDERWORLD_VERSION) throw Error('Unexpected railway survey')
const features = world.query([5210, 242, 5350, 385], 19)
const station = features.find(f => f.underworld?.kind === 'station').underworld
console.log(station.name, station.entry, station.ground - station.y)
for (const deck of station.platforms) console.log(deck.line.ref, deck.y, deck.next)
```

| Public interface | Use | Return value |
| --- | --- | --- |
| `world.undergroundDiagram(town = world.home)` | Display a network or route by stop ID | `{id, version, lines, stations}` with lightweight stops, or `null` |
| `world.query(box, 19)` | Stream a street, interchange or section of tunnel | Ordinary map features and local physical features carrying `underworld` |
| `world.underworld(town = world.home)` | Validate every elevation and portal | `{id, version, lines, stations, tunnels, demand}` or `null`. The first full survey can take seconds |
| `undergroundDemand(town)` | Explain a settlement's estimated demand | `{density, demand, target, mode}` where mode is `tram`, `metro` or `null` |

Use actual settlement records from `world.placesIn(box, 0)` for other cities. The diagram omits elevation work. The street query builds a spatial index and resolves only relevant grades and their dependencies. Treat returned records as read-only. The world can cache them until eviction.

## Version 1

Horizontal coordinates are pairs of metres `[east, south]`. All `y`, `ground` and `heights` values use the same absolute elevation datum as `world.groundAt`. A depth below the entrance is `ground - y`. The game maps this to `[east, elevation, south]`.

| Record | Fields and meaning |
| --- | --- |
| Line | `id`, `name`, `ref`, `colour` (hex RGB), `year` (opening year), `type` (`cross-city`, `radial`, `orbital`, `arc`, `shuttle` or `tram`). Network lines also carry `stops` in order and boolean `loop`. A loop joins the last stop to the first |
| Diagram stop | `id`, `name`, `centre`, `lines` (line IDs). A transfer shares a stop ID across services. Crossing an unrelated line adds no transfer |
| Surveyed station | `version: 1`, `kind: 'station'`, `id`, `town` (settlement ID), `name`, `centre`, `year`, `style`, `history`, `capacity` (relative passenger capacity), `lines` (line records), `platforms` (ordered highest first), `u` and `y` (top platform axis and track-bed elevation) |
| Platform | `centre`, `u` (unit axis), `y`, `line`, `open` and `next`. Index 0 faces along `-u`, index 1 along `+u`. A closed end has `false` and `null`. An open end has `true` and its neighbouring station name |
| Street station | Feature `<station-id>/platforms` carries the station in `f.underworld` with two extra fields, `entry` (first tread) and `ground` (street elevation there). The feature's padded box includes its access corridor |
| Street entrance | Feature `<station-id>/entrance` has `tags.railway = 'subway_entrance'`, `stationId`, and `underworld = {version: 1, kind: 'entrance', station}`. Deduplicate by station ID when both records appear |
| Street approach | An optional `<station-id>/approach` footway runs from the first tread to a public path or kerb. The walking graph, street-light survey and exported network extend it to the street centreline at its `roadAnchor`. The map paint ends at the kerb. The stairwell is set back from through footways. A detached pavilion can omit this feature |
| Physical tunnel | Feature `<line-id>/bore<n>` carries horizontal vertices in `f.p`. Its `underworld` contains `version: 1`, `kind: 'tunnel'`, `id`, `line`, `from`, `to` (station IDs), `lining` and one absolute track-bed height per vertex in `heights`. Use `structureAt(f.structure, point)` between vertices |
| Hidden installation | Some physical tunnels include `f.underworld.branch` with `id` (`<bore-id>/branch`), `code` (unique within this network), `type`, `depth`, `side`, `i` and `portals`. These sites are absent from the passenger diagram |

Physical records are available in full queries from zoom 17. Road-only and POI-only filters omit them. Cartographic subway lines and station pins remain available separately. Construct tunnel geometry only from physical tunnel records. The rendered deck starts and ends 32 m from the station centre, matching the two bore portals.

Use `UNDERWORLD_VERSION` to check the record format. Save and multiplayer compatibility also require matching the world seed and [generator identity](../src/revision.js). IDs are meaningful within that world and generator revision. Retain the matching portable build for older saves. A schema change must update both consumers and the paired tests before advancing the game's submodule.

## How a city gets its railway

The demand estimate combines residents, density, settlement size, prominence, port activity and a transport stop. Below 110,000 residents it returns no system. Dense settlements below 300,000 may receive a short underground tram. Larger cities receive a metro target. Local geography and the number of suitable stops determine the result.

The generator keeps established urban railway axes, stop IDs and names. New orbital and radial alignments seek district hubs and existing stations within reach. A short connecting shuttle joins any remaining isolated companies. Construction order gives newer tracks the lower level where lines cross. The survey reserves a 40 m station radius and 6.2 m bore radius, spaces conflicting rail levels by at least 12 m, and limits track gradient to 3.9%. Legacy tracks and new cubic approaches meet a straight section at each portal.

The founding line's year influences station styles `brick`, `tile`, `deco`, `palace`, `concrete`, `steel`, `cavern` and `glass`. Tunnel linings are `brick`, `bored`, `concrete`, `box` or `rock`. Station histories are `shelter`, `evacuation`, `checkpoint`, `clinic`, `overrun`, `camp`, `barricade`, `disused`, `fire`, `flood`, `derailment` and `horde`. The game owns the visual and gameplay interpretation.

The entrance survey keeps the station centre fixed and turns the stairwell to face it. From the first tread, count metres towards the centre and then along the perpendicular `[-south, east]`. The 8 by 4 m opening occupies `[0, 8]` by `[-1, 3]`. A half-metre margin and 2.5 m forecourt extend that reservation to `[-2.5, 8.5]` by `[-1.5, 3.5]`. The survey checks the rotated footprint against carriageways, bridge abutments, private gardens, buildings and their driveways. When the entrance faces away from the street, a paved approach can turn around the railings. The first tread stays within 170 m of the station. Where the street grid ends, a surface footway can reach a public street up to 314 m from the centre. The extended search checks the whole strip against intervening plots and corridors and samples the grade every four metres or less. Street queries on either end include the same site survey.

If no site clears the full footprint and shaft, the platform record has `access: 'no_street'`, no `entry` and the ground elevation at the centre. The diagram still shows the station and transfers. Street search omits it. The [3D hall](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/underworld-hall.js) closes its outer wall and the station keeps its platform stairs.

## Hidden installations

A selected bore has one installation of type `bunker`, `power`, `lab`, `depot`, `drain` or `military`. Both portals are on the segment from `f.p[i - 1]` to `f.p[i]`. Each portal's `p` lies on the centreline, `t` is the fraction along that segment and `y` is its interpolated track-bed elevation. The portals lie 26 m either side of the segment midpoint and at least 11 m from each joint.

Take the first portal as origin. The installation extends from −17 to +69 m along the track's forward unit vector `u` and from 4 to 99 m along `side * [-u[1], u[0]]`. Its lower floor sits at `portals[0].y - depth`, with possible drops of 16, 24, 32 and 40 m. The survey reserves an extra metre around the footprint. A query touching only the back of the installation still returns its parent tunnel once.

Longer bores and the deeper track standard increase the chance of a branch. In construction order, the survey tries both sides of straight spans. It rejects sites within 180 m of any station or overlapping another bore or earlier installation, even at different levels. The deepest floor has a 12% chance. In Halcyon's Northwick network, 155 of 412 bores have an installation, including 21 with a 40 m descent. The laboratory on the U12 between Northwick and Finchway has code `L-25` and a 32 m descent. The U9 bunker beyond Finchway has code `B-07` and a 40 m descent.

## Verification

```sh
node tools/build.mjs
node --test tests/underworld.test.js tests/subway-*.test.js tests/riverside-walks.test.js tests/saves.test.js
node tools/underworld.mjs --terrain --streets
node tools/underworld.mjs --clearance --all-streets Halcyon Survey-5e84131d
node tools/underworld.mjs --clearance --all-streets --bay tidal-5
node tools/underworld.mjs --bay tidal-5 --inventory
```

Run `--all-streets` to check every station. Add `--clearance` to [compare the swept bores](../tools/railway-clearance.mjs) with lift shafts, basement arcades, utilities, buried streams and the triangular footprints of cave roofs along the network. Station windows also check the entrance shafts, passages, building footings and piers within 225 m of each centre. `streets.nearBores` counts structures whose bounding boxes overlap a bore span, once per kind and ID in each window. Overlapping windows can count a structure more than once.

The checker clips each graded segment to the elevations that could strike the structure, then compares its full width and round ends with that footprint. The roof follows the [same lining](../src/railway-survey.js) as the game, with 18 cm of clearance and a minimum envelope of 5.55 m. The floor includes 20 cm below the track. Foundation and utility depths often lack explicit surveys. The audit reserves a metre under each building, 3.2 m per declared basement, two metres under a pier and a three-metre trench when pipe depth is unknown. These are conservative tests of generated geometry.

The [CLI](../tools/underworld.mjs) emits one JSON summary per city. `--inventory` additionally prints station records. `--terrain` samples centreline cover at intervals of at most 80 m. `--streets` checks up to ten entrances per network, including road and plot clearance around the whole forecourt and repeat queries at the crop edge. Measurements include diagram time, complete survey time from the same start, a subsequent 190 m street query and approximate serialised sizes in KiB. They measure atlas generation on the current machine. The game's frame rate and network traffic require separate measurements.

| Seed | Settlement ID | Stations | Lines | Interchanges | Bore km, rounded |
| --- | --- | ---: | ---: | ---: | ---: |
| Halcyon | `p0/0/1` | 0 | 0 | 0 | 0 |
| Halcyon | `p0/0/4` | 5 | 1 | 0 | 4 |
| Halcyon | `p0/0/34` | 5 | 1 | 0 | 2 |
| Halcyon | `p0/0/0` | 348 | 17 | 67 | 619 |
| Halcyon | `p0/221/32` | 362 | 17 | 81 | 607 |
| Survey-5e84131d | `p0/0/0` | 451 | 21 | 104 | 795 |
| tidal-5 | `bay` | 515 | 34 | 179 | 994 |

All 11 eligible networks in the default 12-city audit had one connected component over their surveyed bores. The sampled minimum bed-to-ground distance was 7.89 m. A [separate game journey test](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/underworld-journey.test.mjs) checks physical passage.

## Limits

A station has at most one entrance. The street survey looks for a freestanding pavilion if verge candidates fail. It also checks the proposed passage and stair shaft against nearby graded bores, including shallower lines that clear the ticket hall but could cut across the stairs. A clear pavilion can still be detached if no public route fits inside the search radius. The access survey rejects shaft and passage conflicts during generation. The separate clearance audit reports other conflicts for review. It only inspects building foundations in the station windows. Terrain and entrance audits sample representative points. A connected graph alone cannot establish that every room, transition and blocked street is traversable.

Opening dates and outbreak histories are seeded classifications. Full rebuilding histories, explicit airport and campus demand, express or shared-track operation, new elevated extensions and abandoned branch alignments are outside version 1.
