# Where the map repeats itself

[Realism review](../Realism.md) · [Development model](../V2-design.md) · [21 cameras](cameras.json) · [Reproduce the counts](../../tools/structure-audit.mjs)

**The easiest place to spot repetition is the harbour.** These three towns have different names and coastlines. Each owns the same five piers behind the same pair of harbour walls.

![Three generated marinas at zoom 16.25 with repeated pier spacing](marinas.webp)

The same arrangement appeared in **95 of 95** marinas in a second sample of 32 worlds. The remaining port had no basin. This is where ten to twenty times as many distinct arrangements could pay off. A small island might need a single public landing. A fishing town might grow along a quay. A sheltered inlet could have several connected basins and no outer wall. A ferry terminal should have a route it can serve.

## What changes the view most?

The same location in `Audit-20f2b1f8` at zoom 14, 16 and 18 shows three different problems. At town scale the street layout dominates. In the middle view almost every block competes for attention. Close up, shop buildings and housing use many of the same shapes.

![One centre with increasingly visible streets, businesses and building outlines](zoom.webp)

The first four rows are the strongest candidates for new **site layouts**. For the next two, vary how plots and buildings meet along a street. Count a layout as different when its routes, building arrangement or use of space change. Keep the family resemblance of houses built together. A new colour, street name or compass bearing alone earns no extra credit.

| Priority | Category | What to change | What to check |
| --- | --- | --- | --- |
| 1 | Waterfronts | Choose a landing, fishing quay, working dock or leisure basin from shelter, shoreline depth and actual traffic. | Boats can reach open water. People can reach the landing. |
| 2 | Civic and religious buildings | Fit schools, places of worship and hospitals to their catchments. Model wings, courts, halls, playing fields, converted premises and shared sites. | Check a route through the gate to each public entrance. |
| 3 | Recreation | Let entrances and the routes people take create greens, formal walks, meadows, tree-lined paths, sports grounds, river parks and trails. | Check the paths avoid buildings and water and join the surrounding streets. |
| 4 | Industrial and agricultural sites | Develop distinct processing yards, workshops, freight depots, glasshouses, livestock farms and grain stores. | Trace each yard back to a suitable road and an economic reason to be there. |
| 5 | Homes | Vary the block first. Try shared gardens, tenement closes, rear lanes, courtyard flats, attached rows, hillside steps and infill. | Compare neighbouring streets, frontage depth and shared walls. |
| 6 | Commercial buildings | Add arcades, corner stores, offices over shops, station hotels, market halls, galleries and local shopping streets. | Count public doors, upper floors and delivery entrances separately. |
| 7 | Businesses | Deepen specialities, scale and service hours within useful search categories. Make rents, footfall, jobs and local spending affect who can stay. | Compare similar-sized neighbourhoods. Keep everyday services accessible. |
| 8 | Landmarks | Give a port, university town and capital different historic institutions and settings. Let some towns have no grand attraction. | Test whether the same collection reappears in every world. |
| 9 | Public transport | Distinguish local halts, through stations, interchanges and termini. Choose their parts from the service running there. | Walk to the right platform and continue by a real service. |
| 10 | Roads | Start with the routes people need. Older lanes, surveyed extensions, mountain approaches and bypasses should respond to different constraints. | Check grades, access, settled frontages and legal trips in both directions. |
| 11 | Street features | Choose crossings, paving, lighting, shade, seating and parking from the street’s role. | Inspect placement and clutter at normal playing zoom. |
| 12 | Airport structures | Fill specific gaps in small terminals, remote stands, freight handling and public connections. | Check the trip between buildings and stands on the appropriate network. |
| 13 | Aviation | Keep the existing range. Expand where geography and passenger demand produce a missing case. | Compare catchment, runway pattern and passenger facilities together. |
| 14 | Military areas | Keep these uncommon, visibly bounded and outside public routing. Include variation in the surrounding landscape. | The current generator draws restricted land. It supplies no internal buildings or access roads. |

The ranking reflects likely impact in a general-purpose map game. A rail or flight game would put interchange or terminal layouts much higher. The 10–20× range is a design ambition. Increasing density by that factor would harm both legibility and performance.

