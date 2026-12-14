# What makes an Elsewhere map

[Start exploring](../) · [All 81 Carto layers](carto-layers.csv) · [Render an extract](../carto/) · [Field reviews](reviews/)

Take one café in the city of Northwick. The seed determines the river and the bridges first. The street network creates a block. Its street frontage determines where a building fits, where the door goes and how to number it. A business at that address has a point, a name and a tag such as `amenity=cafe`. The viewer can show the café, the search index can find it, and a game can use the same point as a destination.

The order matters. Changing the size of a browser window must never decide where the café was built.

## Three ways of looking at a map

| Question | Reference | What Elsewhere does |
| --- | --- | --- |
| What is this feature? | The [OSM data model](https://wiki.openstreetmap.org/wiki/Elements) describes nodes, ways, relations and tags. [Map features](https://wiki.openstreetmap.org/wiki/Map_features) documents conventions that people can extend. | Stores fictional points, lines and areas with string tags, then converts them to OSM elements on export. |
| How would it look on the standard map? | The website’s [layer configuration](https://github.com/openstreetmap/openstreetmap-website/blob/92ae8d656fd7139d029500095b7b78967b7e984b/config/layers.yml) names the standard layer. [OpenStreetMap Carto](https://github.com/openstreetmap-carto/openstreetmap-carto/tree/104dc51f8a98517010e3954109675559904db179) defines its styles, SQL and layer order. | The fast viewer uses selected Carto values. A separate test renders the same fictional data through the upstream style with Mapnik. |
| What should remain legible at this scale? | The [OpenMapTiles schema](https://openmaptiles.org/docs/schema/) organises vector tile layers. The [OSM OpenMapTiles preview](https://openmaptiles.org/styles/osm-openmaptiles/) is a useful visual comparison. | Compares places with similar terrain, settlement type and metres per pixel. The viewer draws procedural geometry directly. |

OpenStreetMap has an open tagging vocabulary. There is no final list of every object that could be mapped or one required colour palette. The pinned Carto snapshot does have a finite layer list. The [inventory](carto-layers.csv) records its drawing order, geometry, MML zoom limits, data tables and source line. Individual SQL queries and styles can further restrict visibility. A compiled layer can be empty in a particular region.

## From a seed to a street

| Stage | How it works | Where to look |
| --- | --- | --- |
| Coordinate system | Game coordinates use metres, east and south positive. Seeded hashes give a region the same inputs regardless of arrival direction. At zoom z one CSS pixel spans 100,000 ÷ 2ᶻ metres. | [World](../src/world.js), [maths](../src/math.js) |
| Coast and climate | A continuous land field defines coastlines and offshore islands. A broad open channel runs through the ocean region. Elevation, moisture and heat influence vegetation, relief and local ground colour. | [Geography](../src/geography.js), [terrain](../src/terrain.js), [relief](../src/relief.js), [habitat](../src/habitat.js) |
| River systems | Catchments choose downstream neighbours and accumulate runoff. Shared end coordinates tie together reaches. Local detail includes banks, lakes and intermittent waterways. | [Drainage](../src/drainage.js) |
| Culture and administration | Distorted neighbouring regions select from 16 language packs. A language region can contain several fictional countries. Provincial borders connect to parent borders. Inhabited countries select a real city as their national seat. | [Languages](../src/languages.js), [names](../src/names.js), [countries](../src/politics.js) |
| Settlements | The generator ranks candidate locations at several scales. Coastal centres can move toward a harbour. A metropolitan area has secondary centres, corridors and growing suburbs. | [Regional network](../src/network.js), [coast](../src/coast.js), [growth](../src/growth.js), [metropolis](../src/metro.js) |
| Movement | Roads and rail connect settlements. The fast-road planner samples terrain between anchors. Junctions connect ramps to real avenues. River crossings and changes of level affect the graph. | [Passes](../src/alignment.js), [interchanges](../src/express.js), [topology](../src/topology.js), [routing](../src/path.js) |
| Special sites | Airport grounds and restricted land reserve space in the countryside. Large cultural and civic buildings take a plot before ordinary blocks fill it. | [Facilities](../src/facilities.js), [landmarks](Landmarks.md) |
| Blocks and rural land | Streets enclose faces, which are subdivided until suitable for local uses. The city edge mixes less dense frontage with gaps and fields. Rural tracks serve selected field corners. | [City](../src/city.js), [fringe](../src/fringe.js), [country](../src/country.js) |
| Buildings and destinations | Shops depend on the frontage and the available floor area. Post offices and pharmacies serve local catchments. Subway entrances use nearby public paths and street edges. | [Blocks](../src/blocks.js), [commerce](../src/commerce.js), [addresses](../src/addresses.js), [detail](../src/detail.js), [nearby search](../src/search.js) |
| Drawing | The map worker generates a padded view. A second worker can compute relief in parallel. The viewer draws terrain, areas, transport, buildings, symbols and collision-tested labels. Display caches pack repeated house data for transfer. | [Worker](../app/worker.js), [display](../src/display.js), [renderer](../src/render.js), [viewer](../app/viewer.js) |
| Export | Clip geometry, resolve overlaps, insert junctions, associate entrances with buildings and emit local or geographic coordinates. | [Exporter](../src/export.js), [command line](../tools/export.mjs) |

## Streaming in a game

```js
import { createWorld, chunkSize, metersPerPixel } from '../src/index.js';

const planet = createWorld('Halcyon', { cacheScale: 0.6 });
const [x, y, z] = [-250, 340, 16];
const side = chunkSize(z);
const tile = planet.chunk(Math.floor(x / side), Math.floor(y / side), z);
const visible = new Map(tile.features.map(f => [f.id, f]));
console.log(tile.bounds, visible.size, metersPerPixel(z));
```

Use `Math.floor` on both axes, including negative coordinates. Keep a reference count per feature when two loaded chunks contain it. Remove the feature only after its last chunk leaves the active set. Use stable IDs for saved game changes and pin the generator version in each save. Shapes may be simplified or omitted at smaller scales.

| Zoom in Elsewhere | What to expect |
| --- | --- |
| 4–5 | Continents, ocean names, national borders, countries, capitals and a sparse selection of real cities |
| 6–9 | Regional routes, river courses, smaller settlements and progressively finer boundaries. Peaks enter at zoom 8. |
| 10–12 | City districts, major street connections, transport corridors and settlement cover |
| 13–15 | Local blocks, land uses, detailed streets and individual footprints as the zoom increases |
| 16–19 | Shop names, fronts, addresses, paths and street furniture where space permits |

World positions are generated on demand on a planar coordinate system. The viewer clamps each axis at ±2³⁹ metres and the engine rejects query bounds outside ±2⁴⁰. Query windows have size limits by zoom so a game cannot accidentally generate a continent of individual buildings in one call. These are practical limits on the scrolling world. It has no date line and does not wrap around a globe.

## Follow a river

Use **L → Rivers & streams** to hide the channel lines, banks and their labels together. Sea and lake outlines remain on the map. In a game pass `{ layers: { waterways: false } }` as the fourth argument to `renderMap`. Layer switches control drawing and picking in the viewer. The data returned by `world.query` and exported to OSM or GeoJSON retains the water and crossings.

Drag the chart in the feature panel or press the arrow keys while it has focus. **Home** and **End** jump to the ends of the selected section. The level is the surface height in metres above the generated sea level. The horizontal axis measures distance along this section, starting at the upstream junction.

```js
import { createWorld } from '../src/index.js';

const world = createWorld('Survey-d0d10597');
const section = world.riverProfile('river/178/-103');
const mid = section.points[Math.floor(section.points.length / 2)];
console.log(section.metres, section.fall, section.drainsTo);
console.log(mid.p, mid.elevation, mid.width, mid.metres);
console.log(world.watercourseAt(...mid.p).bankDistance);
```

- `riversIn(bounds, zoom)` returns the local network. Give `riverProfile` a river or bank ID for a fresh array of samples at street detail, even from an overview. Invalid IDs return `null`. Follow `drainsTo` to the next section, a lake (`basin/…`) or the coast (`null`).
- `watercourseAt(x, y)` looks for a generated channel or catchment lake within 180 m of its bank. The distance is negative inside. A miss returns `null`. `terrainAt` rounds the water level to metres. Banks rise into the adjacent ground, with gentler terrain constraints reaching up to 3.6 km along a valley flank. Its `water` field identifies the channel while `biome` still describes the regional climate. `habitatAt` marks that surface as water with zero fertility. Ponds and ocean use their own terrain classes.
- [Mountain tributaries](Headwaters.md#read-the-feature-in-a-game) can meet a river partway along its profile. Use `section.startIndex ?? 0` when reconstructing the selected path. The `laterals` array lists side streams along the traversed segment. A `waterway=waterfall` point reuses a vertex of the stream, so the OSM node belongs to its way.
- Tributaries share a common junction height. Each reach distributes the available fall along the valley. Lakes stay level and river mouths meet sea level. The calculation looks back up to 64 reaches. A still longer trunk can flatten at sea level. The broad hillshade samples the surrounding land, with the waterways drawn as a separate layer.
- The model gives a static profile. It has no flood cycle, water depth, tide or current velocity. The `intermittent` flag identifies a channel that may be seasonally dry. Check this before using the samples for game movement.

Run `node tools/drainage-audit.mjs 40 152000` to check connections, bank geometry, descending profiles, junction levels and outlets across 40 seeds.

## Export contract

- **Geometry.** A game feature has an ID, a kind, a point array, a bounding box and tags. An area can also carry holes. The [OSM XML](https://wiki.openstreetmap.org/wiki/OSM_XML) adapter shares nodes at junctions, caps [ways](https://wiki.openstreetmap.org/wiki/Way) at 2,000 references and uses [multipolygon relations](https://wiki.openstreetmap.org/wiki/Relation:multipolygon) for holes or split rings. Selected roads generate route relations. Motorway slip roads include [turn restrictions](https://wiki.openstreetmap.org/wiki/Relation:restriction) when both approaches and the shared junction are present in the extract.
- **Origin.** The extract centre maps to an artificial anchor at 50.63° N, 30° W by default. Coordinates are projected locally and rounded to seven decimal places. To place adjacent geographic extracts in the same frame, pass the same `origin` and `anchor` to `extract` for every window. Keep game saves in metres.
- **Water.** Local extracts include explicit water areas. The global OSM [coastline convention](https://wiki.openstreetmap.org/wiki/Tag:natural%3Dcoastline) uses directed land edges and separately processed ocean polygons. The local renderer has empty Earth ocean and ice tables.
- **Boundaries.** The overview draws [administrative boundaries](https://wiki.openstreetmap.org/wiki/Tag:boundary%3Dadministrative) at levels 2 and 4. [Country points](https://wiki.openstreetmap.org/wiki/Tag:place%3Dcountry) and [capital tags](https://wiki.openstreetmap.org/wiki/Key:capital) support navigation. A street extract does not contain the complete boundary relations of an entire country.
- **Scope.** Numeric OSM IDs belong only to a single extract. The XML marks itself as synthetic and sets `upload="never"`. Keep it in a separate game database. Never upload fictional objects to OpenStreetMap.

## Source and style boundary

The [style extractor](../tools/extract-style.py) collects 23 highway classes, 118 colour entries and 52 SVGs from the pinned [CC0 stylesheet](https://github.com/openstreetmap-carto/openstreetmap-carto/blob/104dc51f8a98517010e3954109675559904db179/LICENSE.txt). The viewer makes its own choices about width, visibility, labels and additional symbols. The engine generates its geography from seeds. The [OSM comparison data](https://www.openstreetmap.org/copyright) used in validation stays separate.

The original site, a shared tile cache and a world database are optional parts of a hosted service. This game runs without them. Use the [local rendering guide](../carto/) to check the stylesheet. The viewer never streams the public OSM tile layer. See the [tile usage policy](https://operations.osmfoundation.org/policies/tiles/).

## Where realism still has limits

A generated street network cannot recover a real city’s historical development from a seed. Local architecture, transit schedules, vertical road profiles, detailed turn restrictions, address practices and multilingual borders remain approximations. Country divisions reflect the local language model. Real countries often contain many languages. Rare buildings are original fictional sites. The [issue tracker](https://github.com/BarneyChambers/Elsewhere/issues) and the [paired reviews](reviews/) record specific differences that can be tested.
