# Survey 13 findings

These observations record the original sample. See the [review log](README.md) for later changes and replays.

## 1 · bug · Retain small islands under atlas city markers

**Coastlines and atlas labels** · [Survey 13 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/01-world.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/5b3dddac16ee09bc7cff4d54a9432a9e4cc80ad9)

### What happens

The coarse sea mask covers five city coordinates and four national anchors at eight distinct sites. All nine have dry detailed terrain. The country label collision code already looks for inland alternatives, so the count refers to geographic anchors. Fewer labels may reach the screen.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 13 used commit `5b3ddda`, bundle `9eb8c773e8fa`, and 4298.568 metres per map pixel.

`#seed=Survey-a1a93b9d&x=-21334454&y=-19903075&z=4.54`

Query the original map extent at z4. Test all 65 city and country points against the 332 sea polygons, subtracting their holes. सूर्यबस्ती (`p0/-403/-379`) lies 8.69 km inside the simplified sea. The national point for 华川 at [-21459336.095,-19714516.193] lies 9.43 km inside. Both are dry again at z7. Two of the cities still intersect the sea mask at z7.

### Comparison

[OpenMapTiles · Sea of Okhotsk, Sakhalin and the Kuril island chain](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#3.51/51.3/148.7). Small islands punctuate the long coast. Sakhalin and the Kurils also separate larger mainland areas. The generated coast loses small pieces of land at the scale of several settlement markers.

### Proposed change

Keep a small verified island or headland feature where coarse coastal sampling removes occupied dry land. Suppress unsupported marker detail when an island is too small to draw. Preserve real coordinates and country label alternatives.

### Acceptance checks

- Recheck all eight sites across z4–8 and overlapping views. Visible markers should have land beneath them.
- Preserve open water, genuine marine labels, settlement IDs and detailed coastlines.
- Verify a second island chain with no city and measure the wide-area query cost.

### Closer comparison

`#seed=Survey-a1a93b9d&x=-21514669.68&y=-20251334.13&z=7`

[Generated close-up](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/atlas-seat-shore.webp) · [OpenMapTiles · Kuril islands northeast of Hokkaido](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#6.16/44.273/146.131)

Compare how small patches of dry land persist inside a much wider marine boundary. Count land under anchors independently of which text labels win space.

## 2 · bug · Keep surface routes within drivable grades on short mountain slopes

**Mountain roads** · [Survey 13 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/02-biome.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/5b3dddac16ee09bc7cff4d54a9432a9e4cc80ad9)

### What happens

The N-297 surface road traverses a fall of almost 500 m in about 300 m. A second signed route has the same failure at a smaller scale. Both remain fully routable.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 13 used commit `5b3ddda`, bundle `9eb8c773e8fa`, and 188.659 metres per map pixel.

`#seed=Survey-76b9edeb&x=-415437&y=127999&z=9.05`

At z17 inspect `p0/-8/3~p1/-32/13:501` from [-498787,198615] to [-499081,198636]. Detailed terrain falls from 1825 to 1328 m. With a 2 m snap and 500 m buffer the 80 km/h road takes a single 300.34 m route. N-12 `p0/-6/3~p0/-8/3:836` climbs 3663 to 3881 m from [-417494,176715] to [-417708,176505] in 300.16 m. Neither stretch has a bridge, tunnel or mapped river.

### Comparison

[OpenMapTiles · Eastern Pyrenees across Andorra and the Spanish mountain reserves](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#8.26/42.576/1.572). Grey rock belts and peaks surround several signed highways. Across the Pyrenees the road network follows inhabited valleys through a patchwork of forest and exposed rock. Grade measurements come from the generated terrain.

### Proposed change

Validate the final road against the same short-scale profile used by the inspector. Reject steep local segments even when regional alignment averages look safe. Prefer valley detours, engineered grades and explicit structures where suitable.

### Acceptance checks

- Recheck both short spans and the entire affected passes in both travel directions.
- Preserve connected junctions, stable road identity, dry approaches and explicit structures.
- Verify a second range and a flat control across zoom and crop boundaries.

### Closer comparison

`#seed=Survey-76b9edeb&x=-498934&y=198625&z=15`

[Generated close-up](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/mountain-road-grade.webp) · [OpenMapTiles · Mountain road in the Valira valley, Andorra](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.21/42.5612/1.5817)

Compare the spacing and curvature of the bends in the wooded valley. Use the game’s own elevation samples for the grade test.

## 3 · bug · Avoid tautological Spanish district names and nearby place collisions

**Regional names** · [Survey 13 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/03-metro.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/5b3dddac16ee09bc7cff4d54a9432a9e4cc80ad9)

### What happens

The centre called Sol del Sol sits near Río del Río and Valle del Valle. The same name component can be selected as both the root and the modifier. Other independent settlements reuse complete names nearby.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 13 used commit `5b3ddda`, bundle `9eb8c773e8fa`, and 43.101 metres per map pixel.

`#seed=Survey-53ecd387&x=-11897&y=3828&z=11.18`

At z11 compare named places. Metro centres 2, 28 and 66 repeat the root as above. A fourth place is Sierra de la Sierra. Two Vista Nueva villages sit 16.20 km apart. A second Canta Seca reuses the city name 33.04 km away. Santa María occurs twice 29.65 km apart.

### Comparison

[OpenMapTiles · Western Madrid and the Manzanares river](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#10.43/40.414/-3.814). Distinct settlements border the green western margin of Canta Seca. The comparable western edge of Madrid separates the centre, river corridor and smaller named districts. Several of the generated Spanish compounds repeat a root within one name.

### Proposed change

Exclude repeated stems when composing names. Apply bounded, deterministic disambiguation to nearby unrelated places. Allow genuine parent and child associations as well as common names far apart.

### Acceptance checks

- Eliminate these four repeated compounds and disambiguate nearby unrelated duplicate names.
- Retain local grammar, accents, place IDs and any linked destination names.
- Confirm stable naming across adjacent views and another Spanish region.

### Closer comparison

`#seed=Survey-53ecd387&x=-18190.56&y=-1852.79&z=13`

[Generated close-up](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/spanish-place-roots.webp) · [OpenMapTiles · Aravaca on the western edge of Madrid](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.25/40.4567/-3.7823)

Check names on both sides of the built-up edge as several neighbouring centres enter the view.

## 4 · bug · Cut genuine farmland clearings out of the woodland layer

**Land cover and exports** · [Survey 13 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/04-village.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/5b3dddac16ee09bc7cff4d54a9432a9e4cc80ad9)

### What happens

Farm areas and continuous mixed woodland cover much of the same ground. The map draws a field over the wood but game queries and the vector export still contain both surfaces.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 13 used commit `5b3ddda`, bundle `9eb8c773e8fa`, and 5.774 metres per map pixel.

`#seed=Survey-eb6e8bb1&x=422515&y=18170922&z=14.08`

Intersect clipped z14 farmland, meadow and orchard rings with the union of wood and forest, including holes. Of 171 fields, 149 overlap by more than 1 m² and 35 overlap by more than 95%. The overlap totals 3.807 of 6.684 km². The z14 extract separately has 153 of 175 overlapping, covering 3.763 of 6.632 km². At [419319.264,18169192.703] both `cover/50/262/11355/wood/2` and the 90,769 m² meadow `field/466/20210aba` contain the point. The area hit test favours the smaller polygon.

### Comparison

[OpenMapTiles · São José dos Ausentes and its approach roads, Brazil](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#13.54/-28.747/-50.066). The grid of Portão da Mata sits between woodland, fields and a winding channel. São José dos Ausentes has a compact grid and branching approach roads with less mapped forest. The green-on-green overlap is easiest to verify in vector geometry.

### Proposed change

Resolve clearings consistently when generating the field and wood surfaces. Preserve woodland strips and holes, and exclude agriculture from unsuitable continuous forest.

### Acceptance checks

- The measured meadow and other cleared fields have unambiguous underlying land use.
- Compare area intersections in full queries, independent clips and OSM geometry.
- Keep nearby real woods, water, lanes and working farms intact and test a second wooded region.

### Closer comparison

`#seed=Survey-eb6e8bb1&x=419319.264&y=18169192.703&z=16`

[Generated close-up](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/field-wood-conflict.webp) · [OpenMapTiles · Field boundaries along the Bavarian foothills near Bad Tölz](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.07/47.743/11.508)

Follow the edge of a clearing into the forest. Woodland and open ground should be distinguishable in the feature geometry as well as the drawing.

## 5 · enhancement · Identify the mainline turnout where three services leave shared track

**Passenger rail** · [Survey 13 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/05-town.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/5b3dddac16ee09bc7cff4d54a9432a9e4cc80ad9)

### What happens

The station is served by a correctly shared 232.93 m stretch of track. Where three routes diverge, the graph has a bare junction with no switch feature for the game or export.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 13 used commit `5b3ddda`, bundle `9eb8c773e8fa`, and 8.338 metres per map pixel.

`#seed=Survey-f1e9cef3&x=11141786&y=3131333&z=13.55`

Extract a square of half-width 500 m around [11142601,3132610] at z18. Four mainline ways use the same XML node 111 in this extract. There are zero railway switch features in either the query or XML. The station at [11142368.361,3132603.515] and the platform about 5 m away are already separate.

### Comparison

[OpenMapTiles · Vyazma rail junction and town centre](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.39/55.203/34.294). Three lines fan out from a short shared approach at Берёзовск. Vyazma also has multiple rail branches beside the urban edge. The distinction between a shared stretch and the point where trains change tracks matters for game data.

### Proposed change

Identify actual at-grade branching points from the physical track network. Represent a turnout or spaced sequence of turnouts where warranted, with stable IDs on shared rail nodes.

### Acceptance checks

- Identify the divergence in detailed geometry and XML while preserving all three destinations and the shared track.
- Leave ordinary bends, grade-separated crossings, platform points and duplicate service memberships alone.
- Verify a simpler branch in another region and overlap a crop with the turnout.

### Closer comparison

`#seed=Survey-f1e9cef3&x=11142601.185&y=3132610.41&z=18`

[Generated close-up](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/rail-turnout.webp) · [OpenMapTiles · Western approach to Zürich Hauptbahnhof](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.08/47.3806/8.5296)

Inspect the diverging track geometry. The point of comparison is a shared approach followed by distinct tracks. Turnout tagging needs a separate graph check.

## 6 · bug · Retire a motor street fragment that is reachable only by foot

**Road access** · [Survey 13 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/06-coast.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/5b3dddac16ee09bc7cff4d54a9432a9e4cc80ad9)

### What happens

The shoreline leaves an isolated eight-metre strip of 红湖路 tagged as a normal 30 km/h asphalt residential street. A pedestrian link reaches it, but it has no car connection at either end.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 13 used commit `5b3ddda`, bundle `9eb8c773e8fa`, and 9.316 metres per map pixel.

`#seed=Survey-13f01103&x=-19913281&y=8887316&z=13.39`

Inspect `p0/-373/166/bt8c5zp~abaabbaaaa/s` from [-19912622.142,8886531.083] to [-19912621.939,8886523.152]. The nearest other through street is 62.07 m away. Route from the first point to [-19912679.186,8886334.36] and back with 0.05 m maximum snap and a 1.2 km buffer. Walking works both ways over 257.26 m. Neither drive route exists.

### Comparison

[OpenMapTiles · Magong harbour and the coastal grid of Penghu](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.91/23.5655/119.5705). Inlets cut into the streets of 江港 beside its marina. At Magong the road network follows the basin with ferry routes extending offshore. A lane fragment in the generated town remains accessible only on foot.

### Proposed change

After coast trimming, check actual vehicle connectivity of small fragments. Where there is only pedestrian access, preserve a suitable path and remove the unsupported vehicle classification. Avoid adding a road through the inlet.

### Acceptance checks

- The pedestrian connection remains walkable both ways and no isolated car segment is advertised.
- Check addresses, public access, export tags and vehicle snapping on both sides of the cut.
- Preserve separately connected islands and useful residential dead ends in a second harbour.

### Closer comparison

`#seed=Survey-13f01103&x=-19912622.142&y=8886531.083&z=18`

[Generated close-up](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/stranded-shore-road.webp) · [OpenMapTiles · Coastal lanes of Magong](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.52/23.5655/119.5705)

Look at the ends of the quays and the approaches from the adjoining street network. Preserve working waterfront access.

## 7 · enhancement · Model controlled boarding between terminal gates and aircraft stands

**Airport design** · [Survey 13 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/07-airport.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/5b3dddac16ee09bc7cff4d54a9432a9e4cc80ad9)

### What happens

All twelve gates have a matching terminal and stand. At this large terminal the model ends at numbered points on the building wall and aircraft parking lines on the apron. There is no passenger-side endpoint for a boarding bridge.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 13 used commit `5b3ddda`, bundle `9eb8c773e8fa`, and 2.548 metres per map pixel.

`#seed=Survey-401e579a&x=-8317&y=-24275&z=15.26`

At z19 gate 1 [-8411.557,-24150.676] has `aeroway=gate`, terminalId and standId, with no explicit exit role. The stand lead-in ends at [-8442.116,-24191.172], 50.73 m away. All twelve gates are on the terminal boundary to within 1 mm. The gate-to-stand gaps span 42–51 m. The aircraft parking line carries no offset boarding head.

### Comparison

[OpenMapTiles · Soekarno–Hatta airport terminals, Jakarta](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.9/-6.1234/106.6544). Bandara Sumber Raya has two long runways, one terminal and a regular sequence of stands. Soekarno–Hatta shows more than one concourse and explicit fingers extending towards the apron. A controlled boarding connection would add detail at terminal scale.

### Proposed change

Where a suitable passenger gate exists, define a controlled terminal exit and a separate boarding head offset from the aircraft centreline. Add a restricted passenger bridge or supervised apron transfer for suitable stands. Keep ordinary public routes outside the apron.

### Acceptance checks

- Validate distinct wall and boarding endpoints without attaching a pedestrian way to the aircraft parking line.
- Check clearances to adjacent stands and service lanes, terminal ownership, public access exclusions and export roles.
- Keep remote, cargo and small fields free of inappropriate boarding bridges.

### Closer comparison

`#seed=Survey-401e579a&x=-8411.557&y=-24150.676&z=18`

[Generated close-up](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/gate-boarding-heads.webp) · [OpenMapTiles · Passenger pier at Schiphol](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#16.94/52.30872/4.7705)

Use the pier to compare gate spacing and alignment along the terminal perimeter. The preview alone cannot establish permissions or exact boarding geometry.

## 8 · enhancement · Connect church parking to the entrance around the outside of the building

**Walking access** · [Survey 13 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/08-ward.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/5b3dddac16ee09bc7cff4d54a9432a9e4cc80ad9)

### What happens

At Sankt Olof the customer parking area is behind the church, only 25 metres from its entrance. The shortest mapped walk goes out to three streets and back in again.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 13 used commit `5b3ddda`, bundle `9eb8c773e8fa`, and 0.895 metres per map pixel.

`#seed=Survey-92ebb5fd&x=7181&y=350952&z=16.77`

Walk from the centroid of `bay/ward/du~bbaaaab/yard` [7410.732,350807.088] to `bay/ward/du~bbaaaab/main/door` [7385.981,350803.567]. With 0.2 m maximum snap and a 1.7 km buffer both directions take 263.51 m via the parking aisle, three streets and walk0. A straight shortcut would cross the church footprint.

### Comparison

[OpenMapTiles · Smedslätten garden suburb, Bromma, Stockholm](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#15.45/59.3205/17.9737). Small houses surround Sankt Olof and a school amid patches of green. The Stockholm garden suburb mixes detached housing with paths and local transport. The generated church has a very long walk from its own parking area.

### Proposed change

Where there is clear space, provide a customer footpath around the building between its own parking aisle and existing entrance walk. Keep the road and aisle out of the building.

### Acceptance checks

- Produce a walk under 100 m in each direction, without crossing the church or moving its door.
- Retain customer access and prevent a new public drive shortcut.
- Check a second place of worship, a blocked site, cropped routes and OSM connections.

### Closer comparison

`#seed=Survey-92ebb5fd&x=7398&y=350806&z=19`

[Generated close-up](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/church-parking-walk.webp) · [OpenMapTiles · Hedvig Eleonora church grounds in Stockholm](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.68/59.3351/18.0808)

Compare how paths run around the building to reach several sides of the grounds.

## 9 · bug · Merge overlapping footways around the palace pool

**Landmarks and walking routes** · [Survey 13 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/09-landmark.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/5b3dddac16ee09bc7cff4d54a9432a9e4cc80ad9)

### What happens

The ornamental pool has a perimeter walk and approaches on both sides. Some paths occupy the same paving while their geometries have different split points.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 13 used commit `5b3ddda`, bundle `9eb8c773e8fa`, and 0.395 metres per map pixel.

`#seed=Survey-6366cc91&x=-720&y=-471&z=17.95`

At z19 inspect `p0/0/0/landmark/palace/path/94`. The edge from [-707.803,-440.395] to [-734.451,-449.210] spans 28.07 m. Paths 10 and 52 share that alignment and meet at its midpoint [-721.127,-444.803]. Opposite it, paths 9 and 51 run 1.22 m from the perimeter line despite widths of 4.3 and 3.4 m. The overlapping geometry survives a detailed extract. A search for identical endpoint pairs misses it.

### Comparison

[OpenMapTiles · City Palace and the formal courts of Jaipur](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.43/26.9255/75.8232). The centre of शांतिपुरी महल has a pool within a formal network of garden walks. The Jaipur palace precinct has several distinct courtyards, gateways and paths. A few of the generated paths occupy the same strip of paving twice.

### Proposed change

Build the perimeter and radial walks from common junctions. Share the path along the pool edge and keep adjacent paved widths distinct where separate walks are genuinely intended.

### Acceptance checks

- Avoid collinear duplicates and narrow parallel overlaps on both edges. Preserve the pool, symmetry and a complete walking circuit.
- Join the approaches at actual shared nodes in paths and XML.
- Verify the same plan at another scale and a second landmark with separate legitimate paths.

### Closer comparison

`#seed=Survey-6366cc91&x=-714&y=-463&z=19`

[Generated close-up](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/palace-path-overlap.webp) · [OpenMapTiles · Courtyard paths at the City Palace in Jaipur](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#18.48/26.9255/75.8232)

Look at the single route around each courtyard edge and the points where the paths meet.

## 10 · bug · Resolve nearly coincident bridge decks where the inner road meets a connector

**Bridges and routing** · [Survey 13 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/10-street.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/5b3dddac16ee09bc7cff4d54a9432a9e4cc80ad9)

### What happens

Two same-level bridge decks leave the same point in almost the same direction. Their names, classes and speeds differ. The centre lines stay closer than one metre across more than twenty metres of bridge.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 13 used commit `5b3ddda`, bundle `9eb8c773e8fa`, and 0.574 metres per map pixel.

`#seed=Survey-5ced7794&x=-176&y=12&z=17.41`

Query a square of half-width 115 m around [0,0] at z18. `p0/0/0/metro/connector/0-165/bridge/0` carries 中峰南路, three lanes at 50 km/h to [19.008,12.697]. `p0/0/0/inner/bridge/1150551` carries 花园大街 at 30 km/h via [0,0] to [19.316,12.229]. Both are layer 1. Their endpoints are only 0.56 m apart. Both survive the extract.

### Comparison

[OpenMapTiles · Pingjiang canal, bridges and shopping lanes in Suzhou](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#16.83/31.3154/120.6323). Shops, lanes and bridges cluster along the diagonal channel at 凤山. Suzhou has several separately legible canal crossings. Two generated road decks diverge by less than a metre over the whole span.

### Proposed change

Check nearby roads before creating distinct decks. Where the alignments occupy the same corridor, construct one shared bridge with explicit approaches and preserve the two street identities beyond their junction.

### Acceptance checks

- Keep each incoming street routable in both directions with one physical crossing or adequate deck separation.
- Verify bridge approach tags, channel clearance, intersection geometry and consistent XML.
- Protect intentionally separated crossings or stacked levels in another city.

### Closer comparison

`#seed=Survey-5ced7794&x=10&y=6&z=19`

[Generated close-up](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/13/overlapping-bridge-decks.webp) · [OpenMapTiles · Canal bridge in central Amsterdam](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.93/52.36708/4.88915)

Compare the approach geometry on either side of the canal. Closely spaced routes can share a crossing without duplicating the deck.
