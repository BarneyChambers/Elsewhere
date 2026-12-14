# Elsewhere V2 · What to keep and where to intervene

**Phase A • 14 December 2026 • [Engineering baseline aedbf35](https://github.com/BarneyChambers/Elsewhere/tree/aedbf356448a8c6b499c5008eaa48563f48ee4e8)**

The first place to intervene is the decision about what to build beside a street. In one direction that decision depends on terrain, travel and a settlement’s history. In the other direction it determines the homes, jobs, services and journeys a player should find. The existing engine already knows a great deal about the street. It has no shared account of its catchment.

[Generation guide](OSM-and-generation.md) · [Earlier realism inventory](Realism.md) · [Field comparisons](reviews/) · [Test methods](Validation.md) · [Release criteria](Readiness.md)

## What generates what

This graph describes information flow. A JavaScript module can participate in more than one step. The viewer asks for a rectangle and a level of detail, so there is no global pass over the map.

```mermaid
flowchart TD
  W["World · string seed, hash, metre coordinates"] --> G["Land, relief, climate"]
  G --> R["Catchments, profile, banks, basins"]
  G --> H["Habitat, cover, fertility"]
  G --> L["Coasts, islands, beaches"]
  H --> S["Ranked settlement candidates"]
  L --> S
  R --> S
  W --> C["Names and 16 language regions"]
  C --> S
  S --> P["Countries and seats"]
  S --> M["Growth, hubs, reserved ground"]
  S --> A["Inter-town roads and rail"]
  R --> A
  A --> D["Town plan or metro subdivision"]
  M --> D
  L --> D
  R --> D
  D --> B["Ward and street faces, land uses"]
  B --> T["Frontage plots, footprints and doors"]
  T --> U["Address, tenant, approach, details"]
  H --> F["Fields and yards"]
  A --> F
  B --> F
  P --> Q["World.query"]
  F --> Q
  U --> Q
  A --> Q
  Q --> X["Game and exchange formats"]
  Q --> Y["Road graph, local trips, search"]
  Q --> Z["Worker display packet, terrain, Canvas"]
```

## Reading the engine

| Existing capability | Data and dependencies | Constraint on a change |
| :-- | :-- | :-- |
| [World](../src/world.js) and [math](../src/math.js) | The seed is stringified and hashed. Cells and parents supply local random streams. X runs east and Y south in metres. At zoom *z*, pixels span 100,000 / 2ᶻ m. Chunks span 2 to the power of max(8, 25 − floor(*z*)) m. | A chunk requests an area. The seed, a stable parent and feature coordinates define its contents. Preserve negative coordinates, ID deduplication, finite bounds, cache eviction and the distinction between query scale and camera scale. |
| [Physical geography](../src/geography.js), [relief](../src/relief.js), [habitat](../src/habitat.js), [drainage](../src/drainage.js), [shore](../src/coast.js) | Continuous fields, shared catchment junctions, discharge, water levels, valley constraints, contour polygons and inland basin checks already exist. Planetary shading, regional planning height, bank height and detailed terrain serve different resolutions. | A ridge above the coastal shelf recently steered streets in the wrong direction. Sample the appropriate surface for the decision. Keep rivers upstream of settlements and avoid recursion into local street generation. |
| [Settlement network](../src/network.js), [growth](../src/growth.js), [language regions](../src/languages.js), [countries](../src/politics.js) | Candidate spacing is 53.4, 15.7 and 4.18 km. Positions move within cells, toward coasts or out of the eligible set. Terrain suitability, larger parents, existing coasts and river proximity already matter. A separate start region ensures a playable origin. Metros include former towns. | Preserve ranked parent checks. A candidate cannot ask for the completed roads that depend on its existence. Coarse placement needs a cheap, non-recursive estimate of opportunity. |
| [Long routes](../src/alignment.js), [climbs](../src/climbs.js), [expressways](../src/express.js), [topology](../src/topology.js) | Complete links use terrain samples, passes, occasional switchbacks, railway works, ramps and level-aware noding. Urban streets and crossings enter later. | Village approaches also bound house plots. Preserve them. A projected ground slope is distinct from a constructed road grade. Use the same physical restrictions in game and exported graphs. |
| [Metropolis](../src/metro.js), [town](../src/city.js), [fringe](../src/fringe.js), [landmarks](../src/landmarks.js), [facilities](../src/facilities.js) | Hubs, major corridors, waterways and reservations divide a metro into wards. Smaller settlements use a town plan. Both reach `parcelate`. Historic, grid, garden, terrace and lane layouts and hill terraces exist. Outer blocks thin out near town edges. | The name `grade` in `districtPlan` denotes development position. Use separate terrain variables. Preserve established roads and sites. A split face can change hundreds of downstream ordinal IDs. |
| [Buildings](../src/blocks.js), [architecture](../src/architecture.js), [addresses](../src/addresses.js), [commerce](../src/commerce.js), [countryside](../src/country.js) | Frontages and road buffers constrain lots. Six construction traditions adapt actual footprints, roof and wall materials. Some businesses check floor area or service spacing. Opening hours and private paths exist. Farms use fertility and access. | Keep placement, frontage, numbering and business streams independent. Preserve the parcel after construction where the game needs it. A private driveway is a physical arrival without granting public through access. |
| [Public API](../src/index.js), [search](../src/search.js), [routing](../src/path.js), [exchange](../src/export.js), [saves](../src/saves.js) | Native modules run without a viewer. Detail, roads-only and points-only queries share a world. Game geometry, OSM XML, GeoJSON and street graphs have different precision and IDs. Saves record the generator digest. | A route along a line must also exist in the matching query and export. Keep runtime relationships out of invented OSM tags. Never silently restore a different generator under a saved world. |
| [Offline build](../tools/build.mjs), [workers](../app/worker.js), [display](../src/display.js), [viewer](../app/viewer.js), [drawing](../src/render.js) | The local packer embeds core scripts in a shared scope. Background generation can run in parallel with the relief worker. The display cache packs houses, simplifies geometry and transfers typed arrays. Labels have priorities and collision checks. | A new module must pass strict bundle compilation as well as native imports. Keep heavy simulation records out of display packets. Measure actual browser completion and retained memory. |

## What the evidence says

The [original comparison](Validation.md#intersection-patterns) showed low through-street continuity in 11 of 12 city centres, while one planned city sat at the other extreme. The [eighth review](reviews/08/) and the following street changes raised the median four-arm share on the historic sample from 2.57% to 10.34%. This is a useful improvement. The Luxembourg reference is geographically narrow and cannot establish a universal target.

The [ninth review](reviews/09/) shows a second issue. A large capital can have convincing individual blocks but repeat the same subdivision right across a hillside. In other scenes, fields, the railway, a terminal and a shop can each be recognisable without a coherent trip connecting them. Comparing screenshots helps select a question. Reading the feature graph answers it.

The [fixed site list](../tools/control-sites.json), fresh site draws and [continuity tests](../tools/continuity-audit.mjs) already exercise caching, chunk joins, doors, trees, rail, marinas and settlement size. The [independent polygon check](../tests/geometry.py) reconstructs data outside the engine. Browser tests drive real downloads and recovery. Important gaps remain.

- A door close to a path can still be on the wrong side of a barrier. A platform near a railway does not establish a working service or transfer.
- Counting OSM tags measures vocabulary. It cannot establish that homes fit their lots, a school serves nearby households or local jobs correlate with transport.
- Pan comparisons need counts of checked, excluded and unmatched features. Shared IDs alone can conceal a disappearing feature. A fixed camera can also miss an upstream seed-dependent change.
- The [benchmark](../tools/benchmark.mjs) separates generation, raster, transfer and retained memory. A release needs the [browser measurement](../tools/browser-benchmark.cjs) too. Warm cache timings alone miss first visits and long sessions.
- The [95-point plan](Readiness.md) is an evidence checklist. It cannot by itself establish how convincing the map looks or whether a new ruleset reproduces a previous save.

## Ranked interventions

| Rank | Problem to solve | Extend first | How to challenge it |
| --: | :-- | :-- | :-- |
| 1 | Population mostly follows radius or a metropolitan range. Land-use thresholds and shops make partly independent decisions. | Couple settlement opportunity, resident and job budgets, neighbourhood demand and street access. Expose the inputs and realised outcomes to a game. | Check conservation, nearby and distant neighbourhoods, deterministic order and controlled changes to access. |
| 2 | The same street subdivision and building stock appear in places with different histories. | Use development periods, terrain and employment around the existing hubs and approaches to control block cuts, plots, permeability, setbacks, frontage, heights and institutions. | Compare fully built districts, label-free, with density and junction distributions by development pattern. Check land reservations and parcel containment. |
| 3 | Existing roads, stations and stops do not yet support a complete multimodal journey. | Extend the existing graph and service geometry with permitted travel, boarding, transfers, arrival paths, cycling, frequency and freight access. | Route from a door to a door, vary restrictions, verify every change of vehicle and remove a critical link. |
| 4 | Low-lying banks, sheltered mouths and exposed mountain approaches have little common influence on development. | Reuse channel topology, climate and shore fields for flood exposure, soils, farm choice, natural formations, steep streets and crossings. | Trace source to mouth and cross the banks. Test dry and wet surfaces at multiple scales. |
| 5 | The player needs to discover the causes and use them. | Join inspection, search, transport, visual hierarchy, relationship-aware export and saved worlds to the same model. | Test a played journey in the offline browser and replay the export without generating a world. |

Run comparison, speed, continuity and recovery checks throughout these interventions. The current generator, original reviews and source identity are the control. Keep measured gains and losses together.
