<p align="center">
  <img width="100%" src="docs/images/elsewhere.svg" alt="Elsewhere — a procedural atlas for JavaScript games">
</p>

<p align="center">
  <a href="#start-exploring"><b>Quick start</b></a> &nbsp; · &nbsp;
  <a href="#a-tour-of-the-world"><b>Gallery</b></a> &nbsp; · &nbsp;
  <a href="#how-the-layers-fit-together"><b>How it works</b></a> &nbsp; · &nbsp;
  <a href="#use-it-in-a-game"><b>Game API</b></a> &nbsp; · &nbsp;
  <a href="CODEMAP.md"><b>Code map</b></a> &nbsp; · &nbsp;
  <a href="docs/Feature-map.md"><b>Feature map</b></a> &nbsp; · &nbsp;
  <a href="#export-a-district"><b>Exports</b></a> &nbsp; · &nbsp;
  <a href="docs/Readiness.md"><b>Release plan</b></a>
</p>

**Type a seed and explore a fictional world down to the corner café.** Follow a river across a city, take the railway out to the coast, or zoom out until the entire region fits on screen. Elsewhere generates the places you visit as you move, using the same JavaScript engine for the map, search results and game data.

![Northwick, a generated city with a winding river, bridges and individual street blocks](docs/images/hero.png)

<p align="center"><sub>Northwick &nbsp; / &nbsp; Halcyon &nbsp; / &nbsp; Zoom 15.51 &nbsp; / &nbsp; Captured in the offline viewer</sub></p>

## Start exploring

From a checkout, build with **Node.js 20 or later**.

```sh
node tools/build.mjs
```

Open **Elsewhere.html** in a browser. The file contains the engine, viewer, background workers, fonts and symbols. You can copy it to another computer and run it offline without a server, an API key or an install step.

| Try this | What to look for |
| :-- | :-- |
| **Places → Outer Isles** | Choose one of 64 numbered stops. Compare the terrain section with the structure above it, change the tide at Windward Sound or follow the S1 slider at **The buried crossroads** to trace the 3.56 km coastal loop. |
| **P** → Explore | Jump from the starting metropolis to a harbour, a peninsula or the open ocean. |
| **P** → Explore → Countries & capitals | Search by country, capital or language, then visit the city. |
| **P** → Explore → Landmarks | Visit a palace, observation tower, official residence, museum, opera house or memorial. |
| **P** → Explore → Neighbourhoods | Compare older streets, planned avenues, terraced housing and garden suburbs. |
| **P** → Explore → Landforms | [Follow a disappearing stream or visit a delta](docs/Landforms.md). Find a spring, trace one of the tidal outlets and explore the sand islands beyond the lagoon. |
| **P** → Explore → City levels | [Visit a hillside house, a suspended railway and an upper road](docs/Elevations.md). Inspect the section or jump to another station. |
| **P** → Explore → Infrastructure | [Visit the container port or a university](docs/Infrastructure.md). Trace a freight spur, inspect a berth or choose a gate for a walk to the library. |
| **T** → Live streets | Visit Briar at rush hour. Select a driver or walker, follow them, compare night and daytime demand, or stop a car and watch the queue clear when you release it. The in-game atlas shows the paused streets from your 3D session. |
| **Select a river** | Drag the water-level chart or use the arrow keys to follow the channel and inspect its width. |
| **P** → Biomes | Visit a landscape and look for changes in farms, forests and settlements. |
| **S** or **Shift-click** | Survey the map centre or a selected point. Under **Fieldwork**, compare garden yields, wild plant regrowth and fishing stock. |
| **P** → Nearby | Search for cafés, bakeries or pharmacies. Pick a result to inspect the generated feature. |
| **P** → Languages | Show the language overlay or jump to a city in any of 16 languages. |
| **L** → Layers | Toggle rivers, borders, terrain colours, transport, greenery, buildings and labels. |
| **D** → Pick two points | Switch between **Drive** and **Walk** to compare the same trip. The dotted green walk includes an estimated time at 4.8 km/h. |
| **E** → World saves | Save a portable HTML copy to keep this generator or reopen a JSON save in a matching build. |
| **R** · **Home** · **M** · **E** | Roll a new seed, return to the starting city, hide the controls or export the view. |

The ground survey measures the selected point. **Fieldwork** estimates the surrounding 128 m square using the same soil, vegetation and water data as Elsewhere 3D. Compare locations with the same seed and coordinates using **L** in the game. Fishing still requires reachable water and gardens need a clear outdoor site. Each survivor keeps a separate record of what has been gathered. For workshop supplies, choose one of clay, gravel, sand or rushes in each square per day.

