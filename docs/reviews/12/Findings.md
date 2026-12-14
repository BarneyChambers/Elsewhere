# Survey 12 findings

These observations record the original sample. See the [review log](README.md) for later changes and replays.

## 1 · bug · Keep sea names stable when a pan follows uninterrupted water

**Water geography** · [Survey 12 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/01-world.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/ba91881fe8aa1ffa9b6416691058794def9036e6) · [Western Pacific archipelagos and mainland East Asia](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#4.41/23.9/123)

### What happens

Over open water the smaller place readout alternates between a named sea and the fallback label. A slow drag feels as if it repeatedly crosses a coastline, even though every point on the test line is wet.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-f158c0a9&x=-14600336&y=-10205484&z=4.89`

From the label anchor at `[-13693309.202, -9495054.668]` take the direction towards `[-13231511.973, -9289449.295]`. Centre a 48 km transect on that second point. At 200 m intervals all 241 readings are water. The readout changes between 安水海 and Open sea 24 times. The line back to the label crosses about 15.6 km of land in total, with a longest stretch of about 5.2 km.

Two independent transects in the same survey at 高田海 and 雪橋海 change eight times each. The coast test in `seaLabelAt` takes samples every 12 km. Measuring from a moving endpoint can make an intervening island appear and disappear between probes.

### Comparison

The western Pacific reference has narrow islands separating extensive connected seas. Pay particular attention to the difference between the name of an entire body and the name of a nearby strait. The reproducible defect here is the unstable readout within one generated body.

### Proposed change

Anchor the barrier check to a fixed position and refine it near uncertain shores. Keep the result deterministic for a coordinate, including when arriving from a different direction. Avoid shifting the shore or caching the last label as a substitute for a spatial decision.

### Acceptance checks

- Recheck all three transects at 200 m and 50 m intervals, in both directions. Eliminate short alternating runs and document any real transitions.
- Keep distinct labels across substantial peninsulas, around small islands and in genuinely open ocean.
- Verify readout and game lookup with empty caches, after panning and at different zoom levels.

### Closer comparison

`#seed=Survey-f158c0a9&x=-13693309.2&y=-9495054.67&z=6.35`

[OpenMapTiles · Western Pacific, East China Sea and the Ryukyu Islands](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#5.83/27.05/127.63)

## 2 · enhancement · Break up the square corners at the boreal forest margin

**Biomes and terrain** · [Survey 12 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/02-capital.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/ba91881fe8aa1ffa9b6416691058794def9036e6) · [Finnmark tundra and towns along the Varangerfjord](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#6.51/70.02/29.18)

### What happens

Several tongues of forest north of Campo di Mezzo have long upright or horizontal edges with square corners. Their alignment survives a change of zoom. The form is visible in the underlying temperature field too.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-d4be2920&x=3286623&y=-3477931&z=8.41`

Inspect the 86 × 62 km region centred on `[3267100,-3540180]`. Sample crossings of the 0.153 heat threshold between tundra and boreal forest. Estimate the normal with differences 30 m either side of each point. At 70 m spacing 4,275 of 12,792 normals are within 10° of a map axis. At 140 m it is 2,127 of 6,396.

`climatePoint` in `src/relief.js` has a 3,540 × 3,890 m variation aligned to the map axes. Its contribution to the temperature term is worth testing separately from shading and height.

### Comparison

In the Varangerfjord comparison the boundary between exposed ground and woodland bends around drainage and hillsides. The useful comparison is the direction and scale of those edges. A single reference does not establish a universal target for the measurements.

### Proposed change

Test a continuous exposure and shelter correction for the treeline. Preserve the broad climatic bands and verify that this adjustment is local to the transition. Keep elevation, transport, ocean and settlement anchors stable.

### Acceptance checks

- Repeat the measurements at both spacings, then in at least four previously unmeasured boreal regions. Look for new diagonal bias as well as axis bias.
- Verify adjacent crops, negative coordinates, the biome readout and detailed land cover.
- Record any changes in the count of existing cities, mountain roads and coastline positions.

### Closer comparison

`#seed=Survey-d4be2920&x=3267100&y=-3540180&z=9.94`

[OpenMapTiles · Boreal woods inland of the Varangerfjord](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#8.07/69.59/29.54)

## 3 · bug · Keep major industrial districts visible at city zoom

**Land use** · [Survey 12 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/03-metro.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/ba91881fe8aa1ffa9b6416691058794def9036e6) · [Greater Mumbai around the harbour, railway districts and airport](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#11.08/19.0424/72.893)

### What happens

Contiguous warehouse districts behind the bay appear as an unbroken area of residential land, then switch to industry when the viewer loads individual blocks. A player selecting a district from the overview gets a different land use from the one on arrival.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-89a5bda2&x=14678&y=288153&z=11.51`

Sample a 1,150 m square centred on `[15843.8,287621.53]` every 25 m. At z11 and z12 every one of 2,116 samples is residential. At z13 and z15 the same square has 1,154 samples in 52 industrial plots. At z15 there are 225 warehouses or industrial buildings.

The second square at `[9466.19,290467.45]` has the same all-residential overview, but 1,112 industrial samples and 280 industrial buildings in detail. Check the overview classification in `src/metro.js` against the allocation of blocks.

### Comparison

At Sewri in the Greater Mumbai reference, major employment areas remain distinct from adjacent housing at the scale of a district. The goal is to carry the dominant use across scales while allowing a small workshop to disappear in an overview.

### Proposed change

Derive a coarse employment footprint from the same transport, industrial and parcel decisions that govern the detailed map. Keep it cheap to compute and use the same footprint across sheet boundaries.

### Acceptance checks

- Measure both squares at z11–15. Retain a recognisable industrial district in each and check a neighbouring residential control.
- Confirm that mixed streets, small workshops, parkland and water are not painted over.
- Test a second metropolis, tile seams, export and cold generation without building every individual lot at overview zoom.

### Closer comparison

`#seed=Survey-89a5bda2&x=15843.8&y=287621.53&z=12.86`

[OpenMapTiles · Dockside industry at Sewri, Mumbai](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.43/18.993/72.858)

## 4 · enhancement · Tie steppe village industry to local jobs and transport

**Settlement economy** · [Survey 12 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/04-village.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/ba91881fe8aa1ffa9b6416691058794def9036e6) · [Steppe roads near Altanbulag in Töv Province](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.18/47.6857/106.4046)

### What happens

Two small settlements on the same steppe road have industrial estates that occupy a large share of the developed land. Neither has a rail connection. A major employer can explain a company town, but the generated economy currently gives little indication of what sustains these sites.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-6fa401aa&x=3246358&y=-1516754&z=13.1`

Query z17 within 650 m, then include features whose first point lies within a 550 m half-width window. At 上平, `[3247315,-1513959]`, the population is 658. Ten industrial plots occupy 140,412 m², six residential plots 126,996 m². There are 39 industrial or warehouse buildings and 76 homes, including apartments. There is one tertiary approach and no shops.

At 青门, `[3247485,-1517109]`, the population is 36. Two industrial plots occupy 14,307 m² and the single residential plot occupies 20,046 m². Five industrial buildings accompany eleven houses and a pharmacy.

### Comparison

The Altanbulag reference shows how housing, yards, open grazing land and routes into a settlement fit together. A regional processing centre may serve many isolated communities. Compare its access to customers or suppliers before choosing a target land share.

### Proposed change

Give village industry a budget linked to population, resources, catchment, freight routes and other employers. Permit specialised sites with evidence of regional demand. Audit `parcelate` in `src/city.js` where neighbouring blocks can all inherit the same high industrial suitability.

### Acceptance checks

- Recount buildings and land shares in both places. Report what justifies any retained large employer.
- Compare villages spanning different transport access, population bands and biomes, including a genuine processing centre.
- Check employment, housing, address access and consistency of the overview and detailed land use.

### Closer comparison

`#seed=Survey-6fa401aa&x=3247315&y=-1513959&z=15.63`

[OpenMapTiles · Altanbulag in Töv Province](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.71/47.7001/106.40675)

## 5 · enhancement · Distinguish unrelated restaurants with the same nearby name

**Names and local search** · [Survey 12 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/05-town.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/ba91881fe8aa1ffa9b6416691058794def9036e6) · [Shuili in the forested Nantou valley](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.64/23.8117/120.8544)

### What happens

Searching for 四季餐厅 in 鹿州 gives three very close results. The two closest offer different cuisines. The tags contain no shared brand or other relationship that would explain the repetition.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-de01223c&x=-17781794&y=3944125&z=15.12`

From `[-17782053.204,3944913.459]` use `world.nearby(p,'四季餐厅',{radius:600,limit:20})`. The distances round to 0, 173 and 513 m. The first restaurant at 338 新源里 serves Asian food. The second at 370 学院路 serves pizza. Their exact separation is 173.1 m.

The original frame has 307 named business or amenity points and 293 distinct names. Six pairs with the same type and name lie less than 500 m apart.

### Comparison

The Shuili overview and Mong Kok close-up show how street, locale, speciality and business identity help distinguish places on dense shopping streets. Shared names can be appropriate for branches, so duplicate text alone is insufficient evidence that two listings represent the same business.

### Proposed change

Use deterministic local name choices that reflect the language, venue and cuisine. Resolve collisions across block boundaries with stable priority. Preserve real branch relationships in the generated data where the model supports them, and keep separate search results for separate addresses.

### Acceptance checks

- Recheck both addresses, the three results and the wider sample. Confirm that names agree in the viewer, search and exports.
- Keep deliberate chain branches and independent businesses with distinct IDs. Test different scripts, reversed loading order and clipped queries.
- Measure the close-pair rate across several towns, including a dense shopping district.

### Closer comparison

`#seed=Survey-de01223c&x=-17781969&y=3944820&z=16.51`

[OpenMapTiles · Shops and restaurants in Mong Kok, Hong Kong](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#16.04/22.3188/114.172)

## 6 · bug · Give Jolier a boarding platform clear of the rail and road crossing

**Transit** · [Survey 12 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/06-coast.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/ba91881fe8aa1ffa9b6416691058794def9036e6)

### What happens

Jolier has an active train station at the exact point where two tracks meet a two-lane road. A walking route ends in the carriageway. There is no passenger platform beside either rail.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 12 used commit `ba91881`, bundle `65b5d942ad32`, and 2.084 metres per map pixel.

`#seed=Survey-68271ec3&x=239785&y=-62280&z=15.55`

Query the original frame at z18 with a 150 m margin. Station `cape/2/halt` at [239795.443, -61693.242] is shared by `foreshore/2/rail`, `foreshore/3/rail` and Boulevard de la Fontaine (`cape/2/spine/7`, 50 km/h). The only non-bus platform in the frame is a ferry feature. Driving and walking from the town point [239805.977, -62201.532] both travel 508.40 m to that same road location. The near-zero gap check in `boardingStreets` treats a crossing as a boarding opportunity.

### Comparison

[OpenMapTiles · Courseulles-sur-Mer, Normandy seafront and marina](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.58/49.333/-0.46). Jolier has a beach, green promenade and two breakwaters. Compare the twin harbour basins, beach and slip channel in Normandy. At the southern edge of the generated frame two rails meet on a public road. This harbour reference provides coastal context. The boarding finding comes from the generated railway and walking graph.

### Proposed change

Keep the railway identity and distinguish the crossing from passenger access. Look along the track for an offset, clear platform on land. Link the passenger side to a public pavement or usable walking street and send boarding trips to that point.

### Acceptance checks

- Preserve the station ID, both rail approaches and the road route. Keep vehicles off the platform.
- Verify a genuine walk reaches the platform clear of both active lanes, with a crossing if needed. Keep the stop and boarding geometry in exports.
- Exercise a second coastal station sharing a road location, an inland stop and a constrained rail approach in overlapping crops.

### Closer comparison

`#seed=Survey-68271ec3&x=239795.44&y=-61693.24&z=17.6`

[OpenMapTiles · West Worthing station and the crossing on South Street](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#16.58/50.81835/-0.39265)

## 7 · bug · Prevent pairs of one-way streets from trapping drivers at a shared end

**Roads** · [Survey 12 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/07-river.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/ba91881fe8aa1ffa9b6416691058794def9036e6)

### What happens

স্টেশন রোড and স্কুল গলি are both one-way streets ending at the same point. Cars can arrive from either street and cannot leave. The problem survives OSM export.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 12 used commit `ba91881`, bundle `65b5d942ad32`, and 12.207 metres per map pixel.

`#seed=Survey-5041e70f&x=-59282&y=35755&z=13`

Both `p1/-4/2/blgv7xt~a/s` and `p1/-4/2/blgv7xt~ab/s` end at [-65304.392456, 32384.820999]. The z18 drive graph has two incoming links and zero outgoing links. Use `route` with 0.05 m maximum snap and a 1100 m buffer from [-65239.807271, 32287.590572] and [-65528.634161, 32320.674128]. The incoming trips are 118.77 and 244.28 m. Both reverse trips return null. Both walking directions work. The two one-way ways in a 70 m half-width OSM extract end at the same node, ref 31.

### Comparison

[OpenMapTiles · Malbazar, tea plantations and foothill rivers in the Dooars](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.48/26.8462/88.7485). The N308 and N483 thread through settlements, farms and woodland. Malbazar combines plantation roads, a highway and a railway beside rivers. The northwest town in the generated frame has two streets pointing into a junction with no driving exit. Direction and access were checked in the graph and XML.

### Proposed change

Validate local direction choices against the complete public network once streets are connected. Reorient or relax only the restrictions that need to change to remove the trap.

### Acceptance checks

- Verify driving arrivals and departures on both arms as well as walking in either direction.
- Check for source-only and sink-only nodes in other towns. Retain legitimate one-way streets and vehicle exclusions.
- Keep stable IDs, direction and shared nodes consistent in neighbouring crops, road-only queries and XML.

### Closer comparison

`#seed=Survey-5041e70f&x=-65304.392&y=32384.821&z=17.3`

[OpenMapTiles · Short side streets in central Kolkata](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#16.83/22.5567/88.3522)

## 8 · bug · Provide public walking access to bus stops beside customer-only paths

**Transit** · [Survey 12 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/08-ward.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/ba91881fe8aa1ffa9b6416691058794def9036e6)

### What happens

Directions to a bus stop on طريق كفر الأرز start or finish on a customer-only approach. The public street sits beside the stop but the walking graph lacks a passenger link to it.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 12 used commit `ba91881`, bundle `65b5d942ad32`, and 0.758 metres per map pixel.

`#seed=Survey-8412b356&x=-147109&y=279427&z=17.01`

Inspect `stop/-147394511,279378296` at [-147394.511, 279378.296]. Route on foot from that platform to `stop/-147467901,279150282` at [-147467.901, 279150.282]. The default snap chooses `bay/ward/bs~babbba/lot4-1/access`, a footway marked `access=customers`, 2.926 m away. The road is 5.35 m away. The first route way is the customer path. At a 0.05 m maximum snap there is no route. Three other platforms on طريق الصناعة have public pavements 1.20 m away and provide controls.

### Comparison

[OpenMapTiles · Maadi garden suburb in Cairo](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#16.45/29.9586/31.2585). A garden suburb curves around a diagonal commercial corridor and a public park. Maadi has curved villa streets, a circular plaza, transit links and a mosque. All 19 generated turning heads have 7.5 m clearance from buildings, lamps and trees in this frame. One of four bus platforms routes through a customer-only approach.

### Proposed change

Link boarding points to the appropriate side of a public footway or usable street. Keep customer approaches available to their own premises. Reject private snap targets for an unrelated passenger destination.

### Acceptance checks

- Reach the stop on a public walking path in either direction. Verify the route includes no restricted frontage.
- Preserve the three neighbouring platforms and their safe offset in the same ward. Check boarding at a second bus corridor with and without sidewalks.
- Keep road furniture, route graph and exported topology consistent without introducing vehicle paths.

### Closer comparison

`#seed=Survey-8412b356&x=-147394.51&y=279378.3&z=18.45`

[OpenMapTiles · Walking along a shopping street in Maadi](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.89/29.96041/31.25678)

## 9 · enhancement · Link close dry lane ends on foot where the shoreline allows

**Roads** · [Survey 12 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/09-shopping.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/ba91881fe8aa1ffa9b6416691058794def9036e6)

### What happens

Two public lanes end within a few steps of one another near a café. The graph sends people around the whole block. A short pedestrian link could keep the motor-traffic restriction and improve access.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 12 used commit `ba91881`, bundle `65b5d942ad32`, and 0.392 metres per map pixel.

`#seed=Survey-ff0222a0&x=13056351&y=19803762&z=17.96`

Route between the ends of `p0/245/371/b1ma5s8q~abaaab/s` at [13056318.484994, 19803692.874307] and `p0/245/371/b1ma5s8q~abaaabb/s` at [13056324.946761, 19803698.102546]. At 0.05 m maximum snap and a 1100 m buffer the 8.312 m gap takes 482.229 m to walk over five ways and 492.904 m to drive. All 35 probes along the direct line were on dry ground at z18. Only the endpoints met a road, and no mapped area covered a probe. The nearest shore is about 13 m away.

### Comparison

[OpenMapTiles · Banani and lakeside businesses in Dhaka](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.48/23.7954/90.4095). Shops and lane ends abut open water. Banani has a lakeshore with comparable frontage, where roads 22, 24 and 28 meet a bank walk. Two dry street ends in the game are only 8.31 m apart and the walking graph takes 482 m.

### Proposed change

Consider short walking links for adjacent public lane ends after coastline trimming. Test the whole corridor for shore, watercourses, barriers, access, private plots, grade and structures. Skip blocked candidates.

### Acceptance checks

- Create a direct public walking link here under 20 m. Keep the drive detour and both street IDs.
- Verify equivalent paths in road-only, full, clipped and exported data.
- Cover a second dry opportunity and reject a pair separated by a creek or an occupied parcel.

### Closer comparison

`#seed=Survey-ff0222a0&x=13056321.71&y=19803695.49&z=18.6`

[OpenMapTiles · Waterside paths in Banani, Dhaka](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#18.12/23.7954/90.4088)

## 10 · bug · Make terrace tags agree with the shared walls of generated houses

**Buildings** · [Survey 12 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/10-street.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/12/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/ba91881fe8aa1ffa9b6416691058794def9036e6)

### What happens

Five individual homes around Дубино carry `house=terraced` although each is separated from its neighbours. The tag follows the intended development style even when the finished footprints no longer form a row.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 12 used commit `ba91881`, bundle `65b5d942ad32`, and 0.212 metres per map pixel.

`#seed=Survey-3b7783a1&x=4279170&y=-10735324&z=18.85`

Query at z18 with 160 m extra coverage and count terrace centroids in the original frame. Compute minimum wall separation to other buildings including those outside the camera. All five have a positive nearest gap of 0.88–5.99 m. Дубогорье 46 (`p0/80/-201/b1o0xqd~baabbab/lot1-0`) has a roughly 5.99 m separation to Клинино 46. In scene 09, 39 of 39 houses marked as terraced also have gaps. The [OSM house key](https://wiki.openstreetmap.org/wiki/Key:house) describes individual homes in a terrace.

### Comparison

[OpenMapTiles · Mixed residential streets in central Samara](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.76/53.1996/50.116). Samara has joined frontages and separate buildings with courtyard routes. The two nearby number 46s in Дубино belong to different streets. Five houses tagged terraced have measurable gaps to their nearest neighbour.

### Proposed change

Derive the final housing subtype from the built row after clipping and omissions. Use shared party walls on actual rows with individual entrances. Use a fitting fallback on isolated sites.

### Acceptance checks

- Check all five houses and separate street addresses. Keep usable doors, addresses, lot access and clear street edges.
- Require meaningful shared wall length for any row, excluding point contact. Avoid overlaps and preserve deliberately separated homes.
- Verify an intact terrace in a second region and confirm consistent geometry and tags across queries, parcel data and XML.

### Closer comparison

`#seed=Survey-3b7783a1&x=4279181.77&y=-10735291.03&z=19`

[OpenMapTiles · Rows of terraced homes in York](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.88/53.95005/-1.09445)
