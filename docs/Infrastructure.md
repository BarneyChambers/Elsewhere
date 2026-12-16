# Infrastructure

## Utilities Way

Open **Places → Infrastructure** and look for **Utilities Way**. Choose any of the ten facilities. The illustrated plan faces the entrance. The coloured square in the key shows where the plot sits on the road. Click a piece of equipment to locate it on the plan. Dashed lines mark buried connections.

One side of the road links the wind farm, transmission corridor, switchyard, solar farm and communications station. Across the road, compare the drinking water and wastewater plants, trace the district heat supply from Copperline to the glasshouses and follow the lorry loop at Materials Recovery Park.

On Halcyon, Utilities Way joins Wrenington Avenue. Other seeds select a local rural road with space for the full site. Use `world.utilityDistrict()` for the featured survey and `world.utilityDistrict([x, y])` for a local one. Each plot provides a starting point, viewing direction and list of mapped parts. The networks show the physical connections. Generation, treatment and heat delivery are not simulated over time.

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

## Polders and canal districts

Choose **Halcyon → Places → Infrastructure → Brierwood Polder**. This part of the original sea shelf was enclosed near the Brierwood delta. The ground surface is negative inside the dyke. Ordinary sea sheets follow the new coast and leave the fields dry. Halcyon has 30 fields at −4.30 m, a 4.47 km ring road and two ramps to the farms. Water from the field ditches collects in the main drain at −6.04 m. The pump lifts it to the tidal ship canal through a conduit beneath the dyke.

The **Brierwood Canal Quarter** has four islands. Walk under the bridge on a towpath or follow a ramp to cross over the same canal. Open **West Gate** to see the 376 m ride to **Fish Market** on the W1 waterbus. The other two stops are **South Basin** and **Weavers Steps**.

The houses along the side canals back onto shared gardens. Take a side path from North or South Steps to reach one. Wider blocks have a second row of homes along the mews. The stone quays have gaps at the slips and gangways. Each landing slopes down from the towpath to a pontoon 1.17 m above the water.

- `world.lowlands()` returns the whole coastal plan when a shelf is available. Its `parts` include buildings and their doors, plots, canal centrelines with widths, bridges, moorings, gangways, a waterbus route and the working docks.
- `world.drainageRoute(plot.id)` follows a field or ditch through the pump to sea. Its sections include the open waterways and the buried pressure pipe. The latter has a separate elevation profile. Water and tides use a fixed level.
- `world.terrainAt` and `world.watercourseAt` distinguish reclaimed ground, drains, tidal canals and open sea. `world.elevationProfile` retains the bridge deck above both the channel and its towpaths. Waterbus berths sit on the navigable track. Their boarding points sit on the adjacent floating pier.
- Search locally for `polders`, `pump houses`, `windmills`, `canal city`, `waterbus` or `lighthouses`. The W1 loop stays within the harbour. The island road system has no through road to the mainland.