**Export → Trail packs** turns up to 16 map centres into an ordered itinerary. Give each stop a name, choose **Add centre** and download the pack before changing worlds. Reopen it here to jump between stops, or take it to **J → Add-ons** in Elsewhere 3D on the same seed and generator. Recipe data survives edits to the stops. Both apps use the same [data format](app/trail-pack.js). The pack contains no executable scripts.

## A tour of the world

<table>
<tr>
<td width="50%"><img src="docs/images/world.png" alt="Coasts, highlands and the open sea at continental scale"><br><b>Continental scale</b><br>Climate and elevation colour the land between ocean basins.</td>
<td width="50%"><img src="docs/images/head.png" alt="A line of coastal towns linked by roads above a harbour"><br><b>Along the coast</b><br>Towns follow the shoreline with rail, a harbour and farmland inland.</td>
</tr>
<tr>
<td width="50%"><img src="docs/images/language.png" alt="Language overlay with Bengali, Hindi, Urdu and Arabic areas"><br><b>Regional names</b><br>Neighbouring settlements share naming traditions across broad areas.</td>
<td width="50%"><img src="docs/images/route.png" alt="A blue driving route crossing the river between two districts"><br><b>Street network</b><br>Junctions and connected roads become a graph for local pathfinding.</td>
</tr>
<tr>
<td width="50%"><a href="docs/Aviation.md"><img src="docs/images/air.png" alt="The curved terminal at Northwick Airport and its two runways"></a><br><b>Civil aviation</b><br>Northwick’s apron follows its curved passenger hall. Select a gate, bus stop or entrance to see how they connect.</td>
<td width="50%"><img src="docs/images/military.png" alt="The boundary of a fictional restricted area"><br><b>Restricted land</b><br>Hatched land-use boundaries reserve ground in the countryside.</td>
</tr>
</table>

### From a grass strip to a busy hub

Open **Places → Nearby → Airports** to find a terminal, a freight field, a seaplane base or a flying club. Try the seed `Halcyon` and choose **Passenger terminals**. At Northwick, compare the walk to the terminal with the drive to the drop-off.

For a transfer, try `Aviation-2b3123d8fa`. At Muara Harapan, choose **T2** and compare walking to T1 with driving around the loop.

