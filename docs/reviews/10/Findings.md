# Survey 10 findings

These observations record the original sample. See the [review log](README.md) for later changes and replays.

## 1 · enhancement · Vary neighbouring country names without repeating a fixed sequence

**Regional identity** · [Survey 10 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/01-world.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/e0683384041fdec9643e68779de0bc2a40d2b679) · [The Adriatic and central Mediterranean](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#4.55/42.52/16.15)

### What happens

Lindenia sits next to Lindenshire. Arvenvale and Arvenmere, then Orvenmark and Orvenia, repeat the effect. A related pair could be an interesting historical clue. Three pairs on this screen make the global naming rule visible.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-33c86510&x=-5196054&y=-521121&z=5.34`

Of the 13 country points in this window 11 use English names. Six of the 11 share a stem with another country in the view. Inspect `countryName` in `src/country-names.js`. The 16 stems and eight endings use an index based on `5 * i + j`. Moving one cell east and five north gives the identical slot for every subdivision in a language. The capital called Goldbrook and a more distant city called Goldbrook have different IDs and can coexist.

### Comparison

The Mediterranean comparison has a mixture of related and distinct names. Look at the legibility of neighbouring national labels across several countries. Occasionally related names are plausible.

### Proposed change

Break the short translation period while retaining local language cohesion and rare plausible relatives. Keep country, capital, province and city IDs independent from the chosen spelling. Avoid changing names in response to zoom, panning or the other countries currently loaded.

### Acceptance checks

Compare this camera with at least 30 separate regions. Count exact repeats and repeated stems across neighbouring countries. Keep the existing local uniqueness tests for all 16 languages, and verify search and inspector agree with the country label after cache eviction.

### Closer comparison

[Inspect this part of the generated map](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/neighbour-names.webp)

`#seed=Survey-33c86510&x=-4519300&y=-305000&z=5.95`

[OpenMapTiles · Austria and the western Balkans](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#5.06/46.39/16.42)

## 2 · enhancement · Use soil and available water when a dry city gives way to open land

**Climate and farming** · [Survey 10 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/02-biome.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/e0683384041fdec9643e68779de0bc2a40d2b679) · [Wuwei and the Hexi Corridor](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#8.6/37.83/102.67)

### What happens

The wide view shows desert around 山海. Zoom to the edge of the city and multiple bright green parcels appear where the open country cannot sustain the same crop.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-5be1e0a0&x=-274374&y=717335&z=9.29`

Inspect a query at zoom 13 centred on X −262477 Y 686246 with a half-width of 5,500 m. It returns 217 meadow parcels. The centres of 69 are in desert. At 19 centres the fertility score is below 0.01 and `watercourseAt` finds no nearby channel. These parcels cover about 0.329 km². The 30,042 m² site `p0/-5/13/balfqb8~aab/use` has moisture 0.225 and fertility below 0.001.

### Comparison

Wuwei and the Hexi Corridor illustrate why water matters in dry regions. The comparison is qualitative. An irrigated oasis can be productive. The issue is assuming meadow on an abandoned edge with no such evidence.

### Proposed change

Use the habitat and water context that governs fields to resolve low-demand land left by the urban planner. Allow natural cover, scrub or bare ground. Give a cultivated exception an actual source of suitable land or irrigation. Preserve public parks and grounds deliberately maintained in towns.

### Acceptance checks

Test the highlighted parcels and a second arid city. Compare fertile and riparian controls. Check the transition in the query, display and exports. The fix must leave the same streets and occupied homes in place.

### Closer comparison

[Inspect this part of the generated map](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/dry-meadow.webp)

`#seed=Survey-5be1e0a0&x=-261269&y=684849&z=15.11`

[OpenMapTiles · Dry margin of Wuwei](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.41/37.966/102.642)

## 3 · bug · Resolve overlapping agricultural and built land in the game query

**Land use and export** · [Survey 10 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/03-metro.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/e0683384041fdec9643e68779de0bc2a40d2b679) · [Lahore metropolitan district](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#11.43/31.507/74.343)

### What happens

A game checking what occupies a building site gets both a farm field and an urban lot. The imagery masks the conflict and an export resolves it. Runtime land-use decisions still see the earlier fields.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-e49fe6ab&x=-48076&y=273739&z=12.01`

At the original camera centre use `centerBox([-48076, 273739], 810)` and `world.query(bounds, 16)`. Count building centroids inside agricultural field polygons, excluding holes. Of 3,983 buildings, 1,733 have centres inside these fields. For example `bay/ward/2e~babaaaa/lot1-0` sits in `field/-53/304abb`. The same check on `extract(world, bounds)` finds zero of 3,985 clipped buildings. Cropping changes the set at the edges.

### Comparison

The comparison around Lahore shows a continuous built area with agricultural land outside it. The reported conflict is in the game geometry. The screenshot alone cannot reveal which cover a simulation will select.

### Proposed change

Reuse the existing export precedence and actual occupied ground to supply consistent agricultural areas to the game. Preserve real allotments, parks, farmyards and open spaces. Keep full-object identity independent of which chunk first requests a field. Avoid clipping against just the visible rectangle.

### Acceptance checks

Check these centroids in full, panned and adjacent chunk queries and compare with exports. Include an inland metro and a small village with real fields on the edge. Verify no fields disappear on empty land and benchmark the additional geometry work.

### Closer comparison

[Inspect this part of the generated map](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/land-overlap.webp)

`#seed=Survey-e49fe6ab&x=-47569&y=273206&z=16.52`

[OpenMapTiles · Mixed-use blocks in Lahore](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.94/31.521/74.338)

## 4 · enhancement · Connect warehouse loading areas to the road in Várzea da Cruz

**Freight access** · [Survey 10 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/04-village.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/e0683384041fdec9643e68779de0bc2a40d2b679) · [Monte do Trigo and the Alentejo fields](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#13.71/38.396/-7.721)

### What happens

The village is a small industrial stop on several regional roads. At street scale there are warehouses whose doors have no generated approach for freight. A nearby line alone does not show that a delivery can reach the building.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-c454e2df&x=-7929501&y=-14270741&z=14.41`

Query at zoom 18 within 400 m of X −7928965 Y −14271027. Fourteen buildings are industrial or warehouse. Only ten have a service approach, one has only a footway and three lack a generated access line. The 1,663 m² `p2/-1897/-3414/b1y1xu6n~aa/lot6-0` and 1,154 m² `…/lot9-0` have doors but no approach. Their centres are about 34 m and 42 m from a vehicle road respectively.

### Comparison

The Portuguese control shows grouped agricultural buildings and the access road serving their common yard. The public preview leaves the individual doors unspecified.

### Proposed change

Reserve a suitable delivery side when fitting industrial lots. Reuse an existing shared yard if one is reachable or connect a private service drive. Reject a proposed path through another building, railway, canal or wet ground. Keep the site closed to ordinary through traffic.

### Acceptance checks

Check both warehouses, a second settlement and a large urban factory. Show an approach physically joined to the correct driveway and road, account for any inaccessible structures, preserve existing IDs and verify a public route cannot cut through a private yard.

### Closer comparison

[Inspect this part of the generated map](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/depot-drive.webp)

`#seed=Survey-c454e2df&x=-7929132&y=-14271071&z=16.96`

[OpenMapTiles · Outlying barns near Monte do Trigo](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#16.26/38.385/-7.7373)

## 5 · enhancement · Slow regional roads through built-up town centres

**Road hierarchy** · [Survey 10 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/05-town.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/e0683384041fdec9643e68779de0bc2a40d2b679) · [Lovozero on the Kola Peninsula](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#11.86/68.005/35.017)

### What happens

The same through road has the same rural speed setting on an open stretch and among traffic lights and bus stops in Краснополь. A driving game cannot distinguish the town transition from the rural approach using the current speed data.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-68203dcd&x=-7500051&y=-21898367&z=13.63`

Query zoom 17 within 1,600 m of X −7500540 Y −21899421. Р-206 has three traffic signals and two bus stops within 13 m of the urban section. Р-311 has two signals. Both routes remain at `maxspeed=80` through the town. Other local tertiary streets here have values of 50 or 60.

### Comparison

The Lovozero comparison shows how the regional approach leads into local streets. The image supplies the setting only. There is no claim about the speed limit in the reference town.

### Proposed change

Divide the corridor at stable settlement transitions. Use street access, development, crossings and class to distinguish a through street from a protected bypass. Preserve route numbers, nominal country speeds in open land and connectivity. Use the effective speed in the route time model.

### Acceptance checks

Verify open and built sections of the same route, both approaches and a bypass in a different region. Check stable children in adjoining chunks and OSM XML, no new junction across a bridge, unaltered direction restrictions and plausible travel times.

### Closer comparison

[Inspect this part of the generated map](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/town-speeds.webp)

`#seed=Survey-68203dcd&x=-7500595&y=-21899198&z=15.86`

[OpenMapTiles · Main street and homes in Apatity](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.12/67.569/33.408)

## 6 · bug · Distinguish passenger ferry services from unserved harbour piers

**Water transport** · [Survey 10 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/06-coast.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/e0683384041fdec9643e68779de0bc2a40d2b679) · [Fatsa and Bolaman on the Black Sea](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.22/41.027/37.584)

### What happens

Walking from the Çayçeşme railway station to the ferry terminal works. There is no onward passenger route. The regional search never considers this class of port for service, even when the pier and its navigable channel have been built.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-7d38b4d2&x=242244&y=-111603&z=12.98`

The station to `cape/2/waterfront/ferry` walk measures about 881 m, ending exactly at the terminal. Zooms 13 and 16 return a terminal but no `route=ferry` through its window. `cape/2` and `cape/5` are both tier 1 ports. Their shore anchors are 9.58 km apart. `World.query` passes a tier 0 list to `passengerFerries`. Even with both ports included the direct crossing here cuts the headland and is rejected.

### Comparison

The Black Sea coast illustrates how nearby towns can lie on different faces of a headland. A road may link them when water cannot. A route must not be invented across land.

### Proposed change

Consider nearby eligible smaller terminals where a service is feasible. Keep the dry-land veto. If there is no permitted crossing, distinguish a landing stage or inactive terminal from an active service in search, inspection and trip planning. Preserve the existing harbour walk and infrastructure.

### Acceptance checks

Verify this terminal and a working ferry elsewhere. Any new route must actually meet both berths with tested wet geometry. Check service status from both ends, query crops and exported tags. Do not sell the walking leg as a complete ferry journey.

### Closer comparison

[Inspect this part of the generated map](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/ferry-status.webp)

`#seed=Survey-7d38b4d2&x=242491&y=-111564&z=15.38`

[OpenMapTiles · Port and waterfront in Sinop](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.6/42.024/35.148)

## 7 · enhancement · Give apartment wings behind shared courtyards a street address

**Buildings** · [Survey 10 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/07-station.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/e0683384041fdec9643e68779de0bc2a40d2b679)

### What happens

Three apartment wings have a public route to a real door, yet their addresses are blank. A player can walk to the building but cannot tell another player where to deliver an item.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 10 used commit `e068338`, bundle `94caa7cc39d1`, and 0.779 metres per map pixel.

`#seed=Survey-318abb3a&x=7398&y=1356&z=16.97`

At zoom 18 query the frame with 350 m of padding. Keep apartments whose polygon centroid falls in the unpadded frame. Of 218 buildings, 215 have numbers. The three exceptions are all /court/wing buildings, the only such wings in the sample. Inspect p0/0/0/ward/3m~baaaababab/court/wing at its door [7066.064, 1531.906]. The 81.127 m paved walk starts at [6988.267, 1542.234] on Mühleckweg. The two other residential wings take 83.18 m and 65.63 m to reach from Mühleckweg and Rathausweg. All three walking routes already work with a 15 cm snap.

### Comparison

[OpenMapTiles · Hamburg Eimsbüttel around the Osterstraße U-Bahn stop](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.86/53.57633/9.95125) shows inner buildings and landscaped spaces reached from named streets through narrow passages. The comparison concerns physical layout. The address gap is confirmed in Elsewhere data.

### Proposed change

Assign the city and the street at the actual mouth of the courtyard walk. Derive a local number or suffix distinct from existing frontage addresses without shifting the street numbering. Leave the shared garden and walk available to pedestrians.

### Acceptance checks

- Give all three wings complete, unique addresses while keeping the 215 existing addresses unchanged.
- Verify the reported walk and both comparison walks still reach the door. Test another city and a court without a rear building.
- Check overlapping queries, a cropped XML export and GeoJSON for the same building coordinates and address.

### Closer comparison

[Inspect this part of the generated map](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/rear-address.webp)

`#seed=Survey-318abb3a&x=7020&y=1464&z=18.4`

[OpenMapTiles · Rear courtyard buildings on Osterstraße in Hamburg](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.29/53.57622/9.94967)

## 8 · bug · Keep local street junctions on the banks of the river in शांतिपुरी

**Roads** · [Survey 10 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/08-ward.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/e0683384041fdec9643e68779de0bc2a40d2b679)

### What happens

A residential street runs lengthwise inside the channel, entirely on a bridge connecting two other bridges. A side street reaches it in the river without a deck of its own. It originates in a local subdivision. The earlier issue #107 concerned an inter-district connector.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 10 used commit `e068338`, bundle `94caa7cc39d1`, and 1.366 metres per map pixel.

`#seed=Survey-b3a127f4&x=-126330&y=277757&z=16.16`

Query zoom 18 with at least 180 m padding. Along bay/ward/2c~bbbababaab/s/bridge/0 from [−126047.761, 277964.163] to [−126037.368, 278058.328], all 95 integer-metre samples are inside river/9/15/banks. Both ends meet transverse bridge decks at layer 1. At [−126039.591, 278038.188], the unbridged bay/ward/2c~bbbababaaba/s ends 7.34 m inside the bank polygon, meeting that bridge at layer 0. A second parallel road, bay/ward/2c~bbbbaabaa/s/bridge/0, has 92 of 99 integer-metre samples inside the water.

### Comparison

[OpenMapTiles · Chowk and the Gomti in Lucknow](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.64/26.8668/80.9163) shows the distinction between streets that run beside the river and those crossing between banks. The ground-level road ending in the active channel is the critical defect.

### Proposed change

Check the proposed local cuts against the riverbanks before they become building frontage. Shift or consolidate along-channel streets onto dry land and carry their side streets to a legal junction. Keep direct cross-river links with approaches on both banks.

### Acceptance checks

- Require the reported ground-level road to end on dry land with a connected street. Eliminate the two long residential bridge chains inside the river.
- Keep legitimate cross-river travel, building clearance and existing routing for unaffected streets. Check a second river city.
- Verify road IDs, bridge layers and intersections in a narrow crop, the walk and drive graphs and XML.

### Closer comparison

[Inspect this part of the generated map](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/channel-street.webp)

`#seed=Survey-b3a127f4&x=-126035&y=278014&z=18.45`

[OpenMapTiles · Narrow canal crossings at the Oudezijds Achterburgwal in Amsterdam](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.38/52.3713/4.8976)

## 9 · bug · Join places of worship to the final point of their public walk

**Buildings** · [Survey 10 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/09-landmark.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/e0683384041fdec9643e68779de0bc2a40d2b679)

### What happens

The paths to all five temples in this frame touch the middle of a building wall without an entrance or shared wall node. The nearby schools already have a tagged entrance on the wall.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 10 used commit `e068338`, bundle `94caa7cc39d1`, and 1.591 metres per map pixel.

`#seed=Survey-7059788e&x=-28707&y=289360&z=15.94`

In the zoom 18 query select amenity=place_of_worship buildings whose centroid is in frame. Open bay/ward/7x~babbaaabb/main at कृष्णखेड़ा मंदिर. The paved walk ends at [−28881.695, 289193.698] after 25.27 m. That point lies on a wall, but the nearest wall vertex is 15.5 m away. The four other temples have walks between 21.49 and 28.12 m and the same 15.5 m vertex gap. None of the five sites has an entrance point. All four school buildings in the same frame share the end of their walk with a door and a wall vertex.

### Comparison

[OpenMapTiles · Qutb Minar and Mehrauli in Delhi](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.4/28.5245/77.1855) has paths reaching the edges of distinct religious structures. The comparison is about legible public access, while the missing shared node is a measured topology defect in Elsewhere.

### Proposed change

Insert the actual end of the public walk in the worship building outline. Give it a main entrance tag and use a single node for the entrance, wall and path in the XML. Respect restricted buildings and sites that have no usable frontage.

### Acceptance checks

- Check all five temple doors and a different regional or religious building type.
- Require a public walking route to each new entrance and exactly one shared XML node in both a full and clipped extract.
- Keep the footprint area, existing wall corners, rear parking and the school control unchanged.

### Closer comparison

[Inspect this part of the generated map](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/temple-door.webp)

`#seed=Survey-7059788e&x=-28880&y=289192&z=19`

[OpenMapTiles · Brihadishvara temple entrance in Thanjavur](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#18.62/10.78273/79.13274)

## 10 · enhancement · Consider school entrances when siting pedestrian crossings on local shopping streets

**Roads** · [Survey 10 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/10-street.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/e0683384041fdec9643e68779de0bc2a40d2b679)

### What happens

The school opens onto a busy mixed-use block. Its path meets the centre of a local road and the whole street frame contains zero mapped crossings. Only major roads qualify for the current zebra placement logic.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 10 used commit `e068338`, bundle `94caa7cc39d1`, and 0.493 metres per map pixel.

`#seed=Survey-42b6922a&x=-15859786&y=21367028&z=17.63`

At zoom 18 the 631 m × 372 m frame contains 69 business points, including twelve on 东南街 and eight on 明城巷. There is no highway=crossing point or footway=crossing link. Follow p0/-297/400/br0yqz7~bbaaaaa/walk0 to [−15859856.842, 21367154.796] on 福川路. This residential street has a 30 km/h limit. The closest crossing or signal in a query padded by 180 m is a traffic light 237.16 m away. In src/detail.js, streetDetails only proposes crossings on a major road.

### Comparison

[OpenMapTiles · Wenhua East Road and Yuhuangge North Street in Yinchuan](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#16.92/38.4664/106.2795) shows a hierarchy of local lanes and through streets around a one-way junction. The demo has sparse building and pedestrian detail here. This proposal concerns the synthetic school. A second control in Hamburg shows crossings near a playground and shops.

### Proposed change

Use the school gate as a candidate for a short marked crossing or traffic-calming treatment on a suitable local street. Check sight lines, junction spacing, driveways, buildings, traffic class and nearby existing crossings. Keep a winding lane or blocked site unchanged if there is no safe fit.

### Acceptance checks

- For this entrance, provide a plausible marked crossing or a short traffic-calmed crossing with a real walk connection.
- Verify an unobstructed second school, a constrained location where no crossing fits, and a quiet block without a school.
- Check that the marking remains clear of junctions, uses the same point as the road in XML and survives overlapping queries.

### Closer comparison

[Inspect this part of the generated map](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/10/school-crossing.webp)

`#seed=Survey-42b6922a&x=-15859857&y=21367155&z=18.41`

[OpenMapTiles · Playgrounds and pedestrian crossings by Osterstraße in Hamburg](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.3/53.5761/9.9529)
