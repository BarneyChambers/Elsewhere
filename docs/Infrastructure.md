# Infrastructure

Open **Places → Explore → Infrastructure**. Select a place to open its plan. The link in the address bar remembers the seed, the camera and the selection. Choose another stop on the plan's list or return to the filtered results.

## Container port

Try **Halcyon → Millham Container Port**. Each code in the plan refers to a real quay. B1 is beside the Millham Trader. Zoom in to see the container rows, public access to customs, private loading roads and the two tracks beside the rail transfer shed. The 7.5 km spur reaches an intermediate vertex of the Ridgeington Line. The dashed section runs underground. The connection carries freight only.

The six quays in this seed hold 6,024 containers. The ship has a separate manifest. The count shown on a stack is the total across all tiers. The map uses the colour of the top box. Elsewhere 3D reads the same columns and paint order. The ship is moored and the stock is fixed for the seed.

- `world.containerPort()` returns the coastal metropolis's fitted quays, customs offices, warehouses, stacks, rail equipment and mooring. Sites without a safe berth or a suitable rail connection omit that equipment.
- `world.infrastructureDestinations()` returns named stops and camera positions. Each stop references its atlas feature.
- `cargoStacks(feature)` expands a yard or vessel into container columns. Each records the position, orientation, tier count and first colour index in `cargoPalette`. Clipping the footprint leaves the original layout intact.
- The sea below the deck remains at datum. The approach joins the surveyed ground to the 2.45 m quay. Customs and warehouse floors have the same finish allowance as other buildings. The freight tunnel carries a longitudinal survey and shares rail nodes only at its ends.
- The normal GeoJSON and OSM exports include the terminal, private service roads, crane positions, buildings, tracks, stack footprints and stock counts. The individual boxes in a stack are graphical detail.

## Universities

Try **Halcyon → Northwick University**. Choose the library, then change **Walk from** to **Pavilion Gate**. The orange line now follows the 441 m route through the promenade and arcade. The main gate is 188 m from the same door. Share the browser link to reopen the plan with the same walk selected.

On the same seed, Millham has a different campus inland from the port. Each university reserves a branch of its city's normal street plan. It needs a gentle, dry site with room for a usable core, real frontages on different streets and no existing landmark. Where the setback permits, a running circuit joins the gate walks. Botanical gardens fill larger spaces between the paths and the surrounding roads.

- `world.university()` returns the starting city's campus or `null`. Supply a metropolitan town to query another city. `world.universityAt(p)` finds the campus containing a point.
- `campusWalk(site, building, gate)` follows the same footways as the inspector, ending at a surveyed door. Omit the gate for the main entrance. Use the regular `route` API for journeys from town.
- `world.infrastructureDestinations(origin)` includes the starting and port cities, plus universities near a distant map position. Nearby search also recognises campuses, student housing, libraries and container ports.

## Hydroelectric dams

Choose **Halcyon → Places → Infrastructure → Yorkhead Dam**. The dam holds a 34.6 ha reservoir on a perennial reach. The crest is 311 m long. The graph shows the water level upstream, the former valley profile and the 14.2 m drop to the tail water. Use the seven stop links to see the intake footbridge, three spillway gates, turbine hall, switchyard and the open return channel.

- `world.hydroStation()` finds a representative installation or returns `null`. `world.damsIn([west,north,east,south])` returns the complete schemes whose surveyed bounds meet a local window. Search nearby for `dams`, `reservoirs` or `hydropower`.
- The dam site must avoid transport corridors, settlements, other river reaches and tributaries. Each bank is traced to the first suitable contour. The upstream water surface is level and the service road and station apron have their own grades. The approach road forms a local route down to the hall and has no guaranteed connection to the intercity network.
- `world.riverProfile(site.source)` retains the original endpoints, length and total fall. The water rises behind the dam. The two sides of the drop survive coarse `traceRiver` sampling. Runoff is a relative catchment measure. The simulation holds a fixed reservoir level and does not estimate electricity output or seasonal storage.
- `site.parts` contains all shared map features. The entrance, power station road, crest, footpaths, penstocks, spillway and tailrace carry elevations in metres above the world datum.