[![Muara Harapan’s circular Terminal 2 and the shared airport plan](docs/images/aviation-pair.webp)](docs/Aviation.md#between-two-terminals)

[Explore the airport gallery, coordinates and game API →](docs/Aviation.md)

### Landmarks worth travelling for

<table>
<tr>
<td width="50%"><img src="docs/images/palace.png" alt="Moorby Palace shown with its wings, fountains, gardens and architectural illustration"><br><b>Moorby Palace</b><br>A formal approach leads into a courtyard. Behind the main range, paths separate clipped hedges and flower beds.</td>
<td width="50%"><img src="docs/images/tower.png" alt="Millcombe Tower with four piers in a public square and a drawing of its steel lattice"><br><b>Millcombe Tower</b><br>A 370 m steel observation tower rises above a public plaza in Millham. Pedestrians can cross beneath it.</td>
</tr>
</table>

These are two landmarks from the seed `Halcyon`. Change the seed to get new names, dimensions and sites. The generator reserves land before it divides a district into ordinary streets. A building’s footprint, entrance, grounds and paths share that plot. Select it to see its architectural sketch or expand **Map tags** to inspect the data.

[How landmark placement, search and exports work →](docs/Landmarks.md)

### What changes when you hide the labels?

[Compare six neighbourhoods at the same scale](docs/Neighbourhoods.md). Look for the narrow brick terraces, the deep open courts and the long shaded porches. The same gallery compares street lengths and junctions in twelve town centres before and after the street redesign.

### Drive a mountain pass

Choose **Places → Mountain roads** and follow a hairpin up the hillside. Click a road and move the elevation marker to see where the route climbs. [Compare the same valleys and villages before and after the change](docs/Mountain-roads.md).

### Explore the mountain forests

[![An unbroken forest between rocky ridges on Jacaranda](docs/images/remote-forest.webp)](docs/Wilderness.md)

Open **Places → Landforms** on Halcyon for eight new [river and coastal walks](docs/Landforms.md). Preview flooding on the Marstead, follow the tide across Birchway Flats or sound the depths of Kaldvik Fjord. The same starts are in **Postcards → River bends** and **Sea inlets** in Elsewhere 3D.

Visit [Niederstadt Narrows or Banyu Raya Gorge](docs/Landforms.md) in **Places → Landforms**. Move the slider across the valley to match each height with its place on the map. In Elsewhere 3D, open **Postcards → Canyons** for six views on the same terrain.

In **Places → Landforms**, look for **Waterfalls**. Compare the drop, bedrock and wet width of six forms in Halcyon. Click a pool or fall to read its section, then follow its stream. The matching 3D starts are in **Postcards → Waterfalls**. [Read the survey](docs/Headwaters.md).

Choose **Places → Wilderness** to visit a remote summit, or type `wilderness` into Explore. A wet valley can have fertile soil and still be too isolated to farm. [Visit four regions without roads and see how they were surveyed](docs/Wilderness.md). From the slopes of Jacaranda, [follow a 17 m waterfall through nine connected stream and river sections](docs/Headwaters.md).

### Follow the water downhill

![The selected Bengali river and its interactive water-level profile](docs/images/river.webp)

The dot on this river sits 10.85 km downstream from the start of the selected section. Drag the chart to move the dot along the bends. **Visit selected point** zooms in on that spot. In a game, [read the same profile](docs/OSM-and-generation.md#follow-a-river) to move a boat along the channel or find where two rivers meet.

### From a search result to a game object

![Cafés in central Northwick with numbered pins, names and distances](docs/images/shops.png)

Find landmarks, airports and military areas with a regional search of up to 250 km. Local businesses use a smaller radius of up to 5 km.

The search runs against the generated world, including streets beyond the screen. Each result includes its feature ID, tags, coordinates and straight-line distance. Your game can reuse the same café as a meeting point, a delivery address or a saved destination.

## How the layers fit together

Follow development of Elsewhere V2 in the [technical assessment](docs/V2-assessment.md) and [design decisions](docs/V2-design.md). The [measured release checks](docs/Readiness.md) track what has been verified.

![An exploded illustration showing terrain, settlement networks, street blocks and gameplay features](docs/images/layers.svg)

1. **Start with the land.** A seed controls continuous fields for coastlines, relief, moisture and temperature. The engine samples them wherever the player looks. At a distance, country names and capitals help you find your bearings. Their borders follow a separate layer of geography.
2. **Place the population.** The regional network connects settlements at different scales. Large cities grow around several centres and transit stops. Neighbouring towns can merge into the outskirts.
3. **Build a neighbourhood.** Roads and riverbanks enclose districts. The generator divides these into blocks, assigns land uses and fits buildings to street frontages. Demand falls toward the countryside.
4. **Ask for a view.** A browser worker generates the requested area and level of detail. On wide views a second worker can shade the terrain at the same time. Canvas draws the layers, then places labels where they fit. Game code can query the same world without loading the viewer.

[Read the generation guide](docs/OSM-and-generation.md) for the stages, zoom levels, source files and limitations. The [Carto inventory](docs/carto-layers.csv) indexes the upstream style layer by layer.

[See how Fairport meets the fields](docs/Fairport.md) with matching street views and routing checks across 166 towns.

## Use it in a game

```js
import { createWorld, route } from './src/index.js';

const world = createWorld('Halcyon');
const player = [0, 0];
const country = world.countryAt(...player);
if (country) console.log(country.name, country.capital.name);

const [cafe] = world.nearby(player, 'cafe', { radius: 1200, limit: 1 });

if (cafe) {
  const trip = route(world, player, cafe.p);
  console.log(cafe.name, cafe.feature.tags, trip?.metres);
}

const chunk = world.chunk(0, 0, 16);
const buildings = chunk.features.filter(f => f.tags.building);
console.log(chunk.id, buildings.length);
```

- **World space** uses metres. X increases eastward and Y increases southward. The origin is the starting city.
- **Airports** expose their runway layouts, operating roles, access rules and public arrival points through [`world.airportsIn(bounds, options)`](docs/Aviation.md#use-the-game-records).
- **Plots** link buildings to frontages, entrances, occupants and shared holdings. [Query property boundaries](docs/V2-parcels.md) with `world.parcelsIn(bounds)`.
- **Rivers** have a direction, a downstream ID and a water level. `world.riverProfile(id)` supplies coordinates, metres along the channel, surface elevation and width. `world.watercourseAt(x, y)` measures distance from the bank.
- **Countries** have a stable ID, a label position and one capital chosen from actual cities. `world.countryAt(x, y)` returns `null` at sea or in a region with no eligible city. `world.countriesIn(bounds)` returns regions with a label or a capital in the window.
- **Streaming** uses integer chunk indices, including negative ones. Features crossing a boundary can appear in both chunks. Deduplicate by feature ID.
- **Detail** depends on zoom. Use an overview for long journeys and request small windows at street level. Routes are computed within a local window and can return `null`.

### Keep a world across updates

In **Export → World saves**, choose **Save portable HTML** before updating. Open the resulting file to keep playing with the same generator, seed, camera and layers. **Save JSON** creates a smaller file for a matching build. **Open JSON** checks the file before replacing the open world. If the generator has changed, open your portable copy and load the JSON there.

A game can store its own progress in the same format. The example assumes the `world` and `player` variables above.

```js
import { saveWorld, restoreWorld } from './src/index.js';

const text = await saveWorld(world, {
  camera: { x: player[0], y: player[1], z: 16.75 },
  layers: { labels: true, terrain: true },
  progress: { player, visited: [], inventory: ['map'] }
});

const restored = await restoreWorld(text);
console.log(restored.world.generatorId, restored.progress.inventory);
```

Keep the game code and its engine build with the save. Elsewhere preserves JSON progress up to an **8 MiB total file size** and leaves its meaning to your game. The viewer and 3D game pass `compact: true` to `saveWorld`. Small files are identical to ordinary saves. When a native document exceeds 8 MiB, this option wraps the original checksummed document in a gzip envelope (`elsewhere.world/gzip-1`). Keep a matching copy of the viewer or game that supports this format. Older viewers cannot open compact files. Both the input (32 MiB expanded) and final JSON file (8 MiB) must fit. Compression depends on the data. The reader checks the byte counts, gzip stream, checksum and generator before restoring. A failed export leaves the local game intact. Save checksums require Web Crypto, available in the offline viewer, Node.js and secure browser contexts. Run `node tools/build.mjs` after editing the generator to refresh the identity in the engine, viewer and exports. See [how we tested upgrades](docs/Release-evidence.md#restore).

World coordinates are metres from the starting city. Positive X runs east and positive Y runs south. For example, X = −12.25 and Y = 6 is 12.25 m west and 6 m south. The link field `z` is map zoom. **Copy view link** preserves full coordinate precision even when a label uses rounded figures. Seeds are case-sensitive and use up to 80 UTF-16 units. A supplementary character such as 𠮷 occupies two. Accents, punctuation and internal spaces matter.

A local map link contains only the seed, position, zoom and active tour or traffic settings. **Copy view link** previews it before copying. Exported worlds also contain any saved progress. Back them up privately and keep the matching HTML.

From a clean checkout, run `node tools/build.mjs` and `node tools/artifact.mjs` to compare the HTML against its source revision, inventory and SHA-256 receipt. The candidate workflow uses Node 24.22.3, runs the complete test suite and retains the receipt and test report. Compare two independently verified receipts with `node tools/artifact.mjs --compare first.json second.json`.

## Export a district

Use the viewer for a PNG or local extract. For a reproducible 3.2 × 2.6 km extract around Northwick, run the command below. Arguments are output directory, seed, centre X, centre Y, width and height.

```sh
node tools/export.mjs exports Halcyon 0 -165 3200 2600
```

| File | Use |
| :-- | :-- |
| `world.json` | Game geometry in local metres with tags and feature IDs |
| `streets.json` | Nodes and edges for local navigation |
| `region.geojson` | Inspection in GIS tools |
| `region.osm` | OSM XML for an isolated import and reference rendering |
| `manifest.json` | Bounds, feature counts, version, byte length and SHA-256 for each file |

The [independent reader](tools/district-check.py) uses Python 3 and its standard library. It checks the native map, geographic projection, winding, holes, XML members, road directions and approach-specific turn restrictions. To check the district above, run `python tools/district-check.py exports`. To exercise all four formats across twenty districts, use a new directory.

```sh
node tools/district-survey.mjs qa/districts
python tools/district-check.py --corpus --controls qa/districts
```

The [survey](tools/district-survey.mjs) includes urban streets, stations, a small crop, two motorway interchanges, ports and a waterfall without a road. It writes `cases.json` containing expected journeys and feature lookups for independent clients. Nine altered records exercise structural rejection separately from file hashes. The reader checks the exported geometry and references within the crop. It cannot establish that every world outside these samples has valid topology.

A street node has a position in metres east and south. Each `next` entry holds the destination node, distance in metres and way ID. The edge table adds travel seconds and the one-way flag. At a restricted junction, look up `turns.arrivals[at][from]`, subtract the node count, then read the list of blocked destination nodes in `turns.states[index].blocked`. Indices are local to the file. The same street data works with `pathfind` after a JSON round trip.

> **Fictional geography.** Exports place the local map at synthetic geographic coordinates. Never upload these features to OpenStreetMap. The interactive viewer interprets a selection of Carto styles. The optional [reference renderer](carto/) runs the upstream stylesheet separately.

## What we check

[Visual reviews](docs/reviews/) pair ten generated locations at a time with comparable OpenMapTiles views. Each includes the seed, camera and a link to the real place. [Open issues](https://github.com/BarneyChambers/Elsewhere/issues) track the differences that affect how the map looks or plays.

To inspect the changes offline, open [docs/reviews/index.html](docs/reviews/index.html) in your local copy. Press **/** to find an issue, place, seed or topic across all reviews. Try `#46` for a close-up of a coastal pond. Drag the divider to compare matching views. **Explore this view** reopens the exact camera in your current build. To reproduce an inspection, run `node tools/review.mjs 2` for the camera list or add a new output folder to [render all ten screenshots](docs/Reviewing.md).

[Map checks](docs/reviews/checks.html) revisits previous fixes, compares four neighbouring game chunks with one continuous map and tests a closer zoom. Open the page from a local checkout to explore flagged examples. The [119 fixed sites](tools/control-sites.json) use the same coordinates in each survey. A second sample looks for the same issues in new places.

**For a game release**, [check the production plan](docs/Readiness.md) and run `node tools/readiness.mjs`. It tracks the evidence for saved worlds, reachable destinations, regional variety, frame times and data compatibility.

The [realism audit and roadmap](docs/Realism.md) compares all 16 OpenMapTiles layer families, with examples of missing details and nine areas to improve. [Compare repeated layouts in 56 worlds](docs/variety/) or [see the measured tag inventory](docs/feature-inventory.json).

The [validation report](docs/Validation.md) compares Northwick with six real-world sampling windows. Across [twelve generated city centres](docs/Validation.md#street-spacing-across-twelve-city-centres), median street length fell from 18.52 to 15.29 km per km². Three still have denser street networks than the busiest of the four urban reference areas.

The [performance notes](docs/Performance.md) explain how to measure a cold start, a pan and the time spent drawing a busy neighbourhood. They also cover checks for incomplete exports and stale views.

## Inside the repository

| Directory | What lives here |
| :-- | :-- |
| [src](src/) | Seeded geography, regional networks, urban growth, search, rendering and exports |
| [app](app/) | Browser interface, map controls and background workers |
| [tools](tools/) | Offline packer, exporter, benchmark, font and style tooling |
| [tests](tests/) | Generator tests, browser checks and independent geometry validation |
| [docs](docs/) | [Generation guide](docs/OSM-and-generation.md), [checks](docs/Validation.md), [reviews](docs/reviews/) and screenshots |
| [vendor](vendor/) | Bundled libraries, fonts and third-party notices |

Use `node tools/check.cjs --list tools/feature-inventory.mjs` to preview direct references and code map routes. Run the same selection with `node tools/check.cjs --focus tools/feature-inventory.mjs`. Omit paths after either flag to inspect changes against HEAD and untracked files. Stage new files and update the map first. An empty or unmatched selection fails with guidance. Add explicit tests for indirect dependencies and generated content. Full runs retain every file and run in isolated processes.

For a focused run use `node tools/check.cjs tests/check.test.js` with one or more explicit paths. Omit paths for the full suite. Across local checkouts, one short run (up to 12 files) and one larger run can overlap with two file workers each. Test runners request below-normal priority and on Windows share up to six logical processors when started with the default affinity. A busy slot waits up to 60 seconds and then fails. Browser reviews share a separate single slot and fail fast if busy. The locks use loopback ports 43891–43893 and expire on process exit. Direct Node test commands bypass these limits.

Run `node tools/check.cjs` for the generator checks and `node --expose-gc tools/benchmark.mjs` to measure cold generation, nearby movement and memory use.

The original world generator uses [OpenStreetMap tagging conventions](https://wiki.openstreetmap.org/wiki/Map_features) and styling derived from [OpenStreetMap Carto](https://github.com/openstreetmap-carto/openstreetmap-carto). It generates its own geometry and names. No live tile service is required.

### Published pair check

On a push to either main branch and once a day, GitHub Actions compares the published atlas commit with the game’s Elsewhere gitlink. It allows 90 seconds for the second push and reports drift without changing either repository. Use the paired publisher for updates. Offline builds require no network checks.

### Identify a portable build

Run node tools/build.mjs to write Elsewhere.html and dist/atlas-manifest.json. Archive both together. The receipt records the package version, Git source, save schema, generator identity, an inventory of app, engine and vendor inputs and the SHA-256 of the exact HTML bytes. A source ending in -modified includes local edits. An archive with no Git checkout records archive. Do not use either as a release revision. Compare the receipt with a trusted copy when restoring an old world.
