# Elsewhere code map

[File guide](#file-guide) · [Change routes](#routes) · [100 geography visits](docs/Feature-map.md) · [Paired release](#paired-release) · [3D code map](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/CODEMAP.md)

Start with [World](src/world.js) for a change to places and [the viewer](app/viewer.js) for a change to how people explore them. The native entry point is [src/index.js](src/index.js). The 3D game pins this entire repository as `Elsewhere`. Its embedded viewer and its world workers share that pin.

For an embedded atlas, set `data-atlas="1"` on the same-origin iframe before assigning the unmodified viewer to `srcdoc`. Supply the initial view in `data-viewport`, the active character’s seed in `data-survivor` and optional `data-link` and `data-close-keys`. The [viewer bridge](app/embedded.js) posts `elsewhere-atlas` views on render changes. Reply from the parent with `source="elsewhere-game"` and an action of `view`, `focus` or `progress`. Echo the generator, seed and revision from the latest view. The revision changes on every world load, even on return to a previous seed. Progress inside an explicitly opened file belongs to that file. Read the live view with `window.atlasView()`. Check `pending` for an edited seed and send `applySeed` to load it before starting a game.

The [shared planner](src/routing.js) takes the atlas or field profile. A lift can change the floor without changing the horizontal coordinates. Both clients check this with `usableRoute`. The [save reader](src/saves.js) preserves the ordinary format for current water levels. Other stages require the atlas and use `elsewhere.world/lake-1` so old readers cannot silently change the terrain.

```mermaid
flowchart LR
  Seed["Seed + bounds"] --> World["World.query"]
  Terrain["Terrain + water"] --> World
  District["Settlements + transport"] --> World
  Grade["Ground + structure surveys"] --> World
  World --> Worker["Atlas worker"]
  Worker --> Frames["Map frames"]
  Frames --> View["Viewer + inspector"]
  World --> API["Search, routing, export"]
  World --> Land["3D Land.generate"]
  Land --> Play["Meshes + movement"]
  View --> Embedded["Embedded atlas"]
```

## Before changing a place

1. Reproduce it with the same seed, coordinates and feature ID. `World.query([west, north, east, south], 19, { elevations: true })` works in **metres east and south**. The camera zoom can be fractional. The generator samples whole zoom levels.
2. Distinguish `terrainAt(x, y)` from `groundAt(x, y)` and `elevationProfile(feature, index)`. Check the surveyed structure as well as the land beneath it. An elevated road and a pavement can share a plan location. [Elevation conventions](docs/Elevations.md) explain the fallback for ordinary features.
3. Recheck across a crop edge and below street zoom. A feature occupying several windows keeps one ID. Review routing, search, exported geometry, the inspector and the matching 3D sector. [Validation](docs/Validation.md) covers the broader checks.
4. The offline build concatenates the modules listed in [build.mjs](tools/build.mjs). Add new engine files in dependency order. The viewer and workers share one copy of the engine source. The packer checks that the assembled worker matches the original exactly. Viewer helpers share a scope. A missing import edge in the code map can mean the packer supplies the symbol.

## Systems

- [World and geometry](#world-and-geometry) · [Terrain and climate](#terrain-and-climate) · [Rivers and coasts](#rivers-and-coasts) · [Karst and heritage](#karst-and-heritage) · [Water engineering](#water-engineering)
- [Settlement growth](#settlement-growth) · [English villages](#english-villages) · [Names and local life](#names-and-local-life) · [Blocks and buildings](#blocks-and-buildings) · [Street levels](#street-levels) · [Roads and rail](#roads-and-rail)
- [Outer Isles](#outer-isles) · [Ports and campuses](#ports-and-campuses) · [Airfields](#airfields) · [Interactive atlas](#interactive-atlas) · [Saves and exports](#saves-and-exports) · [Release and pairing](#release-and-pairing)
- [Review and benchmarks](#review-and-benchmarks) · [Geometry libraries and fonts](#geometry-libraries-and-fonts)

## Routes

Follow a row from left to right when making a change. These are reading orders. The offline map also shows actual imports and the files that use each module.

| Change | Follow the code | Check it |
| --- | --- | --- |
| Choose art by role and slot | [admit a seed](src/world-depth/admit.js) → [named draws](src/world-depth/random.js) → [index or ordered deck](src/world-depth/direction/pick.js) | [64 archived draws, field errors and save return](tests/world-depth-direction.test.js) |
| Estimate local harvests | [landscape](src/landscape.js) → [field survey](app/field-survey.js) → [ground survey](app/survey.js) → [3D · sectors](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/tiles.js) → [3D · inspection](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/inspection.js) | [field survey](tests/field-survey.test.js) · [3D · fieldwork](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/fieldwork.test.mjs) |
| Survey an island crossing | [isles](src/isles.js) → [survey](src/isle-survey.js) → [grade](src/grade.js) → [island sections](app/isle-panel.js) → [3D islands](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/isles.js) | [surveys](tests/isles.test.js) · [playable levels](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/isles.test.mjs) |
| Follow a signed road or a mainline turnout | [corridors](src/network.js) → [motorway numbers](src/express.js) → [shared rail and turnout geometry](src/topology.js) → [XML](src/export.js) | [regional roads](tests/metro-routes.test.js) · [ramps](tests/motorway-forks.test.js) · [shared tracks](tests/shared-mainlines.test.js) |
| Walk to a surface train | [regional service](src/network.js) → [coastal halts](src/coast.js) → [town plan](src/city.js) → [city lines](src/metro.js) → [platforms](src/rail-platforms.js) → [street](src/detail.js) → [3D · shelter](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/rail-platform.js) | [directions](tests/rail-platforms.test.js) · [boarding audit](tools/railway-boarding.mjs) |
| Survey an underground railway | [settlement](src/metro.js) → [network](src/underworld.js) → [profiles](src/railway-survey.js) → [street access](src/detail.js) → [world](src/world.js) → [kerb links](src/topology.js) → [walking graph](src/path.js) · [export](src/export.js) | [network](tests/underworld.test.js) · [swept clearances](tests/railway-clearance.test.js) · [station walks](tests/oversized-wards.test.js) · [outer approaches](tests/subway-entrances.test.js) · [3D · street to platform](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/underworld-access.test.mjs) |
| Find an English village | [site](src/network.js) → [village rules](src/shires.js) → [plan](src/city.js) → [tour](src/shire-survey.js) · [search](src/search.js) → [guide](app/shire-panel.js) | [village visits](tests/shires.test.js) |
| Follow the village lane | [blocks](src/blocks.js) → [churchyard](src/shire-church.js) · [gardens](src/shire-gardens.js) · [pasture](src/country.js) → [3D · lanes](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/shire-lanes.js) | [farms and cottages](tests/shires.test.js) · [church](tests/shire-church.test.js) |
| Generate a district | [index](src/index.js) → [world](src/world.js) → [network](src/network.js) → [metro](src/metro.js) → [blocks](src/blocks.js) | [world](tests/world.test.js) · [neighbourhoods](tests/neighbourhoods.test.js) |
| Check viewer controls and per-seed drafts | [controls](app/shell.html) → [viewer](app/viewer.js) → [traffic](app/street-panel.js) · [trail packs](app/trail-pack.js) | [viewer controls](tests/viewer-controls.cjs) · [trail editor](tests/trail-pack.test.js) |
| Draw a map frame | [viewer](app/viewer.js) → [worker](app/worker.js) → [display](src/display.js) → [frame-data](app/frame-data.js) → [render](src/render.js) | [frame-data](tests/frame-data.test.js) · [rendering](tests/rendering.test.js) |
| Find a street address | [names](src/names.js) → [addresses](src/addresses.js) → [commerce](src/commerce.js) → [search](src/search.js) | [street-names](tests/street-names.test.js) · [addresses](tests/addresses.test.js) · [commerce](tests/commerce.test.js) |
| Place a junction beside a bridge | [bank profiles](src/drainage.js) → [ward layout](src/metro.js) → [bridge spans](src/topology.js) → [export](src/export.js) | [survey](docs/Bridge-approaches.md) · [river junctions](tests/river-junctions.test.js) · [3D road tiles](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/signals.test.mjs) |
| Coordinate street traffic | [traffic rules](src/traffic-rules.js) → [detail](src/detail.js) → [path](src/path.js) | [traffic](tests/traffic.test.js) · [road repairs](tests/road-repairs.test.js) · [river junctions](tests/river-junctions.test.js) |
| Check a directed detour or terminal approach | [junctions](src/topology.js) → [road graph](src/path.js) → [route access](src/world-depth/link/contract.js) | [clearance, closure and turn examples](tests/world-depth-link-contract.test.js) |
| Read a drive route in each direction | [access and lanes](src/traffic-rules.js) → [route](src/path.js) → [road guide](src/roadbook.js) → [3D · guidance](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/navigation.js) | [rules and export](tests/drive-rules.test.js) · [passes, slips and town limits](tests/roadbook.test.js) |
| Follow live streets | [street network](src/traffic-network.js) → [street life](src/street-life.js) → [clearance](src/street-clearance.js) → [street panel](app/street-panel.js) | [network](tests/traffic-network.test.js) · [movement](tests/street-life.test.js) |
| Check a mountain pass | [alignment](src/alignment.js) → [pass grades](src/pass-grade.js) → [elevations](src/grade.js) → [profile chart](app/river.js) | [pass grades](tests/pass-grade.test.js) · [hillside roads](tests/hillside-roads.test.js) |
| Connect streets and trains | [network](src/network.js) → [alignment](src/alignment.js) → [detail](src/detail.js) → [topology](src/topology.js) → [path](src/path.js) | [rail-crossings](tests/rail-crossings.test.js) · [transport](tests/transport.test.js) |
| Follow a route or pick a crowded map pin | [viewport and input](app/navigation.js) → [route and labels](app/viewer.js) → [responsive controls](app/theme.css) | [viewer controls](tests/viewer-controls.cjs) · [journeys](tests/routes.cjs) |
| Compare walking, cycling and step-free journeys | [planner](app/viewer.js) → [worker](app/worker.js) → [route profiles](src/routing.js) → [access rules](src/travel-modes.js) → [graph](src/path.js) → [3D · field map](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/map.js) | [travel modes](tests/travel-modes.test.js) · [planner layout](tests/routes.cjs) |
| Plan a train or ferry journey | [public services](src/passenger-services.js) → [boarding faces](src/rail-platforms.js) → [journey planner](src/journey.js) → [3D · connecting walks](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/itinerary.js) | [changes and service costs](tests/journey.test.js) · [accessible platforms and ferries](tests/passenger-services.test.js) |
| Ride to a stand and continue on foot | [park entrances](src/blocks.js) → [search](src/search.js) → [bicycle parking](src/cycle-parking.js) → [3D · dismount](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/cycles/access.js) | [stand spacing](tests/park-stands.test.js) · [connections](tests/cycle-parking.test.js) · [Clamaumont](tests/cycle-commute.test.js) |
| Follow the pavement across a side street | [street plan](src/detail.js) → [shared track and kerb cuts](src/active-streets.js) → [export](src/export.js) → [3D · tactile paving](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/active-street.js) | [continuous paths](tests/active-streets.test.js) |
| Navigate an urban roundabout | [town network](src/town-circles.js) → [kerb returns](src/circle-layout.js) → [streets and paths](src/circle-streets.js) → [3D · junctions](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/junctions.js) | [six approaches in 高湾](tests/town-circles.test.js) |
| Check sharp turns at the edge of town | [city](src/city.js) → [fringe](src/fringe.js) → [topology](src/topology.js) → [3D · tiles](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/tiles.js) | [town-fringe](tests/town-fringe.test.js) · [mountain-districts](tests/mountain-districts.test.js) · [3D · roadbed](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/roadbed.test.mjs) |
| Follow a geological section | [plates](src/tectonics.js) → [surveys](src/landforms.js) → [contours](src/form-survey.js) → [Places](app/geomorphology.js) → [3D · grade](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/relief.js) |
| Sample the ground | [geography](src/geography.js) → [relief](src/relief.js) → [drainage](src/drainage.js) → [foothills](src/foothills.js) → [grade](src/grade.js) → [world](src/world.js) → [3D · ground](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/ground.js) | [elevation](tests/elevation.test.js) · [3D · ground-surface](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/ground-surface.test.mjs) |
| Add a split house and garden | [parcels](src/parcels.js) → [hillside-home](src/hillside-home.js) → [grade](src/grade.js) → [section](app/section.js) → [3D · hillside](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/hillside.js) | [elevation](tests/elevation.test.js) · [3D · hillside](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/hillside.test.mjs) |
| Drive between U1 and the street below | [lane survey](src/interchange.js) → [road and level checks](src/routing.js) → [route choices](app/viewer.js) → [3D · directions](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/itinerary.js) | [ramps, return trip and missing lanes](tests/interchange.test.js) · [road signs](tests/roadbook.test.js) |
| Lay out S1, the arcade and the upper street | [interchange](src/interchange.js) → [interchange-panel](app/interchange-panel.js) → [3D · city-levels](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/city-levels.js) → [3D · monorail](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/monorail.js) | [interchange](tests/interchange.test.js) · [3D · interchange](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/interchange.test.mjs) |
| Trace a disappearing river | [material](src/material.js) → [drainage](src/drainage.js) → [karst](src/karst.js) → [karst-panel](app/karst-panel.js) → [3D · karst](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/karst.js) | [karst](tests/karst.test.js) · [3D · karst](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/karst.test.mjs) |
| Build a delta and barrier islands | [headwaters](src/headwaters.js) → [drainage](src/drainage.js) → [sediment](src/sediment.js) → [delta-panel](app/delta-panel.js) → [3D · shore](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/shore.js) | [sediment](tests/sediment.test.js) · [3D · sediment](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/sediment.test.mjs) |
| Make a working port | [facilities](src/facilities.js) → [port](src/port.js) → [infrastructure-panel](app/infrastructure-panel.js) → [3D · port](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/port.js) | [port](tests/port.test.js) · [3D · port](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/port.test.mjs) |
| Connect a campus | [metro](src/metro.js) → [university](src/university.js) → [infrastructure-panel](app/infrastructure-panel.js) → [3D · university](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/university.js) | [university](tests/university.test.js) · [3D · university](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/university.test.mjs) |
| Impound a reservoir | [drainage](src/drainage.js) → [hydropower](src/hydropower.js) → [grade](src/grade.js) → [3D · hydropower](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/hydropower.js) | [hydropower](tests/hydropower.test.js) · [3D · hydropower](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/hydropower.test.mjs) |
| Drain a polder and board W1 | [sediment](src/sediment.js) → [lowlands](src/lowlands.js) → [canals](src/canals.js) → [3D · lowlands](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/lowlands.js) → [3D · waterbus](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/waterbus.js) | [lowlands](tests/lowlands.test.js) · [3D · lowlands](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/lowlands.test.mjs) |
| Climb to a monastery | [karst](src/karst.js) → [heritage](src/heritage.js) → [abbey](src/abbey.js) → [heritage-panel](app/heritage-panel.js) → [3D · abbey](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/abbey.js) | [abbey](tests/abbey.test.js) · [3D · abbey](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/abbey.test.mjs) |
| Explore an abandoned settlement | [material](src/material.js) → [heritage](src/heritage.js) → [ghost](src/ghost.js) → [heritage-panel](app/heritage-panel.js) → [3D · ghost](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/ghost.js) | [ghost](tests/ghost.test.js) · [3D · ghost](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/ghost.test.mjs) |
| Trace a controlled boarding route | [terminal](src/aviation.js) → [bridge and apron clearance](src/boarding.js) → [export nodes](src/export.js) → [3D · boarding](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/airfield.js) | [boarding](tests/boarding.test.js) · [aviation audit](tools/aviation-audit.mjs) |
| Place a runway | [aviation](src/aviation.js) → [airstrips](src/airstrips.js) → [commercial](src/commercial.js) → [facilities](src/facilities.js) → [3D · airfield](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/airfield.js) | [aviation](tests/aviation.test.js) · [3D · airfields](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/airfields.test.mjs) |
| Project a district to OSM | [world](src/world.js) → [topology](src/topology.js) → [export](src/export.js) → [export](tools/export.mjs) | [exports](tests/exports.test.js) |
| Restore a saved seed | [world files](app/world-files.js) → [view links](app/view-link.js) → [identity](tools/identity.mjs) → [revision](src/revision.js) → [saves](src/saves.js) → [3D · saves](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/saves.js) | [view links](tests/view-link.test.js) · [saves](tests/saves.test.js) · [3D · world](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/world.test.mjs) |
| Ship the pair | [build](tools/build.mjs) → [pair](tools/pair.mjs) → [publish-pair](tools/publish-pair.mjs) → [3D · pin](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tools/pin.mjs) → [3D · build](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tools/build.mjs) | [checks](tests/check.test.js) · [pair](tests/pair.test.js) · [codemap](tests/codemap.test.js) · [3D · codemap](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tests/codemap.test.mjs) |

## Paired release

CI partitions the complete Node discovery set across four shards. Each produces its own JUnit results and standalone distribution evidence. Local `--focus` selection uses direct file references and the routes above.

Use the two existing independent checkouts. Configure their association with `node tools/pair.mjs <game-path> --link` once. The [standing instructions](AGENTS.md) describe how to protect other edits.

1. Update both code maps alongside any new, renamed or removed file. Stage the intended paths, run `node tools/codemap.mjs`, run focused tests with explicit files through `node tools/check.cjs`, and build with `node tools/build.mjs` for generator changes. Keep the previous HTML for saves if the generator changes. Commit the updated [identity](src/revision.js) with the source.
2. Run `node tools/pair.mjs --stage`. In the game, adapt the consumer code, run focused tests and update `pnpm codemap`. Run `pnpm batch:check` on the frozen game release and require full CI on both PRs. Commit the reviewed changes together with the `Elsewhere` gitlink. Run `pnpm atlas:check`.
3. In the source checkout, run `node tools/pair.mjs` and `node tools/publish-pair.mjs`. The second command rehearses both pushes. When authorised, `node tools/publish-pair.mjs --push` publishes the source first. Verify with `node tools/pair.mjs --remote`. The two remotes cannot change atomically.

For a topic release, check out the same branch name in both repositories. Add `--topic` to the rehearsal, publish and remote verification commands. Publication in this mode refuses either default branch.

The interactive map is built in the game checkout by [the paired indexer](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tools/codemap.mjs). Open `dist/Code map.html` offline. It searches both repositories, including test names, scripts, documentation, assets and review evidence. GitHub links require a connection.

## File guide

Each file has one home below. A link to a folder includes its supporting files. Open the offline code map to search individual paths, definitions and test names.























### Tidal river mouths

Resolve the depth across a river polygon's closing edge from the connected reach. The 3D shore survey consumes the same metre cells as the landing checks.

- **Source** [inlet soundings](src/world-depth/coast/inlet.js)
- **Tests** [river and estuary joins](tests/world-depth-coast-inlet.test.js)

### World depth A-COAST.K02

Check the exact draft limit at a generated gate, close one sounding and read the preserved shore route after a reload.

- **Source** [two gate examples](src/world-depth/coast/examples.json)
- **Tests** [landing limits, reserve selection and recovery](tests/world-depth-coast-contract.test.js)

### World depth A-COAST.K01

Inspect a loaded craft's route through a surveyed channel to a public shore path. Test both stages, check the full swept width and find another eligible berth without committing a change.

- **Source** [landing classification](src/world-depth/coast/contract.js)

### Reopen a regional survey

Rebuild permitted addresses against a live world and release shared record copies after the last reader closes.

- **Source** [versioned requests](src/world-depth/reg/owner/resume.js) · [reader lifetimes](src/world-depth/reg/owner/allocation.js)
- **Tests** [reversed tile visits, lost replies and reader cleanup](tests/world-depth-reg-resume.test.js)

### World depth A-REG.A08

Game rules and checks for A-REG.A08.

- **Source** [limits](src/world-depth/reg/owner/limits.js)

### World depth A-REG.A07

Resolve equal-priority district requests by stable ID before checking placement and obstructions.

- **Source** [order](src/world-depth/reg/owner/order.js)

### World depth A-REG.A06

Game rules and checks for A-REG.A06.

- **Source** [commit](src/world-depth/reg/owner/commit.js)

### World depth A-REG.A04

Game rules and checks for A-REG.A04.

- **Source** [evaluate](src/world-depth/reg/owner/evaluate.js)

### World depth A-REG.A05

Game rules and checks for A-REG.A05.

- **Source** [refuse](src/world-depth/reg/owner/refuse.js)
### World depth A-REG.A03

Game rules and checks for A-REG.A03.

- **Source** [eligible](src/world-depth/reg/owner/eligible.js)
### World depth A-REG.A02

Game rules and checks for A-REG.A02.

- **Source** [read](src/world-depth/reg/owner/read.js)
### World depth check regional walking access and lift landings after a queue diversion

Game rules and checks for check regional walking access and lift landings after a queue diversion.

- **Tests** [world depth fit landings.test](tests/world-depth-fit-landings.test.js)
- **Tests** [world depth reg schema.test](tests/world-depth-reg-schema.test.js)

### Street, crossing and waterway access

Inspect an accepted directional survey and its legal turns. Keep heights, service access and the approach to each platform separate. The exchange examples exercise the contract in isolation.

- **Source** [route access](src/world-depth/link/contract.js) · [saved examples](src/world-depth/link/examples.json)
- **Tests** [directed paths, clearances and closures](tests/world-depth-link-contract.test.js)

### World depth A-FIT.K02

Game rules and checks for A-FIT.K02.

- **Source** [examples](src/world-depth/fit/examples.json)
- **Tests** [world depth fit contract.test](tests/world-depth-fit-contract.test.js)
### World depth A-FIT.K01

Game rules and checks for A-FIT.K01.

- **Source** [contract](src/world-depth/fit/contract.js)
### World depth A-REG.A01

Game rules and checks for A-REG.A01.

- **Source** [schema](src/world-depth/reg/owner/schema.js)
### World depth historical endpoint records

Game rules and checks for historical endpoint records.

- **Tests** [observations](tests/role-identity/observations.json)
### World depth Public role lookups and historical examples

Game rules and checks for Public role lookups and historical examples.

- **Source** [index](src/world-depth/id/owner/index.js)
- **Source** [public](src/world-depth/id/owner/public.js)
- **Tests** [A01](tests/role-identity/A01.json)
- **Tests** [A02](tests/role-identity/A02.json)
- **Tests** [A03](tests/role-identity/A03.json)
- **Tests** [A04](tests/role-identity/A04.json)
- **Tests** [A05](tests/role-identity/A05.json)
- **Tests** [A06](tests/role-identity/A06.json)
- **Tests** [A07](tests/role-identity/A07.json)
- **Tests** [A08](tests/role-identity/A08.json)
- **Tests** [A09](tests/role-identity/A09.json)
- **Tests** [manifest](tests/role-identity/manifest.json)
- **Tests** [role public history.test](tests/role-public-history.test.js)
- **Tests** [world depth id owner.test](tests/world-depth-id-owner.test.js)
### World depth World catalogue and return trips

Game rules and checks for World catalogue and return trips.

- **Tests** [world depth plan.test](tests/world-depth-plan.test.js)
### World depth A-SEED.05

Game rules and checks for A-SEED.05.

- **Source** [index](src/world-depth/index.js)
### World depth A-REG.K02

Game rules and checks for A-REG.K02.

- **Source** [examples](src/world-depth/reg/examples.json)
- **Tests** [Replay historical world keys on the active generator](tests/current-world.js)
- **Tests** [world depth reg contract.test](tests/world-depth-reg-contract.test.js)
### World depth A-REG.K01.integrated

Game rules and checks for A-REG.K01.integrated.

- **Tests** [world depth regions.test](tests/world-depth-regions.test.js)
- **Tests** [Generated settlements and county boundaries](tests/world-depth-reg-settlements.test.js)
### World depth A-REG.K01

Reserve county services from public approaches. A loaded ground survey may reject a route. An atlas-only reservation gives no permission to travel or build. See the [county and access checks](tests/world-depth-reg-settlements.test.js).

- **Source** [contract](src/world-depth/reg/contract.js)
### World depth A-SEED.04

Game rules and checks for A-SEED.04.

- **Source** [resolve](src/world-depth/resolve.js)
### World depth A-ID.A09

Game rules and checks for A-ID.A09.

- **Source** [resume](src/world-depth/id/owner/resume.js)
### World depth A-ID.A08

Game rules and checks for A-ID.A08.

- **Source** [limits](src/world-depth/id/owner/limits.js)
### World depth A-ID.A07

Game rules and checks for A-ID.A07.

- **Source** [order](src/world-depth/id/owner/order.js)
### World depth A-ID.A04

Game rules and checks for A-ID.A04.

- **Source** [evaluate](src/world-depth/id/owner/evaluate.js)
### World depth A-ID.A06

Game rules and checks for A-ID.A06.

- **Source** [commit](src/world-depth/id/owner/commit.js)
### World depth A-ID.A05

Game rules and checks for A-ID.A05.

- **Source** [refuse](src/world-depth/id/owner/refuse.js)
### World depth A-ID.A03

Game rules and checks for A-ID.A03.

- **Source** [eligible](src/world-depth/id/owner/eligible.js)
### Terra Omnia

Follow the lithosphere through the local terrain, view the surveyed sections and verify evidence for a source term.

- **Source** [plate motion](src/tectonics.js) · [ocean floor](src/bathymetry.js) · [depth profiles](app/soundings.js) · [sampling](src/landforms.js) · [site frames](src/landform-math.js) · [wind](src/aeolian.js) · [cave settings](src/cavities.js) · [rock volumes](src/rock-volume.js) · [weathered surroundings](src/outcrops.js) · [folds and faults](src/structures.js) · [source and runout](src/mass-movement.js) · [loose sediment](src/runout.js) · [closed lakes and dry pans](src/closed-water.js) · [vector survey](src/form-survey.js) · [Places explorer](app/geomorphology.js)
- **Tests** [plate and ocean observations](tests/plates.test.js) · [assemblages](tests/assemblages.test.js) · [passages](tests/vaults.test.js) · [folds and faulting](tests/structures.test.js) · [mass balance](tests/mass-movement.test.js) · [lake stages](tests/closed-water.test.js) · [seabed and vents](tests/bathymetry.test.js) · [registry integrity](tests/geomorphology.test.js)
- **Tools** [GDS importer](tools/import-gds.py) · [evidence compiler](tools/geomorphology.mjs)
- **Docs** [field guide](docs/Geography.md) · [registry and dashboard](docs/geomorphology/)

### Outer Isles

Survey a seeded chain of eight islands, sample a cut or a fill, and compare route levels across a tunnel, a rail platform or a working harbour. Select an island stop to see its cross-section. Follow the signed distances on S1 from the west tunnel portal through both coastal bends.

- **Source** [chain](src/isles.js) · [survey](src/isle-survey.js) · [rail](src/isle-rail.js) · [section](app/isle-panel.js)
- **Source** [Windward](src/windward.js) · [Cinder and Rime](src/fire-and-ice.js) · [Ochre and Reed](src/catchments.js) · [High Vine](src/vine.js) · [Meridian](src/meridian.js) · [Foundry Reach](src/foundry.js)
- **Tests** [isles](tests/isles.test.js)

### Floodplains and tidal surveys

Follow a branch back to the river, sample a flood band, or compare a fjord sounding with the relief and the playable surface.

- **Source** [waterscapes](src/waterscapes.js) · [floodplain](src/floodplain.js) · [tidelands](src/tidelands.js) · [fjord](src/fjord.js) · [interactive survey](app/waterscape-panel.js)
- **Tests** [waterscapes](tests/waterscapes.test.js) · [floodplain](tests/floodplain.test.js) · [tidelands](tests/tidelands.test.js) · [fjord](tests/fjord.test.js)

### World and geometry

Start with the public exports and World. Query features in east and south metres, intersect rings and bounds, and compare results across scales.

- **Source** [index](src/index.js) · [world](src/world.js) · [math](src/math.js) · [exact UTF-16 seed token](src/world-depth/seed.js) · [geometry](src/geometry.js) · [named decisions and stable ranking](src/world-depth/random.js) · [stable art slots](src/world-depth/direction/pick.js)
- **Tests** [world](tests/world.test.js) · [geometry.py](tests/geometry.py) · [atlas-cache](tests/atlas-cache.test.js) · [block access across crops](tests/access-cache.test.js) · [art slots and restored deck order](tests/world-depth-direction.test.js)
- **Docs** [Geography feature map](docs/Feature-map.md)

### Terrain and climate

Place continents and coastlines, compute relief and climate, select soils and habitats, then draw terrain and protected areas.

- **Source** [wind and erosion fields](src/weathering.js)
- **Tests** [walking-scale desert relief and protected grades](tests/weathering.test.js)

- **Source** [geography](src/geography.js) · [relief](src/relief.js) · [foothills](src/foothills.js) · [terrain](src/terrain.js) · [material](src/material.js) · [habitat](src/habitat.js) · [landscape](src/landscape.js) · [wilderness](src/wilderness.js)
- **Tests** [geography](tests/geography.test.js) · [landscape](tests/landscape.test.js) · [protected-areas](tests/protected-areas.test.js) · [regional-seas](tests/regional-seas.test.js) · [regional-peaks](tests/regional-peaks.test.js) · [scalar-fields](tests/scalar-fields.test.js) · [wilderness](tests/wilderness.test.js) · [dry-meadows](tests/dry-meadows.test.js)
- **Tests** [treeline](tests/treeline.test.js) · [field-access](tests/field-access.test.js) · [sea-transects](tests/sea-transects.test.js) · [overview-parks](tests/overview-parks.test.js) · [park-clearance](tests/park-clearance.test.js)
- **Tools** [basin-audit](tools/basin-audit.mjs) · [wilderness-audit](tools/wilderness-audit.mjs)
- **Docs** [Wilderness.md](docs/Wilderness.md) · [Realism.md](docs/Realism.md)

### Rivers and coasts

- **Source** [charted water](src/boat-water.js) · [berth stations and rarity](src/boat-sites.js) · [water currents](src/water-current.js)
- **Tests** [depth profiles](tests/boat-water.test.js) · [crop stability, ferry lanes and boat rarity](tests/boat-sites.test.js) · [tidal exchange and downstream flow](tests/water-current.test.js)

Read a cross-section through a slot canyon or river gorge. Compare six waterfall profiles and their plunge pools. Trace headwaters through lake and river basins to the sea. Deposit deltas, marshes and barrier islands, then trim streets to the shore.

- **Source** [canyons](src/canyons.js) · [app/canyon-panel.js](app/canyon-panel.js) · [falls](src/falls.js) · [app/waterfall-panel.js](app/waterfall-panel.js) · [headwaters](src/headwaters.js) · [drainage](src/drainage.js) · [sediment](src/sediment.js) · [coast](src/coast.js) · [app/river.js](app/river.js) · [app/delta-panel.js](app/delta-panel.js)
- **Tests** [atlas-islands](tests/atlas-islands.test.js) · [atlas-rivers](tests/atlas-rivers.test.js) · [coastal-avenues](tests/coastal-avenues.test.js) · [coastal-grade](tests/coastal-grade.test.js) · [coastal-height](tests/coastal-height.test.js) · [coastal-lakes](tests/coastal-lakes.test.js) · [coastal-lots](tests/coastal-lots.test.js) · [coastal-pools](tests/coastal-pools.test.js)
- **Tests** [drainage](tests/drainage.test.js) · [headwaters](tests/headwaters.test.js) · [upland lake outlets](tests/overflow.test.js) · [falls](tests/falls.test.js) · [canyons](tests/canyons.test.js) · [canyon-panel](tests/canyon-panel.test.js) · [waterfall-panel](tests/waterfall-panel.test.js) · [island-limits](tests/island-limits.test.js) · [island-roads](tests/island-roads.test.js) · [lake-scales](tests/lake-scales.test.js) · [river-junctions](tests/river-junctions.test.js) · [river-levels](tests/river-levels.test.js) · [riverside-walks](tests/riverside-walks.test.js)
- **Tests** [sediment](tests/sediment.test.js) · [shore-walks](tests/shore-walks.test.js) · [tidal-ground](tests/tidal-ground.test.js) · [visible-coast](tests/visible-coast.test.js) · [water-names](tests/water-names.test.js) · [beach-ribbons](tests/beach-ribbons.test.js) · [marina-shore](tests/marina-shore.test.js) · [cove-zoning](tests/cove-zoning.test.js)
- **Tools** [drainage-audit](tools/drainage-audit.mjs) · [headwater-audit](tools/headwater-audit.mjs)
- **Docs** [Headwaters.md](docs/Headwaters.md) · [reference frames](docs/headwater-controls.json) · [Landforms.md](docs/Landforms.md)

### Karst and heritage

Carve limestone valleys and underground streams. Survey buildable ledges, monastery stairs, former towns, industrial ruins and quarry access.

- **Source** [karst](src/karst.js) · [heritage](src/heritage.js) · [abbey](src/abbey.js) · [ghost](src/ghost.js) · [app/karst-panel.js](app/karst-panel.js) · [app/heritage-panel.js](app/heritage-panel.js)
- **Tests** [karst](tests/karst.test.js) · [abbey](tests/abbey.test.js) · [ghost](tests/ghost.test.js)
- **Docs** [Heritage.md](docs/Heritage.md)

### Water engineering

Place river impoundments, intake walks, turbine halls, pumps and raised dykes. Build a canal quarter and W1 landing chain at the same water levels.

- **Source** [hydropower](src/hydropower.js) · [lowlands](src/lowlands.js) · [canals](src/canals.js)
- **Tests** [hydropower](tests/hydropower.test.js) · [lowlands](tests/lowlands.test.js)

### Settlement growth

Turn viable sites into roads, districts, small settlements, farms and tracks. Lay out the large city plan and trim streets beyond demand.

- **Source** [roadside frontages and isolated holdings](src/outskirts.js) · [tracks and walking links](src/holding-trails.js)
- **Tests** [site density, clearances, public access and crops](tests/outskirts.test.js)

- **Source** [growth](src/growth.js) · [network](src/network.js) · [metro](src/metro.js) · [city](src/city.js) · [fringe](src/fringe.js) · [country](src/country.js)
- **Source** [dry harbour blocks](src/harbour-blocks.js) · [coastal service access](src/harbour-access.js)
- **Tests** [harbour streets and frontages](tests/harbour-blocks.test.js) · [driveways and quays](tests/harbour-lanes.test.js)
- **Source** [roundabout selection](src/town-circles.js) · [layout](src/circle-layout.js) · [road and foot connections](src/circle-streets.js)
- **Tests** [town roundabouts](tests/town-circles.test.js)
- **Tests** [density.py](tests/density.py) · [district-parks](tests/district-parks.test.js) · [downtown-spacing](tests/downtown-spacing.test.js) · [enclaves](tests/enclaves.test.js) · [estate-gate](tests/estate-gate.test.js) · [farm-cover](tests/farm-cover.test.js) · [farm-frontage](tests/farm-frontage.test.js) · [farm-routing](tests/farm-routing.test.js)
- **Tests** [farm-tracks](tests/farm-tracks.test.js) · [farmyards](tests/farmyards.test.js) · [fringe-access](tests/fringe-access.test.js) · [oversized-wards](tests/oversized-wards.test.js) · [shared-farm-access](tests/shared-farm-access.test.js) · [spines](tests/spines.test.js) · [town-edges](tests/town-edges.test.js) · [town-fringe](tests/town-fringe.test.js)
- **Tests** [town-speeds](tests/town-speeds.test.js) · [vacant-streets](tests/vacant-streets.test.js) · [village-forks](tests/village-forks.test.js) · [village-frontage](tests/village-frontage.test.js) · [village-housing](tests/village-housing.test.js) · [village-industry](tests/village-industry.test.js) · [neighbourhoods](tests/neighbourhoods.test.js) · [infields](tests/infields.test.js)
- **Tests** [recreation](tests/recreation.test.js) · [park](tests/park.test.js) · [public-park-routes](tests/public-park-routes.test.js) · [concave park entrances and search pins](tests/concave-parks.test.js)
- **Tools** [arrival-audit](tools/arrival-audit.mjs) · [density-audit.py](tools/density-audit.py) · [settlement-audit](tools/settlement-audit.mjs) · [town-audit](tools/town-audit.mjs)
- **Tools** [twelve-centre street replay](tools/street-continuity.py) · [destinations and growth](tools/neighbourhood-review.mjs)
- **Docs** [Neighbourhoods.md](docs/Neighbourhoods.md) · [V2-design.md](docs/V2-design.md) · [V2-assessment.md](docs/V2-assessment.md)

### English villages

The founding site owns the village identity. The shared plan supplies street widths, terraced plots, roof materials, village trades, the parish close and the surrounding hedged fields. See English countryside in the geography index.

- **Source** [village survey and architecture](src/shires.js) · [river forks](src/shire-approaches.js) · [shared crossings](src/shire-junctions.js) · [public passages](src/shire-paths.js) · [parish grounds](src/shire-church.js) · [gardens and fields](src/shire-gardens.js)
- **Source** [nearby places and walks](src/shire-survey.js) · [illustrated building guide](app/shire-panel.js)
- **Tests** [villages](tests/shires.test.js) · [parish sites](tests/shire-church.test.js)
- **Tests** [approach angles](tests/shire-angles.test.js) · [junctions](tests/shire-junctions.test.js) · [bank access](tests/shire-river-paths.test.js)

### Names and local life

Select language, place and street names, boundaries and labels. Resolve addresses and tenants, shop names and trading hours.

- **Source** [languages](src/languages.js) · [names](src/names.js) · [country-names](src/country-names.js) · [politics](src/politics.js) · [addresses](src/addresses.js) · [commerce](src/commerce.js) · [search](src/search.js)
- **Tests** [addresses](tests/addresses.test.js) · [bank-addresses](tests/bank-addresses.test.js) · [business-names](tests/business-names.test.js) · [chinese-shops](tests/chinese-shops.test.js) · [commerce](tests/commerce.test.js) · [country-labels](tests/country-labels.test.js) · [courtyard-addresses](tests/courtyard-addresses.test.js) · [french-names](tests/french-names.test.js)
- **Tests** [names](tests/names.test.js) · [neighbourhood-names](tests/neighbourhood-names.test.js) · [opening-hours](tests/opening-hours.test.js) · [politics](tests/politics.test.js) · [street-names](tests/street-names.test.js) · [storefronts](tests/storefronts.test.js) · [countries.cjs](tests/countries.cjs)
- **Tools** [address-audit](tools/address-audit.mjs)

### Blocks and buildings

Reserve corridors and sites. Fit parcels, homes, courtyard gardens and landmarks, then choose a regional architecture.

For the [tower plaza and public lift](src/landmarks.js), check [arrival, levels and support clearances](tests/tower-supports.test.js) against the [3D platform](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/src/observation-deck.js).

- **Source** [fabric](src/fabric.js) · [roof details](src/roof-details.js) · [roof terraces](src/roof-life.js) · [masonry](src/masonry.js) · [stair concepts](src/stair-concepts.js)
- **Source** [enclosed courts](src/courts.js) · [weather drainage](src/rain.js) · [entrance joinery](src/entrance.js)
- **Source** [household and material requirements](src/dwellings.js) · [fitted geometry, office equipment, apartment stacks, household fit-outs, pocket doors and galleries](src/installation.js)
- **Tests** [household transport](tests/dwellings.test.js) · [stair construction and fit](tests/stair-construction.test.js)
- **Tools** [study parcels](tools/fabric-lab.mjs) · [coverage builder](tools/fabric-coverage.mjs) · [diversity](tools/fabric-diversity.mjs) · [Getty importer](architecture/import_aat.py) · [evidence importer](architecture/import_evidence.py)
- **Tests** [fabric](tests/fabric.test.js) · [ontology](architecture/test_aat.py)
- **Assets** [Getty graph](architecture/ontology.json.gz) · [evidence](architecture/evidence.json.gz) · [coverage](architecture/coverage.json.gz)
- **Docs** [Architecture](architecture/Architecture.md) · [Ontology](architecture/ONTOLOGY.md) · [installed interiors](architecture/Installed-interiors.md) · [stair geometry](architecture/Stairs.md)
- **Source** [blocks](src/blocks.js) · [district construction](src/districts.js) · [parcels](src/parcels.js) · [architecture](src/architecture.js) · [landmarks](src/landmarks.js) · [app/architecture.js](app/architecture.js)
- **Tests** [architecture](tests/architecture.test.js) · [districts](tests/districts.test.js) · [courtyards](tests/courtyards.test.js) · [frontage-depth](tests/frontage-depth.test.js) · [garden-approach](tests/garden-approach.test.js) · [historic-junctions](tests/historic-junctions.test.js) · [housing-audit](tests/housing-audit.test.js) · [landmarks](tests/landmarks.test.js) · [museum-walks](tests/museum-walks.test.js)
- **Tests** [parking](tests/parking.test.js) · [plots](tests/plots.test.js) · [private-gardens](tests/private-gardens.test.js) · [residence-doors](tests/residence-doors.test.js) · [residence-garden](tests/residence-garden.test.js) · [residential-access](tests/residential-access.test.js) · [school-entrances](tests/school-entrances.test.js) · [school-frontages](tests/school-frontages.test.js) · [school-grounds](tests/school-grounds.test.js)
- **Tests** [terminal-lots](tests/terminal-lots.test.js) · [worship-entrances](tests/worship-entrances.test.js)
- **Tools** [block-benchmark](tools/block-benchmark.mjs) · [frontage-audit](tools/frontage-audit.mjs) · [frontage-sites.json](tools/frontage-sites.json) · [housing-audit](tools/housing-audit.mjs) · [landmark-audit](tools/landmark-audit.mjs) · [parcel-audit](tools/parcel-audit.mjs) · [parcel-contact](tools/parcel-contact.mjs)
- **Docs** [Frontage.md](docs/Frontage.md) · [Landmarks.md](docs/Landmarks.md) · [V2-parcels.md](docs/V2-parcels.md)

### Street levels

Use BuiltGround for surveyed decks, thresholds and level changes. Follow split homes, elevated streets, underground arcades, lifts and S1 platforms.

- **Source** [countryside](src/countryside.js) · [grade](src/grade.js) · [hillside-home](src/hillside-home.js) · [interchange](src/interchange.js) · [app/section.js](app/section.js) · [app/interchange-panel.js](app/interchange-panel.js)
- **Tests** [countryside](tests/countryside.test.js) · [elevation](tests/elevation.test.js) · [hillside-roads](tests/hillside-roads.test.js) · [interchange](tests/interchange.test.js) · [interchanges](tests/interchanges.test.js) · [deck-pavements](tests/deck-pavements.test.js)
- **Tools** [hillside-audit](tools/hillside-audit.mjs) · [interchange-audit](tools/interchange-audit.mjs) · [structure-audit](tools/structure-audit.mjs)
- **Docs** [Elevations.md](docs/Elevations.md)

### Roads and rail

Align roads and railway lines through hills, bays, bends and motorway interchanges. Resolve shared alignments, crossings, platforms and the graph for routing.

- **Source** [railway network](src/underworld.js) · [bore profiles and clearance](src/railway-survey.js)
- **Tools** [underground validation](tools/underworld.mjs) · [bore and structure checks](tools/railway-clearance.mjs)
- **Tests** [underground geography](tests/underworld.test.js) · [railway clearances](tests/railway-clearance.test.js)
- **Docs** [railway contract](docs/Underworld.md) · [station research](docs/underworld-references.md)
- **Source** [surface platforms](src/rail-platforms.js)
- **Tests** [rail platforms](tests/rail-platforms.test.js)
- **Tools** [passenger boarding](tools/railway-boarding.mjs)
- **Docs** [surface railway survey](docs/Railways.md)
- **Source** [alignment](src/alignment.js) · [climbs](src/climbs.js) · [pass grades](src/pass-grade.js) · [verge](src/road-verge.js) · [express](src/express.js) · [topology](src/topology.js) · [detail](src/detail.js) · [traffic rules](src/traffic-rules.js) · [path](src/path.js)
- **Source** [travel modes](src/travel-modes.js) · [continuous streets](src/active-streets.js) · [road guide](src/roadbook.js)
- **Tests** [road signs, passes and speed changes](tests/roadbook.test.js)
- **Source** [passenger journeys](src/journey.js) · [trains and ferries](src/passenger-services.js)
- **Source** [public bicycle parking](src/cycle-parking.js)
- **Source** [selected floors, indoor routes and public landings](src/indoor.js)
- **Tests** [rooms and floor changes](tests/indoor.test.js) · [S1 and tower surveys](tests/public-floors.test.js)
- **Tests** [park stands](tests/park-stands.test.js) · [riding and walking](tests/cycle-parking.test.js) · [ride to work](tests/cycle-commute.test.js) · [ride to a ferry or train](tests/cycle-transit.test.js)
- **Tests** [service changes](tests/journey.test.js) · [passenger enquiries](tests/passenger-services.test.js)
- **Tests** [directional speeds, access, lanes and tolls](tests/drive-rules.test.js) · [cycle and step-free routes](tests/travel-modes.test.js) · [pavement connections](tests/active-streets.test.js)
- **Docs** [journey planning](docs/Journeys.md)
- **Source** [street network](src/traffic-network.js) · [street life](src/street-life.js) · [clearance](src/street-clearance.js) · [demand](src/street-demand.js) · [parking](src/street-parking.js) · [street archive](src/street-archive.js)
- **Tests** [traffic network](tests/traffic-network.test.js) · [street life](tests/street-life.test.js) · [traffic](tests/traffic.test.js) · [road repairs](tests/road-repairs.test.js)
- **Tests** [atlas-corridors](tests/atlas-corridors.test.js) · [bay-arteries](tests/bay-arteries.test.js) · [bay-junctions](tests/bay-junctions.test.js) · [boarding-links](tests/boarding-links.test.js) · [branch-platform](tests/branch-platform.test.js) · [bus-platforms](tests/bus-platforms.test.js) · [central-avenues](tests/central-avenues.test.js) · [mainline-platforms](tests/mainline-platforms.test.js)
- **Tests** [metro-labels](tests/metro-labels.test.js) · [metro-meanders](tests/metro-meanders.test.js) · [metro-routes](tests/metro-routes.test.js) · [motorway-forks](tests/motorway-forks.test.js) · [mountain-districts](tests/mountain-districts.test.js) · [mountain-roads](tests/mountain-roads.test.js) · [oneway-exits](tests/oneway-exits.test.js) · [park-bridges](tests/park-bridges.test.js)
- **Tests** [pavement-corners](tests/pavement-corners.test.js) · [pier-shore](tests/pier-shore.test.js) · [promenades](tests/promenades.test.js) · [rail-bends](tests/rail-bends.test.js) · [rail-crossings](tests/rail-crossings.test.js) · [rail-frontage](tests/rail-frontage.test.js) · [rail-passes](tests/rail-passes.test.js) · [rail-pavements](tests/rail-pavements.test.js)
- **Tests** [rail-termini](tests/rail-termini.test.js) · [regional-passes](tests/regional-passes.test.js) · [pass grades](tests/pass-grade.test.js) · [verge](tests/road-verge.test.js) · [school-crossings](tests/school-crossings.test.js) · [shared-mainlines](tests/shared-mainlines.test.js) · [slip-turns](tests/slip-turns.test.js) · [station-identity](tests/station-identity.test.js) · [station-underpasses](tests/station-underpasses.test.js) · [street-furniture](tests/street-furniture.test.js)
- **Tests** [subway-entrances](tests/subway-entrances.test.js) · [subway-terminals](tests/subway-terminals.test.js) · [subway-topology](tests/subway-topology.test.js) · [terminal-bends](tests/terminal-bends.test.js) · [terminal-islands](tests/terminal-islands.test.js) · [terminal-walk](tests/terminal-walk.test.js) · [terrace-walls](tests/terrace-walls.test.js) · [tower-supports](tests/tower-supports.test.js)
- **Tests** [transport](tests/transport.test.js) · [tree-clearance](tests/tree-clearance.test.js) · [zebra-crossings](tests/zebra-crossings.test.js) · [zebra-links](tests/zebra-links.test.js) · [zebra-paint](tests/zebra-paint.test.js) · [approach-survey](tests/approach-survey.js) · [road-profiles.cjs](tests/road-profiles.cjs) · [routes.cjs](tests/routes.cjs)
- **Tools** [continuity-audit](tools/continuity-audit.mjs) · [river crossings](tools/crossing-review.mjs) · [metro-audit](tools/metro-audit.mjs) · [mountain-audit](tools/mountain-audit.mjs) · [network-audit](tools/network-audit.mjs) · [pedestrian-audit](tools/pedestrian-audit.mjs) · [street-edge-audit](tools/street-edge-audit.mjs)
- **Docs** [Mountain-roads.md](docs/Mountain-roads.md) · [Bridge-approaches.md](docs/Bridge-approaches.md)

### Utilities Way

Follow the shared survey from the road junction to the ten facilities. Check the service lanes in both travel modes and the location of equipment inside each plot.

- **Source** [utilities](src/utilities.js) · [power-yard](src/power-yard.js) · [water-yard](src/water-yard.js) · [service-yard](src/service-yard.js) · [utility-panel](app/utility-panel.js)
- **Tests** [utilities](tests/utilities.test.js) · [power-yard](tests/power-yard.test.js) · [water-yard](tests/water-yard.test.js) · [service-yard](tests/service-yard.test.js)

### Ports and campuses

Fit working quays, cranes and freight spurs. Reserve a campus and calculate walks between its gates and buildings. Draw plans for the facilities and waterworks.

- **Source** [port](src/port.js) · [university](src/university.js) · [app/infrastructure-panel.js](app/infrastructure-panel.js)
- **Tests** [port](tests/port.test.js) · [university](tests/university.test.js) · [freight-equipment](tests/freight-equipment.test.js) · [freight-quays](tests/freight-quays.test.js) · [harbour](tests/harbour.test.js) · [harbour-access](tests/harbour-access.test.js) · [harbour-approach](tests/harbour-approach.test.js) · [harbour-audit](tests/harbour-audit.test.js)
- **Tests** [loading-access](tests/loading-access.test.js) · [maritime](tests/maritime.test.js) · [passenger-ferries](tests/passenger-ferries.test.js)
- **Tools** [harbour-audit](tools/harbour-audit.mjs)
- **Docs** [Infrastructure.md](docs/Infrastructure.md)

### Airfields

Choose catchments and runway sites, protect approaches and construct airstrips, terminal campuses, hangars and taxiways.

- **Source** [aviation](src/aviation.js) · [airstrips](src/airstrips.js) · [facilities](src/facilities.js) · [commercial](src/commercial.js) · [app/aviation-panel.js](app/aviation-panel.js) · [boarding](src/boarding.js)
- **Source** [terminal roundabouts](src/terminal-roundabout.js)
- **Tests** [airport-taxiways](tests/airport-taxiways.test.js) · [aviation](tests/aviation.test.js) · [aviation.cjs](tests/aviation.cjs) · [facility-neighbours](tests/facility-neighbours.test.js) · [hangar-access](tests/hangar-access.test.js) · [passenger-airports](tests/passenger-airports.test.js) · [boarding](tests/boarding.test.js)
- **Tests** [terminal roundabouts](tests/terminal-roundabout.test.js)
- **Tools** [aviation-audit](tools/aviation-audit.mjs) · [facility-benchmark](tools/facility-benchmark.mjs)
- **Docs** [Aviation.md](docs/Aviation.md) · [Fairport.md](docs/Fairport.md)

### Interactive atlas

Start the viewer, send work to its worker and reconstruct partial frames. Render features, labels and symbols. Survey a selected feature and show a section.

- **Source** [embedded mode](app/embedded.js) · [world files](app/world-files.js) · [app/shell.html](app/shell.html) · [app/theme.css](app/theme.css) · [app/viewer.js](app/viewer.js) · [view links](app/view-link.js) · [app/street-panel.js](app/street-panel.js) · [app/worker.js](app/worker.js) · [recovery and cancellation](app/recovery.js) · [keyboard navigation](app/navigation.js) · [app/frame-data.js](app/frame-data.js) · [app/survey.js](app/survey.js) · [field survey](app/field-survey.js) · [display](src/display.js) · [render](src/render.js)
- **Source** [portable trail and recipe format](app/trail-pack.js)
- **Tests** [viewer controls](tests/viewer-controls.cjs) · [field survey](tests/field-survey.test.js) · [trail editor and validation](tests/trail-pack.test.js)
- **Source** [style](src/style.js)
- **Tests** [display](tests/display.test.js) · [display-relief](tests/display-relief.test.js) · [display-slots](tests/display-slots.test.js) · [frame-data](tests/frame-data.test.js) · [overview](tests/overview.test.js) · [overview-hamlet](tests/overview-hamlet.test.js) · [overview-industry](tests/overview-industry.test.js) · [regional-park-labels](tests/regional-park-labels.test.js)
- **Tests** [render-paths](tests/render-paths.test.js) · [rendering](tests/rendering.test.js) · [symbols](tests/symbols.test.js) · [browser.cjs](tests/browser.cjs) · [layers.cjs](tests/layers.cjs) · [map-text.cjs](tests/map-text.cjs) · [place-links.cjs](tests/place-links.cjs) · [surveys.cjs](tests/surveys.cjs)
- **Tests** [terrain-worker.cjs](tests/terrain-worker.cjs) · [tours.cjs](tests/tours.cjs) · [viewport.cjs](tests/viewport.cjs)
- **Tools** [extract-style.py](tools/extract-style.py) · [subset-fonts.py](tools/subset-fonts.py)
- **Docs** [Performance.md](docs/Performance.md)

### Human appearance

Generate an adult resident by seed, edit their features and reproduce the result on a client or server. Character recipes have a separate version from geography.

- **Source** [appearance codes](characters/appearance.js) · [channel definitions and validation](characters/channels.js) · [MPFB2 control table](characters/modifiers.js) · [population and family resemblance](characters/population.js)
- **Tests** [appearance codes, malformed input and resident generation](tests/appearance.test.js)
- **Docs** [appearance contract](docs/Appearance.md)

### Saves and exports

Check the identity of the generator before restoring a world. Clip a district, project to geographic coordinates and serialise features for map tools.

- **Source** [route profiles](src/routing.js) · [saves](src/saves.js) · [revision](src/revision.js) · [export](src/export.js) · [multiplayer identity and sectors](src/world-contract.js) · [world role contract](src/world-depth/id/contract.js) · [world role examples](src/world-depth/id/examples.json) · [world role schema](src/world-depth/id/owner/schema.js) · [exact seed admission](src/world-depth/admit.js) · [world role source](src/world-depth/id/owner/read.js)
- **Tests** [world role exchange](tests/world-depth-id-contract.test.js) · [world role eligibility, publication and recovery](tests/world-depth-role-policy.test.js)
- **Tests** [world contract](tests/world-contract.test.js) · [exact seed address regression](tests/world-depth-seed-token.test.js)
- **Tests** [exports](tests/exports.test.js) · [district turns](tests/district-streets.test.js) · [saves](tests/saves.test.js) · [view links](tests/view-link.test.js) · [world-files.cjs](tests/world-files.cjs)
- **Tools** [Acorn parser](tools/acorn.mjs) · [Acorn licence](tools/acorn.LICENSE) · [identity](tools/identity.mjs) · [artifact](tools/artifact.mjs) · [offline notices](tools/notices.mjs) · [export](tools/export.mjs) · [district survey](tools/district-survey.mjs) · [independent reader](tools/district-check.py) · [feature-inventory](tools/feature-inventory.mjs) · [turn-xml.py](tools/turn-xml.py) · [carto/Dockerfile](carto/Dockerfile) · [carto/draw.mjs](carto/draw.mjs) · [carto/mapnik_render.py](carto/mapnik_render.py) · [carto/render.sh](carto/render.sh)
- **Docs** [carto/README.md](carto/README.md) · [OSM-and-generation.md](docs/OSM-and-generation.md) · [feature-inventory.json](docs/feature-inventory.json) · [carto-layers.csv](docs/carto-layers.csv)

### Release and pairing

Build the offline app. Compare the source checkout with the 3D gitlink and submodule. Rehearse and verify both remote branches.

- **Tests** [checks](tests/check.test.js) · [pair](tests/pair.test.js) · [artifact](tests/artifact.test.js) · [codemap](tests/codemap.test.js)
- **Tools** [build](tools/build.mjs) · [pair](tools/pair.mjs) · [publish-pair](tools/publish-pair.mjs) · [codemap](tools/codemap.mjs) · [shared checks](tools/check.cjs)
- **Tools** [reservation queue](tools/check-share/pilot/claim.py)
- **Tools** [compare a focused request across isolated checkouts](tools/check-share/pilot/identity.py)
- **Tools** [one-computer pilot](tools/check-share/pilot/cli.py) · [native execution and write protection](tools/check-share/pilot/execute.py) · [local receipt](tools/check-share/pilot/receipt.py) · [decision reasons](tools/check-share/pilot/explain.py)
- **Tests** [subscribers, changed sources, interrupted owners and expiration](tests/check-share-pilot.test.js)
- **Tools** [reviewed test inputs](tools/check-share/pilot/closures.json)
- **Tools** [focused request schema](tools/check-share/protocol/request.schema.json)
- **Docs** [README.md](README.md) · [AGENTS.md](AGENTS.md) · [CODEMAP.md](CODEMAP.md)
- **Project** [.gitignore](.gitignore) · [.gitattributes](.gitattributes) · [.mailmap](.mailmap) · [.prettierignore](.prettierignore) · [.prettierrc.json](.prettierrc.json) · [package.json](package.json) · [Published pair](.github/workflows/paired.yml)

### Review and benchmarks

Measure generation and browser performance. Audit regression sites and inspect historical review sheets, classifications and change evidence.

- **Tests** [checks.cjs](tests/checks.cjs) · [compare-reviews](tests/compare-reviews.test.js) · [feature-inventory](tests/feature-inventory.test.js) · [quality-audits](tests/quality-audits.test.js) · [readiness](tests/readiness.test.js) · [reviews.cjs](tests/reviews.cjs) · [street_form.py](tests/street_form.py) · [test_street_form.py](tests/test_street_form.py)
- **Tests** [browser timing statistics](tests/browser-timing.test.js)
- **Tools** [browser metrics](tools/browser-timing.mjs) · [latency checks](tools/latency-review.mjs) · [phone preview](tools/phone-review.mjs) · [retained heaps and cache reuse](tools/memory-review.mjs)
- **Tools** [browser review](tools/browser-review.mjs) · [matched label views](tools/label-review.mjs) · [Firefox driver](tools/firefox-review.mjs) · [offline engine checks](tools/offline-engines.mjs) · [recovery checks](tools/recovery-review.mjs) · [mobile and keyboard checks](tools/mobile-review.mjs)
- **Tools** [benchmark](tools/benchmark.mjs) · [browser-benchmark.cjs](tools/browser-benchmark.cjs) · [build-reviews](tools/build-reviews.mjs) · [compare-reviews](tools/compare-reviews.mjs) · [control-sites.json](tools/control-sites.json) · [fetch-upstream](tools/fetch-upstream.mjs) · [readiness](tools/readiness.mjs) · [review](tools/review.mjs)
- **Tools** [review-checks](tools/review-checks.mjs) · [survey-locations](tools/survey-locations.mjs) · [catalog](docs/reviews/catalog.js) · [checks.css](docs/reviews/checks.css) · [checks.html](docs/reviews/checks.html) · [checks](docs/reviews/checks.js) · [index.html](docs/reviews/index.html) · [review.css](docs/reviews/review.css)
- **Tools** [review](docs/reviews/review.js)
- **Docs** [Browser review](docs/Browser-review.md) · [Readiness.md](docs/Readiness.md) · [Reviewing.md](docs/Reviewing.md) · [Validation.md](docs/Validation.md) · [Release-evidence.md](docs/Release-evidence.md) · [README.md](docs/reviews/README.md) · [README.md](docs/variety/README.md) · [street-form.csv](docs/street-form.csv) · [street-density.csv](docs/street-density.csv)
- **Assets** [docs/reviews/](docs/reviews/) · [docs/variety/](docs/variety/) · [docs/images/](docs/images/) · [bridge-detail.png](docs/bridge-detail.png) · [bridge-wide.png](docs/bridge-wide.png)

### Geometry libraries and fonts

Read the bundled polygon clipping and triangulation libraries, script fonts, attributions and licence files.

- **Vendor** [clipper](vendor/clipper.js) · [delaunator.min](vendor/delaunator.min.js) · [vendor/](vendor/)
