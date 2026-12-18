# How close does Elsewhere get to a real map?

**A player should be able to recognise a town from its layout, walk to the station and catch a service that goes somewhere.** At the baseline, the map often looks convincing from several kilometres up. Following a street, turning off labels or visiting several villages in the same region exposes much more.

[First fixes](#what-would-change-the-experience-most) · [Nine work areas](#the-nine-work-areas) · [All 16 layer families](#openmaptiles-coverage) · [How to verify a change](#how-to-verify-a-change)

This is a dated inventory of [build 30c6cd4](https://github.com/BarneyChambers/Elsewhere/tree/30c6cd48037a8816391eec790b77c9ea53f47053) on 14 December 2026. It preserves the original problems so later changes can be measured against them. Open the [review history](reviews/) or [live issues](https://github.com/BarneyChambers/Elsewhere/issues) for follow-ups.

## What would change the experience most?

| What a player notices | What we measured | First change to test |
| :-- | :-- | :-- |
| An old town feels like a maze. Across the map another town looks like graph paper. | In an earlier [12-centre survey](street-form.csv), 11 centres had under 8% junctions with four or more arms. One had 47.29%. Four urban OSM samples in Luxembourg ranged from 17.86% to 23.60%. | Let streets continue across some intersections. Keep alleys, terrain constraints and genuinely regular grids. |
| A school is visible but the path ends at a blank wall. | 139 of 139 school buildings in the seventh survey lacked a mapped entrance. 38,047 of 80,893 residential entrances had no ground-level path or road within 5 cm. | Join the correct entrance to a legal approach. Verify the last few metres of a trip. |
| A rail station exists as a point beside a line. | 43 of 43 sampled mainline stations lacked a train platform vertex within 100 m. | Build boarding space, paths and working transfers. |
| A marina covers dry ground. | 22 of 89 sampled basins had more than 1% dry sampling points. | Refit the basin to sheltered water, then verify the entrance from offshore. |
| Buildings in different settlements look interchangeable. | Six of 41 tested small settlements triggered the [tall housing check](../tools/settlement-audit.mjs). In the next review, 12 farmyards in one valley shared identical dimensions. | Condition development on population, terrain, street access and local building traditions. |

The school, residential, railway, marina and village figures are from [review 07](reviews/07/checks.json) at `4db4f21`, across 119 fixed and 99 rotating sites. They describe samples. An unconnected door in the data can still face an open forecourt, and a country lane needs fewer crossroads than a shopping district. Inspect the site before deciding how to change it. [How we measured streets](Validation.md#intersection-patterns) · [OSM data attribution](https://www.openstreetmap.org/copyright)

<table>
<tr>
<td width="50%"><a href="reviews/07/school-door.webp"><img src="reviews/07/school-door.webp" alt="School building and the access path at the original test site"></a><br><b>At the school gate</b> · <a href="https://github.com/BarneyChambers/Elsewhere/issues/99">#99</a><br>Does the path share a node with a door?</td>
<td width="50%"><a href="reviews/07/marina-basin.webp"><img src="reviews/07/marina-basin.webp" alt="Original waterfront with a marina extending onto the opposite bank"></a><br><b>Across the cove</b> · <a href="https://github.com/BarneyChambers/Elsewhere/issues/90">#90</a><br>Could a boat enter without touching land?</td>
</tr>
</table>

## The nine work areas

**Missing** means the baseline lacks a general system for that behaviour. **Partial** means a related feature exists, sometimes only at selected sites. **Defect** means we have a reproducible example. The last column describes a proposed check for each item.

### 1. Street layouts

| Gap | What stands out | How to tell if it improves |
| :-- | :-- | :-- |
| Partial · street continuity | Subdividing neighbouring plots independently produces two nearby T-junctions where one street might continue. Grids can be regular across entire neighbourhoods. | Compare four-arm share, dead ends, short connectors and lengths of continuous streets by district type. |
| Partial · town history | A street can bend locally while the larger centre still lacks an old route through a market square, a former wall, a later bypass or deliberate expansion blocks. | Follow a historic route from the hinterland through the centre. Check that a bypass has a reason to exist. |
| Missing · junction families | Turning circles exist. True [roundabouts](https://wiki.openstreetmap.org/wiki/Tag:junction%3Droundabout), pedestrian islands, staggered crossroads and regional junction conventions are limited or absent. | Route through every approach. Check line direction, shared nodes, crossings and the available space. |
| Partial · back streets | Service roads, parking aisles and alleys exist. In the 12-centre calibration the median service-road length was 1.59 km/km² against 2.95–5.76 in the four urban references. | Check access behind busy streets and inside large blocks. Keep car traffic away from pedestrian shortcuts. |

### 2. Walkable destinations

| Gap | What stands out | How to tell if it improves |
| :-- | :-- | :-- |
| Defect · last few metres | Missing doors or orphan paths at residences, schools, gardens and stations. A map can draw two touching lines that do not actually connect. | Walk from a nearby public street to each gate and test the exported network. Reject public shortcuts across private property. |
| Partial · footway network | Some crossings, steps, tactile paving, underpasses and landscaped paths exist. Continuous [sidewalks](https://wiki.openstreetmap.org/wiki/Key:sidewalk), dropped kerbs and safe crossing options are sparse. | Check both sides of a busy street, wheelchair barriers and a route that avoids stairs. |
| Partial · access boundaries | Gates and hedges exist in selected places. Walls, gates with access rules, fences and multiple genuinely independent entrances are scarce. | Trace a park, campus and station from opposite approaches. Neither a fence nor a river should become a shortcut. |
| Missing · interior routes | There is no general [indoor model](https://wiki.openstreetmap.org/wiki/Simple_Indoor_Tagging) for rooms, concourses, floors, lifts and escalators. | Follow a route into a multi-storey facility. Only real stairs or lifts should change floors. |

### 3. Believable routes

| Gap | What stands out | How to tell if it improves |
| :-- | :-- | :-- |
| Defect · direction of travel | At [exit 31](https://github.com/BarneyChambers/Elsewhere/issues/91) a car can take an implausible reverse turn. A one-way tag alone cannot describe every prohibited movement. | Check arrival direction, partial starts, ramps and the turn rules in a fresh XML extract. |
| Defect · bridges and water | In the eighth survey a 1.09 km bridge follows a river back to its starting bank. Two paths elsewhere cross water without a bridge. | Measure wet distance, crossing angle, bank sides, approaches and vertical separation. Allow legitimate longitudinal viaducts. |
| Partial · grade and road rules | Terrain-aware passes, layers, speed limits, embankments and tunnels exist. Gradients along a full route, lane assignments, tolls, signed destinations and local rules need broader treatment. | Inspect a route through a pass, a grade-separated junction and a town entrance in both directions. |
| Partial · mode choice | Local walks and drives work. Through journeys combining bikes, ferries, walking and public transport need additional network and cost data. | Compare legal journeys and estimated times for each mode across the same barrier. |

### 4. Regional character

| Gap | What stands out | How to tell if it improves |
| :-- | :-- | :-- |
| Partial · architecture | Roof shape and storeys vary. Plot frontage, building depth, gardens, courtyards, arcades, terraces, towers, attached shops and setbacks still draw from a small common vocabulary. | Hide all labels. Compare districts of similar population and climate across seeds, including the distribution of footprint areas and setbacks. |
| Partial · cultural geography | Sixteen language packs and clustered language regions exist. Border towns, minority languages, transliterations, historic names and multiple religions in one region are limited. The original worship choice is tied directly to the name pack. | Sample neighbouring provinces and distant regions. Let architecture and institutions vary within one language. |
| Partial · special buildings | Six landmark types provide civic destinations. Castles in ruins, cathedrals, historic precincts, stadiums, universities, libraries and industrial heritage have little equivalent site design. | Inspect the building outline, public access and surrounding streets, then verify the site remains rare and recognisable. |
| Partial · height | Building levels exist and a few sites contain parts. General [building parts](https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings), stepped towers, passages, roof orientation and mixed-height complexes are limited. | Check that height, level count, footprint and accessible passages agree. |

### 5. Urban edges and countryside

| Gap | What stands out | How to tell if it improves |
| :-- | :-- | :-- |
| Partial · growth | Multiple centres, coastal towns and lower-density fringes exist. Development can still end too uniformly, leave sharp gaps or ignore a useful route out of town. | Compare building cover and road length along transects parallel and perpendicular to arterial roads. Preserve cliffs, wetlands and intentional green belts. |
| Defect · settlement scale | Small villages can inherit too many apartment blocks. Rural compounds can repeat the same house, barn and yard arrangement. | Compare housing floors to population. Inspect adjacent farmyards for variety, usable entrances and driveable tracks. |
| Partial · rural structure | Fields, orchards, pasture, vineyards, allotments and woodland exist. Hedgerow networks, irrigation, drainage ditches, livestock enclosures, glasshouses and working forestry are thin. | Check whether parcels follow slopes and water, then follow a track from a barn to its fields. |
| Partial · economic land use | Industry and warehouses exist. Freight parks, extractive sites, brownfields, redevelopment, retail parks, cemeteries and large campuses need distinct [land uses](https://wiki.openstreetmap.org/wiki/Key:landuse) and access patterns. | Check loading access, household separation, parcel dimensions and the reason for a rail or road connection. |

### 6. Transport systems

| Gap | What stands out | How to tell if it improves |
| :-- | :-- | :-- |
| Defect · railway geometry | Several services can emit the same physical track twice. Station access and platform placement lag the rail lines. | Inspect the track graph, approaches, safe walking routes and separate platform edges on a through station. |
| Partial · passenger services | Rail, underground lines, bus stops and some ferries exist. Ordered stops, [public transport routes](https://wiki.openstreetmap.org/wiki/Public_transport), transfers, service intervals, tram corridors and depots are underdeveloped. | Select a destination, find a stop, board, transfer and finish on foot. Check service order and accessible approaches. |
| Partial · cycling | Cycleways exist in particular corridors. There is little continuous coverage of protected approaches, crossings, signed cycle routes, parking or connections into housing. | Test a useful cycle trip from a suburb to work without motorway segments or missing links. |
| Partial · freight and ports | Piers, cranes, marinas, ferry terminals and some coastal links exist. Rail sidings, container storage, port roads, breakbulk yards and distribution networks are sparse. | Trace a shipment from a warehouse to a suitable berth, with room on land for loading. |
| Partial · aviation | [One or two passenger halls](Aviation.md#between-two-terminals), remote and private strips, heliports, freight and water bases have physical approaches. The 500-world survey found twelve airports with three runways. | Validate aircraft movements, ground services and trips beyond the public hall. Demand is estimated, with no passenger manifest or flight schedule. |

### 7. Physical geography

| Gap | What stands out | How to tell if it improves |
| :-- | :-- | :-- |
| Partial · continental shapes | The generator provides continents, open ocean, islands and peninsulas. A few large-scale shapes recur. Many coastlines have a similar texture regardless of rock or exposure. | Sample distant windows outside the starting region. Compare open-water spans, island sizes, cliffs, headlands and sheltered bays. |
| Partial · mountain chains | Relief, peaks, vegetation and glaciers exist. More legible ridgelines, valleys, passes, cliffs, plateaux and landforms carved by water would give them a shared structure. | Trace a ridge and its flanking streams. Check that rail and road gradients use a credible pass. |
| Partial · drainage | [Mountain streams and waterfalls](Headwaters.md) join real downstream vertices. Wet uplands now cross surveyed passes. Cold, dry and lowland lakes have no fill model. Meanders, oxbows, deltas, distributaries, tidal estuaries, floodplains and mouths need wider coverage. Long trunks can flatten at sea level. | Follow the water profile to its outlet. Check tributary levels, wet banks and continuous channel geometry through a delta. |
| Partial · water and climate | Lake and ocean classification, tidal flats, marshes and beaches exist. Canal systems, reservoirs, locks, dams, seasonal extent, depth and currents need separate models. | Check inland basins, a winding inlet, an island and a dry river at several scales. Verify [canals](https://wiki.openstreetmap.org/wiki/Tag:waterway%3Dcanal) have credible gradients and crossings. |
| Partial · ecology | Climate colours and habitats exist. Woodland age, shelter belts, riparian strips, exposed slopes, rain shadows and transitions between dry and cultivated ground can be stronger. | Compare cover above and below the tree line, in rain shadows and along a wet valley floor. |

### 8. Everyday details

| Gap | What stands out | How to tell if it improves |
| :-- | :-- | :-- |
| Partial · addresses | House numbers, city and street tags exist. [Address conventions](https://wiki.openstreetmap.org/wiki/Key:addr) for units, named houses, postal districts and building complexes vary little. | Find an address twice from opposite directions. Check that the building, door, shop and export agree. |
| Partial · local businesses | The baseline sample includes 19 shop classes plus amenities. Opening times, business clusters, markets, employment centres, regional products and public services are limited. | Search by type, then inspect [opening hours](https://wiki.openstreetmap.org/wiki/Key:opening_hours), location, customer access and settlement demand. |
| Partial · public life | Schools, hospitals, doctors, worship sites, parks and playgrounds exist. Libraries, nurseries, public toilets, fire stations, clinics, community centres, water fountains and civic offices are sparse or absent. | Measure travel distance to essentials for different settlement sizes. Distinguish a service with an entrance from a decorative label. |
| Partial · recreation | Pitches exist, but sports can inherit the same aspect ratio. Stadiums, trails, swimming pools, paths around playing fields, golf courses and campsites lack comparable variety. | Measure playing surfaces by sport. Check access, paths and usable space around them. |
| Missing · utility networks | There is no general system tying [electricity infrastructure](https://wiki.openstreetmap.org/wiki/Key:power), substations, renewable sites, water supply, wastewater works and refuse processing to settlements. | Follow a line from a generating site to a substation near demand. Verify land availability, scale and road access. |
| Partial · streetscape | Lamps, trees, benches, crossings and some surface parking exist. Kerbs, bollards, bins, signs, car parks with levels, cycle stands, loading bays and street markets are limited. | Look for obstacles on paths, unreachable spaces, placement in water and rows of identical props. |

### 9. Presentation and export

| Gap | What stands out | How to tell if it improves |
| :-- | :-- | :-- |
| Defect · missing context | Important cities can lose their approach roads when zooming out. Large parks and regional water bodies can remain unnamed at a useful scale. | Compare adjacent zooms at the same centre. Keep enough context to follow a route without filling the map with every lane. |
| Partial · type and symbol hierarchy | Labels use collision avoidance and multiple scripts. Curved river names, long park names, multilingual alternatives, route shields and distinct symbols for similar facilities need more care. | Test dense streets, mixed scripts and small screens. Count collisions, changes during a pan and important features that never get a label. |
| Partial · borders | Countries, provinces and capitals exist. Districts, municipalities, protected area boundaries, maritime divisions, enclaves and bilingual areas have less structure. | Follow a boundary across tiles and zooms. Check the parent [administrative area](https://wiki.openstreetmap.org/wiki/Tag:boundary%3Dadministrative), its label and the coast. |
| Partial · interchange formats | The game exports local GeoJSON and synthetic OSM XML. Global coastline processing, full national and transit relations, stable IDs across independent XML files and an OpenMapTiles vector-tile adapter are separate work. | Load an extract in an independent tool, inspect geometry and memberships, and compare with the viewer. Keep fictional data separate from the real OSM database. |
| Partial · rendering and speed | Canvas takes selected style rules from [OpenStreetMap Carto](https://github.com/openstreetmap-carto/openstreetmap-carto). Large pans, detailed city views and extra geometry all compete for time and memory. | Record cold load, warm pan, memory, export time and changes at the same cameras. Compare the same data in [the upstream renderer](../carto/). |

## OpenMapTiles coverage

[OpenStreetMap elements](https://wiki.openstreetmap.org/wiki/Elements) carry [community-defined tags](https://wiki.openstreetmap.org/wiki/Map_features). There is no closed worldwide list of every tag or a single required appearance. The [OpenMapTiles schema](https://openmaptiles.org/docs/schema/) provides a finite comparison. Each row here names an analogous game feature. Elsewhere does its own queries and Canvas drawing, so matching a layer family is a much lower bar than matching every field, zoom, classification and geometry in an actual vector tile.

| OpenMapTiles layer | Present in Elsewhere | Main remaining gap in the baseline |
| :-- | :-- | :-- |
| `aerodrome_label` | Named fields with searchable synthetic references | Elevations and label priority for smaller airfields |
| `aeroway` | Runways, gates, stands, taxiways, aprons, circular and paired halls, terminal transfers | Controlled boarding, remote satellite connections and scheduled services |
| `boundary` | National and provincial lines | Local, maritime and disputed borders, full relations |
| `building` | Footprints, holes, some materials, levels and heights | Complexes, stacked parts, height offsets, regional plans |
| `housenumber` | Numbers attached to buildings and entrances | Local numbering systems and multi-unit addressing |
| `landcover` | Climate, trees, snow, rock and wet ground | Landform-driven and seasonal transitions |
| `landuse` | Residential, agricultural, commercial, industrial and special sites | Extractive uses, civic campuses and land in transition |
| `mountain_peak` | Named summits and elevations | Ridge, pass and peak prominence across scales |
| `park` | Protected areas, gardens and urban green space | Distinctive boundaries, scale-aware labels and trail networks |
| `place` | Countries, towns, districts, cities, villages and hamlets | Settlement history, islands, local hierarchies and multiple names |
| `poi` | Searchable amenities, shops, landmarks and stations | Indoor sites, stop grouping, breadth and meaningful ranking |
| `transportation` | Roads, walking and cycling paths, rail and ferries | Mode-specific connectivity, detailed rules and continuity |
| `transportation_name` | Named roads, references, shields and selected routes | Shared routes, cycle and transit line identity, route colours |
| `water` | Rivers, lakes, sea, small ponds and wetland edges | Human-made water bodies and complex mouths |
| `water_name` | Sea names and selected lake labels | More complete island, coastal and inland names at scale |
| `waterway` | Rivers, streams and intermittent reaches | Canals, field drainage, locks and branching courses |

## How to verify a change

1. Reproduce the original seed, coordinates, zoom and layer selection. Save a close-up if the bug is smaller than a screen pixel at the original scale.
2. Inspect a real place with comparable geography and metres per pixel. Check the [matched views](reviews/) and use a second control for features that vary by region.
3. Test a player action and the underlying tags or geometry. A working route, collision-free parcel or continuous watercourse matters even when the drawing looks fine.
4. Repeat across fixed and unseen locations. Check adjoining chunks, zoom transitions, export, repeated visits and [performance](Performance.md).
5. Show before and after images. Record changed counts, trade-offs and any sites left unresolved. A visually different map can still have the original defect.

### Reproduce the baseline inventory

Run `node tools/feature-inventory.mjs 7` on a checkout with this tool. The [saved results](feature-inventory.json) use the map engine at `30c6cd4` and the historical review manifests. A newer generator can give different results.

- **201 windows across 87 seeds** include 119 fixed settlement samples and 82 original or replay cameras. One feature and a thousand features of the same kind each contribute one hit for a window.
- **114 distinct tag keys and 194 selected key/value pairs** appeared in those queries. For example, `addr:housenumber` appeared in 171 windows and `wheelchair` in one. Neither figure measures completeness or accessibility.
- The [inventory tool](../tools/feature-inventory.mjs) counts features whose bounding boxes meet the window, including features hidden by layer settings or label collisions. It omits free-form values such as names. Rare features can fall outside the sample, and data added only during XML export is outside this count.
- Check the implementation before declaring a feature absent. [Generation layers](OSM-and-generation.md) · [Road graph](../src/path.js) · [Landmarks](Landmarks.md) · [How to replay a review](Reviewing.md)