## What the fixed cameras found

**Schools and places of worship.** All 71 school buildings, all 40 worship buildings and the two sampled hospitals were rectangular. The hospital count is too small for a general conclusion. All 40 places of worship shared the same length-to-width ratio. Compare [how OSM represents school grounds, gates and buildings](https://wiki.openstreetmap.org/wiki/Tag:amenity%3Dschool) and [how it separates a building’s design from its use](https://wiki.openstreetmap.org/wiki/Key:building). A school can fit around an existing hall. A place of worship can occupy a converted building.

![Three schools at zoom 18, with similar single-building plans](schools.webp)

![Three worship buildings with different symbols and nearly identical proportions](worship.webp)

**Parks.** Four paths appeared in 170 of 184 block parks. All 182 with two or more mapped walks had straight paths meeting at one hub. This measure excludes larger district greens.

![Four paths to one centre repeated in three different park boundaries](parks.webp)

**Farmyards and workplaces.** All 35 farmyards had a farmhouse and barn. The extra structures varied between zero and two small sheds. Of 1,040 industrial buildings and warehouses, 568 were rectangles. A rectangular shed is plausible. Its position relative to the yard, the freight road and the other sheds is where a site can become distinctive.

![Three farmyards with similar house and barn arrangements](farms.webp)

![Three industrial districts showing a narrow range of building arrangements](industrial.webp)

**Housing.** Homes and apartments accounted for 75,624 of the 104,589 fully contained building polygons. Of 34,577 terraced homes, 20,173 had L-shaped footprints. A change in how housing fits together will be seen much more often than a new landmark.

## Does local commerce feel local?

Among 24 urban control squares, the median was 269 businesses across 30 of 31 categories. One square had none. In the separate 32-world sample, the median was 264 businesses, again across 30 categories. Twelve squares had all 31. Restaurants ranked first in all 32 and their 2,014 entries used six cuisine labels.

For each pair of the 32 cities, compare each category's share of local businesses and sum the smaller shares. Two identical mixes score 100%, two disjoint mixes 0%. Across all 496 pairs the mean was **82.89%**. Redistributing all 9,074 businesses at random while keeping each city's count fixed gave a median near **82.84%** over 500 trials. The mix at these centres resembles a global draw. This test says nothing about the quality of the names or about how different real cities should be.

An improved model should explain the differences. For instance, a large office district can support weekday lunch counters. A commuter neighbourhood can support evening food shops. Compare access to essentials, restaurant concentration and the share of each category against both the original and the shuffled control. Arbitrarily deleting common services would also lower overlap.

## Why some categories can wait

The paired capital and bay city in each of the 32 additional worlds contained the same six landmark families between them. They varied in which city held each building. Airports serving the sampled home cities already had 23 combinations of airport type, runway configuration, concourse and terminal count. Some combinations may still look alike at map scale. All 32 sampled restricted sites were single polygons without roads.

## Repeat the audit

Run `node tools/structure-audit.mjs` from the repository root. The [reference result](baseline.json) records the generator identity for [5c02a99](https://github.com/BarneyChambers/Elsewhere/tree/5c02a992a9813880da6d250f1a1c4af8d9eb356e). The script arrived later. To repeat the baseline, use that script with the referenced generator.

- The [119 control windows](../../tools/control-sites.json) span 24 seeds and deliberately include urban, port, village, coast and station locations. At zoom 18, count each wholly contained feature once per seed. Collapse collinear door vertices before classifying footprints. The control sample overrepresents developed places.
- The second panel uses 32 SHA-256-derived seeds and one 960 m square per home city. Query complete waterfronts, landmark groups and home facilities separately so a screen edge cannot cut off a pier. Empty markets remain in the counts and have no shares to compare.
- Each row of [cameras.json](cameras.json) gives a short name, seed, x, y and zoom. The illustrations are centre crops of the offline viewer at 1280 × 820 CSS pixels. They show fictional places only.
- Use these counts as a baseline. After a change, revisit the same views with place names hidden, verify doors and journeys, and repeat on unseen seeds.
