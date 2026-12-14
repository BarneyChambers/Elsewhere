# Survey 14 findings

These observations record the [original ten locations](README.md) and the [generator revision](https://github.com/BarneyChambers/Elsewhere/tree/20088c9ce776bdbc4850c0acdb6df419295c7dc6) used to inspect them. The matched OpenMapTiles views give real-world context for each observation. The measurements come from Elsewhere.

## 1 · bug · Exclude open sea from the public atlas glacier cover

**Polar land cover** · [Survey 14 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/01-world.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/20088c9ce776bdbc4850c0acdb6df419295c7dc6)

### What happens

The public query can return natural=glacier and water=sea over the same open sea. The display paints water correctly and the clipped extract correctly keeps only the sea. Game consumers selecting by cover can get contradictory answers.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 14 used commit `20088c9`, bundle `ed82581aeade`, and 3874.087 metres per map pixel.

`#seed=Survey-5a3c394a&x=-17405830&y=-22685052&z=4.69`

Inspect `#seed=Survey-5a3c394a&x=-16312668&y=-22073213&z=4.69`.

In the z4 viewport query, 188 of 370 glacier outer-ring centroids lie inside both the glacier and sea after excluding holes, with terrainAt reporting ocean. At [-16312668.348,-22073212.806] query a 50 km half-width square. Inspect cover/20000/-26/-35/glacier/1 and sea/20000/-26/-35/0. Only the latter covers this point in the z4 extract.

### Comparison

[OpenMapTiles · Barents Sea and northern Scandinavia](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#2.62/72.3/24.4). The generated islands are surrounded by dense sea borders, ice and tundra belts. The Barents Sea preview distinguishes mainland Scandinavia, the Greenland coast and separate island groups. The generated water looks continuous, but part of the raw vector cover underneath it describes glacial terrain.

### Proposed change

Apply the same water precedence to the public land-cover geometry, while retaining the efficient opaque display path.

### Acceptance checks

- Agree at the example and repeat across a second polar shore.
- Preserve ice-covered land, island holes and deterministic crops.
- Measure atlas query time and avoid unnecessary clipping in the display worker.

### Where to look

[src/terrain.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/terrain.js) · [src/world.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/world.js) · [src/habitat.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/habitat.js)

## 2 · bug · Give unrelated motorway corridors distinct references within a region

**Motorway route numbering** · [Survey 14 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/02-biome.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/20088c9ce776bdbc4850c0acdb6df419295c7dc6)

### What happens

Both A82 and A56 identify multiple disconnected motorways in a single regional view. The repeated codes belong to different city pairs, apart from the normal repetition on ramps and continuations.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 14 used commit `20088c9`, bundle `ed82581aeade`, and 182.233 metres per map pixel.

`#seed=Survey-30e5e8e6&x=-47318&y=-159873&z=9.1`

Inspect `#seed=Survey-30e5e8e6&x=-32655&y=-230467&z=10`.

Query the original z9 frame, ignore motorway_link, then group by ref. A82 belongs to p0/-1/-4~p0/0/-3 (75.83 km) and p0/1/-2~p0/2/-2 (82.01 km). Their nearest ends are about 53 km apart. A56 also belongs to distinct city pairs p0/-2/-3~p0/-3/-4 and p0/0/-2~p0/0/-3.

### Comparison

[OpenMapTiles · Northern Tunisia and the Medjerda Valley](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#8.43/36.65/9.2). The Tunisian preview shows an east–west corridor along the river valley and branches around Tunis. The broad grassland frame has several separate motorways across the same language region. Two unrelated motorways carry A82.

### Proposed change

Allocate numbers deterministically to continuous routes and keep a small neighbourhood clear of unrelated uses of the same reference.

### Acceptance checks

- Separate both pairs and check another regional network.
- Preserve a route number across ramps, bridges and clipped geometry.
- Check old and fresh windows in different query orders and confirm exported refs.

### Where to look

[src/network.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/network.js) · [src/express.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/express.js) · [src/languages.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/languages.js)

## 3 · enhancement · Distinguish industrial waterfronts that use the sea from ordinary inland estates

**Harbour industry** · [Survey 14 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/03-metro.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/20088c9ce776bdbc4850c0acdb6df419295c7dc6)

### What happens

The bay urban model generates extensive warehouses beside water with no local distinction between inland and marine industry. Only suitable sites should have dedicated marine infrastructure.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 14 used commit `20088c9`, bundle `ed82581aeade`, and 32.664 metres per map pixel.

`#seed=Survey-d4365750&x=-209849&y=202994&z=11.58`

Inspect `#seed=Survey-d4365750&x=-222649&y=208460&z=16`.

From x=-229849 to -189849 at 400 m intervals, walk north from y=214494 to the first dry 32 m step. Of 99 shore transects, 65 meet some industrial use within the first 600 m. Near [-222649,208460] a z18 square of 350 m half-width has 41 warehouses and 77 industrial buildings but no mapped man-made shore feature, marina or ferry terminal.

### Comparison

[OpenMapTiles · Brighton and the Sussex coast](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#10.56/50.848/-0.19). Eastby and Brighton both spread along a broad south-facing waterfront. The Brighton view has a linear coastal road and rail route, a sheltered harbour and distinct neighbouring settlements. Eastby has a long band of industrial land with little indication of which sites use the sea.

### Proposed change

Choose occasional viable working waterfronts by sheltered water, industrial access and sufficient frontage. Model quay edges and loading access with a separate identity from leisure marinas.

### Acceptance checks

- Demonstrate a connected working site on a suitable reach and a control left as a beach.
- Keep houses, public promenades and deep-water access clear.
- Preserve water geometry, restrict working vehicle access and verify exported features.

### Where to look

[src/metro.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/metro.js) · [src/coast.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/coast.js) · [src/blocks.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/blocks.js)

## 4 · enhancement · Use local route classes for village approaches in Hindi regions

**Village road hierarchy** · [Survey 14 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/04-village.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/20088c9ce776bdbc4850c0acdb6df419295c7dc6)

### What happens

The large yellow route and three small white village routes all carry NH shields. The village-to-village links are structurally different from urban connectors addressed earlier.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 14 used commit `20088c9`, bundle `ed82581aeade`, and 3.604 metres per map pixel.

`#seed=Survey-d0b1ae84&x=-2264753&y=-18080719&z=14.76`

Inspect `#seed=Survey-d0b1ae84&x=-2265164&y=-18081102&z=15.6`.

Inspect the three tertiary roads joining village cells p2/-542/-4325, p2/-542/-4326 and their neighbours. NH 317, NH 741 and NH 749 are tertiary. The entire NH 317 journey from village centre to village centre is about 1.48 km including its slower approaches. Nearby NH 2 is the larger through road.

### Comparison

[OpenMapTiles · Village crossroads near Ujjain](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.28/23.2106/75.9079). The Ujjain–Makshi highway has a district road shield while the small approaches at Tajpur and Bhainsoda remain visually subordinate. Three tertiary village roads in the generated frame have national shields, just like the larger NH 2.

### Proposed change

Choose a regional numbering hierarchy for actual rural link types. Reserve national designations for continuous suitable corridors and use a local designation or street name on minor village links.

### Acceptance checks

- Remove the three inappropriate national shields while preserving their routes and names.
- Check ordinary roads and real through corridors in another Hindi district.
- Keep the same ref in signs, export, roads-only queries and cropped views.

### Where to look

[src/network.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/network.js) · [src/languages.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/languages.js) · [src/render.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/render.js)

## 5 · bug · Reserve a safe waiting area beside a side-street mouth

**Bus stop placement** · [Survey 14 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/05-town.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/20088c9ce776bdbc4850c0acdb6df419295c7dc6)

### What happens

A bus platform clears its own lane but sits in the neighbouring residential street reservation. The short platform approach needs clearance too.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 14 used commit `20088c9`, bundle `ed82581aeade`, and 2.143 metres per map pixel.

`#seed=Survey-c2bc4733&x=616492&y=7014854&z=15.51`

Inspect `#seed=Survey-c2bc4733&x=615750.098&y=7015453.346&z=19`.

Inspect stop/615750098,7015453346 at [615750.098,7015453.346]. The stop lies 5.35 m from its host, Corso di Fontana del Pozzo, but just 3.131 m from p1/39/447/b4ne5f3~a/s, Via degli Ulivi, which has a 4.15 m right of way. The point is inside that band by about 1.02 m.

### Comparison

[OpenMapTiles · San Giorgio di Piano, Emilia-Romagna](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.67/44.65/11.374). San Giorgio di Piano has a compact group of small streets and junctions between open fields and the railway. Valle del Bosco shows comparable housing and local stops. A bus waiting point beside a side road overlaps the space the generator itself reserves for vehicles.

### Proposed change

Check the full platform and pedestrian approach against adjacent corner reservations and move both along the host pavement where necessary.

### Acceptance checks

- Clear the side street and preserve an accessible walk to the host pavement.
- Recheck the ten other platforms in the frame and an unrelated town.
- Verify stable IDs, cropped geometry and one exported platform.

### Where to look

[src/detail.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/detail.js) · [src/blocks.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/blocks.js)

## 6 · bug · Differentiate identically named churches on one seafront

**Place names and search** · [Survey 14 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/06-coast.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/20088c9ce776bdbc4850c0acdb6df419295c7dc6)

### What happens

Searching for Chiesa di Poggio di Sotto returns two independent churches with identical names about 745 m apart. The two entries have distinct buildings, entrances and service paths.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 14 used commit `20088c9`, bundle `ed82581aeade`, and 2.789 metres per map pixel.

`#seed=Survey-adca1a3a&x=291184&y=-75237&z=15.13`

Inspect `#seed=Survey-adca1a3a&x=290600&y=-74822&z=15.6`.

Run nearby([290600,-74822], "Chiesa di Poggio di Sotto", {radius:1100}). The results are cape/2/b2f2mz4~aa/main and cape/2/b7jhy4j~abaaa/main. The matching doors are at [290237.726,-74724.534] and [290952.515,-74910.585]. Their building centroids are 744.56 m apart.

### Comparison

[OpenMapTiles · Cattolica marina, Adriatic coast](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.3/43.968/12.757). Cattolica and Gabicce Mare share a long beach and a marina mouth. Collina della Torre has a similar seafront and protected marina. Two churches west of its centre share exactly the same local name and type despite being at distinct addresses.

### Proposed change

Use distinct local dedications or neighbourhood qualifiers for nearby worship sites. Keep each site tied to its real building and preserve its religion and architecture.

### Acceptance checks

- Show two distinct names on the same two sites.
- Match search, inspector, map labels and export across cropped queries.
- Verify another region and allow authentic repeated dedications in distant towns.

### Where to look

[src/blocks.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/blocks.js) · [src/names.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/names.js) · [src/search.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/search.js)

## 7 · bug · Route underground station search results to the surface entrance

**Underground station access** · [Survey 14 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/07-station.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/20088c9ce776bdbc4850c0acdb6df419295c7dc6)

### What happens

Campo della Valle shares an anchor with the suburb. Nearby search uses the M6 track point instead of the signed surface entrance. The visible entrance itself is separated from its pavement.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 14 used commit `20088c9`, bundle `ed82581aeade`, and 1.624 metres per map pixel.

`#seed=Survey-9845da68&x=9596&y=-8898&z=15.91`

Inspect `#seed=Survey-9845da68&x=9519.599&y=-8912.404&z=18.5`.

The entrance p0/0/0/metro/transit5.0/stop90/entrance is 22.599 m from the station at [9498.153,-8919.532]. A 10 m subway search from the entrance returns nothing. A walk from the station coordinate to the entrance with maxSnap 0.1 m and a 1.4 km buffer fails. Relaxing to 60 m leaves a 1.02 m final gap. The original screen shows only the suburb name at that position.

### Comparison

[OpenMapTiles · Porta Romana district, Milan](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.05/45.4512/9.2023). The Porta Romana district shows dense approach streets and a named Crocetta M3 station. At Campo della Valle, a district label occupies the entire station position at this zoom. Journey tests point to the underground station coordinate instead of the surface entrance.

### Proposed change

Add a public approach from the entrance to its actual pavement. Use that entrance as the passenger search point and preserve the station and district as separate features.

### Acceptance checks

- Find the station from a 10 m search and walk to its entrance with centimetre tolerance.
- Keep the original track point underground and retain all stable IDs and one search result.
- Verify clear station symbols at district collisions and another metro with surface trains.

### Where to look

[src/detail.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/detail.js) · [src/world.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/world.js) · [src/search.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/search.js) · [src/path.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/path.js) · [src/render.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/render.js)

## 8 · enhancement · Give an observation tower an actual viewing level and public arrival point

**Observation towers** · [Survey 14 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/08-ward.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/20088c9ce776bdbc4850c0acdb6df419295c7dc6)

### What happens

Aussichtsturm Eberburg has a 394 m named viewpoint and a walkable plaza. A visit currently ends at the ground-level path crossing. A game cannot distinguish a pedestrian crossing the plaza from one reaching the observation deck.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 14 used commit `20088c9`, bundle `ed82581aeade`, and 0.747 metres per map pixel.

`#seed=Survey-ad0c9d70&x=-58760&y=288494&z=17.03`

Inspect `#seed=Survey-ad0c9d70&x=-58918.694&y=288676.424&z=18`.

At z19 query a 240 m half-width square. The 165 tower features include four separate stone columns and public walks but no explicit entrance, elevator, steps or level. The nearby observation_tower point lies directly on both path/66 and path/67.

### Comparison

[OpenMapTiles · Berlin Mitte, Alexanderplatz](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.96/52.522/13.4107). The Berlin preview shows paths, attractions and interchange points around the television tower. Eberburg has a formal observation tower plaza, pools and four stone supports. Its open ground can be crossed but the elevated viewing experience has no separate destination.

### Proposed change

Add a supported entrance and a distinct viewing level for visitable towers. Record any actual vertical access without connecting overlapping layers simply because they share x and y.

### Acceptance checks

- Retain all four supports and uninterrupted public plaza walks.
- Distinguish the deck elevation from total tower height and give visitors an accessible ground arrival.
- Verify a second tower and keep vehicle routing and passive landmarks unchanged.

### Where to look

[src/landmarks.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/landmarks.js) · [src/search.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/search.js) · [src/path.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/path.js)

## 9 · bug · Use the public frontage for visits to a private official residence

**Pedestrian destinations** · [Survey 14 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/09-landmark.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/20088c9ce776bdbc4850c0acdb6df419295c7dc6)

### What happens

Walking to the actual nearby residence result from the public end of its driveway sends the player around to the back of the property. The final point is 292.25 m from the gate. Both official doors are private.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 14 used commit `20088c9`, bundle `ed82581aeade`, and 1.028 metres per map pixel.

`#seed=Survey-1a9d7786&x=-900&y=2281&z=16.57`

Inspect `#seed=Survey-1a9d7786&x=-655.66&y=2237.758&z=18`.

Origin [-641.486603,2225.794138] is 18.55 m outside the gate. nearby(origin,"residence",{radius:510}) returns 本丘公邸 at [-764.718,2329.813]. With default walk snapping this requires 683.49 m and ends around [-893.109,2408.142]. The true main door at [-747.104,2314.946] differs from the search result, and its strict public walk is correctly restricted.

### Comparison

[OpenMapTiles · Tokyo, Akasaka State Guest House](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.92/35.6799/139.7283). Both official residences include formal grounds and a dedicated approach. At Akasaka the arrival court is distinct from the garden behind it. In the generated site a route to the search match ends on a side street behind the compound.

### Proposed change

Retain centre and both private doors for inspection. Provide a separate public arrival on the entrance-side pavement for navigation to a restricted attraction.

### Acceptance checks

- Resolve the search journey to the correct street beside the drive without crossing the private gate.
- Retain accurate access tags and exclude both internal walks from through traffic.
- Check a second restricted residence and an unrestricted garden landmark.

### Where to look

[src/landmarks.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/landmarks.js) · [src/search.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/search.js) · [src/path.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/path.js)

## 10 · bug · Resolve near-coincident signal controls on Avenida del Olmo

**Traffic signals** · [Survey 14 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/10-street.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/14/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/20088c9ce776bdbc4850c0acdb6df419295c7dc6)

### What happens

Two traffic signals govern side arms only 5.34 m apart on the same primary road. The short offset is physically smaller than the combined side street reservations.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 14 used commit `20088c9`, bundle `ed82581aeade`, and 0.707 metres per map pixel.

`#seed=Survey-6e0e91da&x=10614409&y=1228375&z=17.11`

Inspect `#seed=Survey-6e0e91da&x=10614697&y=1228601&z=19`.

Inspect light/212293889,24572015 at [10614694.4715,1228600.7266] and light/212293996,24572024 at [10614699.7950,1228601.2016]. Both lie on p0/199/23~p1/677/78:0/limit/0. The adjacent arms are Calle de Pinar Seco and Avenida de los Olivos.

### Comparison

[OpenMapTiles · Madrid, Plaza de Manuel Becerra](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#16.36/40.42803/-3.66854). The Manuel Becerra junction has an island, channelled turning lanes and a distinct approach for each street. At Cerro Blanco, two adjoining arms enter one road only a few metres apart and the model assigns separate signal controls.

### Proposed change

Recognise closely spaced opposing arms as a single controlled junction where safe. Preserve real separated carriageways and legitimate staggered junctions.

### Acceptance checks

- Keep both approaches reachable and apply a single consistent control at the example.
- Check split carriageways, distinct junctions and a second city.
- Confirm generated signal nodes, map symbols and XML agree across adjacent crops.

### Where to look

[src/detail.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/detail.js) · [src/city.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/city.js) · [src/topology.js](https://github.com/BarneyChambers/Elsewhere/blob/20088c9ce776bdbc4850c0acdb6df419295c7dc6/src/topology.js)
