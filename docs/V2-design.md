# Elsewhere V2 · How a place develops

**Phase B • Design decisions** · [What already works](V2-assessment.md) · [Evidence needed to release](Readiness.md)

Follow a café. A well-connected street attracts shops, a catchment can support only so much retail, a plot limits the size of the room and a legal path connects its door to the street. The generator has to answer those questions in the same way when the café is on its own in a search result or one of thousands of buildings on screen.

[Follow a mountain stream](Headwaters.md) to see how one catchment supplies the relief profile, water surface, exported junctions and downstream itinerary. The same permeability values determine drainage in the surrounding soil and the local contribution to channels.

[Compare two airport terminals](Aviation.md#between-two-terminals) to see one town’s transport and population influence how much land to reserve. In each public hall the same entrance, kerb and boarding point serve the inspector, nearby search and route planner.

## Keep the dependency graph local

1. **At a point, measure ground.** Combine the existing climate, relief, vegetation, geology, catchment and shore fields. Distinguish a regional prior from a detailed bank measurement. Sample a bounded neighbourhood. A query about land must never construct a town.
2. **At a settlement, estimate demand.** Take a settled site, its population, its hinterland, likely transport opportunities and natural constraints. Derive residential and employment totals and their spatial distribution. Account for secondary centres. A small settlement can support a specialist business if the local economy gives it a reason.
3. **Along complete corridors, evaluate actual access.** Existing links, slopes, stations, banks and major junctions determine local accessibility. The settlement must be selectable before there is a single road. A coarse prediction can help select corridors. The finished networks inform later choices.
4. **In a district, develop the street plan.** The period of growth, available ground, economic activity and regional construction practice influence spacing and orientation, then block uses. Conditions can change between neighbourhoods. Keep civic reservations and inherited routes intact.
5. **On a frontage, build within the available plot.** The use and street determine parcel width, setback, coverage and storeys. Geometry and the approach have veto power. Keep tenants indoors. Attach a public entrance to a legal path. Private access stays private.
6. **For a journey, join actual networks.** Use the existing noded street graph. A change of mode needs a traversable link and the right permissions. A service has ordered stops on physical geometry. Show walking, riding and transfer times separately. Return an explicit failure when the search window cannot establish a legal path.
7. **For a player, expose the same decisions.** Inspect, search, draw and export through the same engine. Provide small, inspectable records at useful resolutions. Assemble large derived reports only when requested.

### Mountain isolation and development

The range field already used by the climate model supplies a continuous measure of surrounding terrain. Wet, high mountain belts far from a regional centre reduce local cultivation and the likelihood of minor settlements. This operation leaves soil scores intact. When evaluating a minor settlement, the model can ask about existing major centres inside a fixed radius. Major centres never need to ask about smaller sites. This one-way dependency keeps the result stable during streaming. The [Wilderness tour](Wilderness.md) reads actual settlement and transport plans later and never influences those plans.

## Rules for the records

| Object | Identity and scale | What it may decide |
| :-- | :-- | :-- |
| Ground | World position and relevant sample resolution | Slope, suitability, climate, soil and usable resources, flood exposure and access |
| Settlement | Existing site ID, independent of which side of the region is loaded | Economic role, catchment and resident and job budgets. Record the difference between modelled demand and actual built capacity. |
| Neighbourhood | Complete town or ward and its local centres and entrances | Growth period and local demand, land-use constraints, street plan and building form |
| Plot | Owning block and frontage, with a relationship to its road | Boundary, access, land use, building, address and occupants |
| Airport | Host settlement and site ID, evaluated across the entire footprint | Catchment, road and rail access, terrain and climate determine which sites fit. [The site record](Aviation.md) links each runway, terminal and boarding point to its permissions and public approaches. |
| Service | Stable line, ordered stops and individual boarding points | Passenger demand, intervals, connectivity and transfer costs |

Use SI units and plain class names. A probability score is dimensionless. Do not pass it off as a measured income, a census or a return-period flood. Detailed game-only values belong in game records. Use supported, meaningful tags in OSM exports. Preserve all existing fields used by consumers.

## Reproducibility

- A candidate can read continuous fields and higher-ranked parents. A district can read its whole governing network. Neither can ask the viewer which neighbours happen to be loaded.
- A shared crossing, catchment or service belongs to one complete geographic object. Assign IDs before clipping. Use stable parent IDs and independent salts for new decisions. Keep the existing random streams where a decision has not changed.
- Bound caches by the world scale and include each cache in clear and eviction checks. Cached values are derived. Reading them in another order must not alter geometry.
- Existing portable saves retain the matching engine. Keep the last V1 distribution for older JSON files that match its digest. Reject a digest mismatch before changing the active world. Keep source, release number and generator identity separate. A map link identifies a camera, while a save identifies a generator.
- The browser packer and the standalone module share one implementation. No runtime request for data, models, tiles or fonts. No copied real place geometries or patches keyed on a particular seed.

## Validation contracts

For every material change, freeze the source and record the implementation revision, generator digest, seed set and measurement window. Compare against the preceding build on the same machine and repeat in a fresh world. Draw separate new sites for confirmation. Keep the old reports and adverse results.

| Test | What should be recorded |
| :-- | :-- |
| Geography | Connected catchments, heights and bank crossings, suitability by terrain, realised building and activity by location |
| Development | Distributions of lengths, valence, built area, setbacks, floors, use, services and capacity. Separate districts and settlement sizes. Compare to aggregate real-world windows measured the same way. |
| Geometry | Invalid rings, overlaps, containment failures, blocked entrances, buildings in water and rejected sites with reasons |
| Movement | Exact successful approaches, legal failures, unreachable targets, routes in both directions, transfers and exports |
| Streaming | Ordered, reversed and cold queries, adjacent chunks against an independent rectangle, fresh zooms, repeated and unexpected IDs |
| Operation | Offline cold start, complete pan, retained memory, cancellation, old world recovery, clean rebuild and independent export consumption |

Use the existing [field reviews](reviews/), [benchmarks](Performance.md) and [release checks](Readiness.md). Record empty samples and explain exclusions. A visible improvement at one camera cannot close a distribution or access check.
