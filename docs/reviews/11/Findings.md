# Survey 11 findings

These observations record the original sample. See the [review log](README.md) for later changes and replays.

## 1 · bug · Keep maritime boundary loops anchored to islands at atlas scale

**Coastlines and boundaries** · [Survey 11 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/01-world.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/f9900f5d75e16ea34583f8e4857ead9b0ff46a8b) · [Eastern Mediterranean, Anatolia and West Asia](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#3.68/34.8/37.4)

### What happens

A string of dotted circles crosses uninterrupted blue water. Several remain empty when the camera gets closer. Zoom can hide a real islet, but the most conspicuous loops appear to have no land inside them even in the underlying geography.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-8efbdceb&x=-17991476&y=-708203&z=4.32`

Filter maritime lines whose endpoints are within 1 m of each other and whose first vertex is in the image. Of 49 loops, 42 have no land sample on a 2.5 km lattice checked against the visible sea polygons and holes. In 28, even `land(w,x,y)` returns no dry sample.

For a finer check, use a 150 m lattice inside `maritime/20000/` plus the suffixes `-33/-4/8`, `-29/-4/14`, `-26/-3/5` and `-26/-3/8`. All 232,806 samples are wet in both tests. This sampling can miss a subpixel rock.

### Comparison

On the Mediterranean and Aegean reference, island groups explain the shape of most nearby maritime boundaries. Compare the relationship between the boundary and each shore at both scales.

### Proposed change

Check the source mask used by `maritimeLimit` in `src/terrain.js`. Separate a water-only contour from one supported by a real island. Generalise the two features together. Use information outside the tile to avoid cutting a valid loop as the camera moves.

### Acceptance checks

- Check all four detailed loops and the one in the closer comparison. Report counts on five unseen coasts.
- Retain boundaries around real small islands and the outer coast. Test land checks with sea polygon holes.
- Check border toggles, adjacent tiles and panning at z4–7. Keep maritime data independent from the current viewport.

### Closer comparison

`#seed=Survey-8efbdceb&x=-17366230&y=-1802618&z=4.92`

[OpenMapTiles · Aegean and central Mediterranean islands](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#4.24/37.07/21.84)

## 2 · enhancement · Use local water geography when naming coastal settlements

**Regional identity** · [Survey 11 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/02-biome.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/f9900f5d75e16ea34583f8e4857ead9b0ff46a8b) · [Extremadura pasture and oak country around Cáceres](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#8.58/39.54/-6.38)

### What happens

Names suggesting a port, beach or sea recur deep in this inland savanna. Playa Dorada and Port Viejo are both substantial inland cities. A historical name can survive a change of coastline, but repetition across a single region exposes a naming rule.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-81b1dcd4&x=3810504&y=2422700&z=9.31`

Count 95 place points in the original frame. Fifteen include the standalone words `Mar`, `Port`, `Playa` or `Costa` when split at spaces. Twelve have no sea sample on a 65 × 65 grid centred on each place at 1.8 km spacing, a screen for nearby coast. This grid can miss small inlets.

Playa Dorada at `[3747752, 2413060]` has 213,219 residents. Port Viejo at `[3757592, 2467103]` has 221,823. The nearest mapped water in this view, including river lines, is about 2.6 km and 8 km away respectively. Playa del Río is about 23 km from visible water.

### Comparison

Compare the town names in the inland Trujillo and Cáceres region with settlements on the actual coast. Geographic words can refer to local rivers, hills or valleys as well as the sea.

### Proposed change

Pass stable site context to the existing name generator. Favour coastal terms around navigable shores, keep lake and river vocabulary available in the right settings and allow occasional historical exceptions. Avoid inferring the setting from currently visible features.

### Acceptance checks

- Measure the inland frequency on this frame and independent regions. Check actual ports retain nautical vocabulary.
- Include both river towns and inland lake controls. Exercise all language families and avoid partial matches such as María.
- Preserve site IDs and positions. Search, address strings, signs, labels and export should agree at different zooms.

### Closer comparison

`#seed=Survey-81b1dcd4&x=3760650&y=2415860&z=10.35`

[OpenMapTiles · Inland villages near Trujillo and Cáceres](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#9.62/39.459/-6.08)

## 3 · bug · Smooth the right-angle transition from Estrada do Sol onto the A2

**Roads and routing** · [Survey 11 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/03-metro.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/f9900f5d75e16ea34583f8e4857ead9b0ff46a8b) · [Rio de Janeiro and Guanabara Bay](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#9.96/-22.877/-43.185)

### What happens

At the northwest approach to Santa Cruz do Campo the two-lane primary road ends at a square corner. The next segment is a four-lane motorway marked 120 km/h. No ramp, taper or turn lane explains the change.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-6d03dc1b&x=-2658&y=304235&z=10.43`

At `[-13101, 290869]` the last segment of `bay/access` and the first of `bay~p0/1/5:0` change heading by 90.31°. These are the only two incident ways. Their speed tags jump from 70 to 120. Query `centerBox(junction, 370)` at z17. There are 1,668 buildings and no motorway link or bridge in that frame.

A drive from `[-13014, 291015]` to `[-12955, 290782]` follows the two roads through this one vertex. Repeat close to the node using points 30 or 80 m along each way.

### Comparison

The Rio de Janeiro comparison has constrained urban approaches where connections begin turning well before the main road. Look at the space required to fit those movements around developed blocks.

### Proposed change

Resolve two-arm terminal geometry before subdividing the surrounding land. Fit a continuous transition with appropriate speed and lane changes. Where there is insufficient space, end the high-speed road earlier and model the slower street section explicitly.

### Acceptance checks

- Demonstrate a continuous legal drive in both directions and remove the single high-speed right angle.
- Keep surrounding buildings, rail, service streets and pedestrian connections clear. Check z10, z13 and z17 agree.
- Check additional two-arm approaches and compare deflection and speed at the worst transitions. Preserve parent road identity.

### Closer comparison

`#seed=Survey-6d03dc1b&x=-13101&y=290869&z=15.22`

[OpenMapTiles · Urban motorway approaches in Rio de Janeiro](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.75/-22.889/-43.226)

## 4 · bug · Give populated one-road villages an inhabited street frontage

**Settlements and buildings** · [Survey 11 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/04-village.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/f9900f5d75e16ea34583f8e4857ead9b0ff46a8b) · [Möðrudalur, isolated Icelandic highland settlement](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.86/65.374/-15.883)

### What happens

Piano di Levante has a village label, residential land and 222 inhabitants. At street scale there is one road and a string of lamps. No homes or addresses appear anywhere in the village.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-fcff897e&x=9398702&y=11523700&z=14.48`

Locate `p2/2249/2757` at `[9399721.909, 11523577.301]`, with a settlement radius of 217 m. The z11 overview shows residential land. Query `centerBox(p, 670)` at z13, 14, 15, 16, 18 and 19. There are zero building footprints. The 15 features at z19 include one village point, one unclassified highway and seven street lights.

### Comparison

The Möðrudalur comparison shows how even a small isolated settlement can group a few buildings and short service approaches around the through road. Use the structure of the settlement as a reference. The two places need not have identical populations.

### Proposed change

Follow the road through `planTown`, the footprint and block subdivision. Where a single approach leaves no interior street face, identify safe buildable frontage on the real road or provide a short connected street. Reconcile population with usable land where construction is genuinely impossible.

### Acceptance checks

- Check that this village has plausible occupied lots, reachable doors and corresponding addresses. Avoid isolated placeholder footprints.
- Inspect at least 100 previously unseen small villages across climates. Record the rate of positive populations without housing and explain remaining cases.
- Keep locations and IDs stable. Check both sides of chunk boundaries, the overview, the detailed query and exports.

### Closer comparison

`#seed=Survey-fcff897e&x=9399722&y=11523577&z=16.4`

[OpenMapTiles · Möðrudalur farmstead and access roads](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.78/65.3737/-15.8835)

## 5 · bug · Separate high-speed motorway movements at the Loma Nueva junction

**Roads and routing** · [Survey 11 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/05-town.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/f9900f5d75e16ea34583f8e4857ead9b0ff46a8b) · [Medina del Campo, Castile](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#12.8/41.308/-4.917)

### What happens

The A-1, A-15 and A-40 all meet the town access road in one four-arm node. Vehicles can turn directly between every pair. One of the movements effectively doubles back across the through carriageway.

### Reproduce

Open the offline viewer at 1280 × 820 with default layers.

`#seed=Survey-f7d31c3c&x=-21782708&y=-17295222&z=13.57`

At `[-21785568, -17295236]` three motorway ways are tagged 120 km/h and `oneway=no`. `p0/-408/-324/access` is a 70 km/h primary road. Build the road graph from a z13 roads-only query with a 1,070 m half-width. Route between points 170 m along the arms using a 5 cm snap tolerance. All six unordered pairs pass through the same vertex.

The A-1 to A-15 route is straight. A-1 to A-40 turns through 142.2° with no connecting way. Try `[-21785513, -17295076]` to `[-21785623, -17295075]`. The four arms still meet at z10, 12 and 17.

### Comparison

The A-6 and CL-602 at Medina del Campo use ramps to separate fast through travel from town access. Inspect where the connections begin relative to the urban edge.

### Proposed change

Extend interchange planning to terminal and other constrained nodes left outside the interior fork treatment. Separate compatible through movements from turn traffic. When the available land or a river precludes a full interchange, provide a credible slower approach with explicit legal turns.

### Acceptance checks

- Check all directed movements, including those that should require a detour. Eliminate the motorway-speed reversal and retain town access.
- Keep grade separation in the routing graph and exports. Verify adjacent street and water clearance.
- Measure unprotected high-speed multi-arm nodes in independent samples and preserve compliant interchanges.

### Closer comparison

`#seed=Survey-f7d31c3c&x=-21785568&y=-17295236&z=15.22`

[OpenMapTiles · A-6 and CL-602 at Medina del Campo](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.45/41.3075/-4.892)

## 6 · bug · Keep residential zoning off unreachable vacant plots along the south cove

**Buildings** · [Survey 11 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/06-coast.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/f9900f5d75e16ea34583f8e4857ead9b0ff46a8b)

### What happens

A large grey band on the southern shore remains residential after its street access disappears. One detached shed survives with no house. The green patches in the water are legitimate islands and are unrelated.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 11 used commit `f9900f5`, bundle `4a81b922f95a`, and 2.584 metres per map pixel.

`#seed=Survey-56b607d7&x=18242634&y=-18096231&z=15.24`

At z19 query the camera frame with a 180 m buffer. Check all buildings intersecting each polygon and measure the minimum edge-to-segment distance to any public vehicle street, excluding pedestrian ways, cycleways, tracks and private access. All three IDs below start with `p0/342/-339/b2iicoj~`.

- `abbaaababa/use` covers 12,700 m² and lies 85.00 m from the nearest public road. Its only structure is a 28 m² shed.
- `abbaaababb/use` covers 9,823 m², has no buildings and lies 40.69 m from a public road.
- `abbaaabba/use` covers 12,961 m², has no buildings and lies 60.35 m from a public road.

These parcels total 35,484.73 m². Ground samples at 2 m spacing found 8,878 of 8,881 on dry land. This is a frontage and land-use issue, separate from an offshore water mask.

### Comparison

[OpenMapTiles · Sochi marina and seafront](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.42/43.5791/39.718) shows occupied blocks connected to the shore by streets, with paths, open space and vegetation occupying unbuilt shorelines.

### Proposed change

Use the actual retained shoreline access when deciding which plots can develop. Keep land open where no safe connection remains, or create a dry local connection and usable homes if geography permits. Avoid generating sheds on empty residential lots.

### Acceptance checks

- Resolve all three isolated residential parcels. Check building access and the land-use layer together at z14–19.
- Retain the town's occupied neighbours, beach, tidal flat, marina and two offshore islands. Keep dry roads out of the cove.
- Verify a second indented coast and compare overlapping queries, GeoJSON and OSM exports.

### Closer comparison

`#seed=Survey-56b607d7&x=18242376&y=-18095849&z=17.28`

[OpenMapTiles · Sochi central waterfront](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#16.46/43.5777/39.7206)

## 7 · bug · Carry pedestrian pavements across the М-14 overpass at exit 18

**Roads** · [Survey 11 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/07-interchange.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/f9900f5d75e16ea34583f8e4857ead9b0ff46a8b)

### What happens

The street crosses the motorway on a bridge. Its southwest pavement stops at the deck, leaving a 42 m gap that sends pedestrians more than a kilometre around.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 11 used commit `f9900f5`, bundle `4a81b922f95a`, and 2.948 metres per map pixel.

`#seed=Survey-eaa4c681&x=3821&y=9119&z=15.05`

At z19 the common prefix is `p0/0/0/metro/connector/85-177/`. The last point of `part/0/pavement-1/1` is [4039.504, 8737.380] and the first of `part/853804/pavement-1/1` is [4009.784, 8707.459]. The gap is 42.173 m. `bridge/811631` spans the same interval on the vehicle centreline.

Call `route(w, a, b, {mode:'walk', maxSnap:0.2, buffer:530})` with those pavement endpoints. The measured route is 1,085.014 m. A z19 walking graph over the frame padded 180 m still needs 745.334 m. The footway and cycleway subgraph has no connecting path. This is independent of motorway driving turn restrictions.

### Comparison

[OpenMapTiles · Katy Freeway at Heights Boulevard and Yale Street, Houston](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#14.49/29.7764/-95.3985) shows through routes across the freeway corridor and a greenway along the bayou. The routing distances above are direct measurements in Elsewhere.

### Proposed change

Preserve matching pavements over suitable urban bridge decks, including their side, grade and layer. Join both ends to the existing public pavements. Keep those paths physically and topologically separate from the motorway below.

### Acceptance checks

- The two specified pavement endpoints should connect across the bridge in less than 65 m without a driveway or motorway shortcut.
- Verify that driving routes, ramp directions and restricted turns still work. Retain grade separation in OSM XML.
- Exercise a second urban overpass and a rural or restricted deck without usable pavements. Check both adjoining crops and the public route API.

### Closer comparison

`#seed=Survey-eaa4c681&x=4025&y=8722&z=18.12`

[OpenMapTiles · Katy Freeway at Heights Boulevard](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.56/29.77645/-95.3972)

## 8 · enhancement · Represent the garden entrance where a formal residence walk meets the rear wall

**Buildings** · [Survey 11 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/08-ward.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/f9900f5d75e16ea34583f8e4857ead9b0ff46a8b)

### What happens

A mansion has two genuine approaches but only one identified door. The rear garden walk ends on a wall vertex without an entrance tag, while the main door lies midway along a wall until export.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 11 used commit `f9900f5`, bundle `4a81b922f95a`, and 0.858 metres per map pixel.

`#seed=Survey-f1900bf6&x=-1931&y=-387&z=16.83`

Query z19 around `p0/0/0/landmark/residence`. The end of the main walk is the tagged private door at [−1805.519, −331.386]. Its nearest raw outline vertex is 15.764 m away, although the door lies exactly on the wall. The 9.234 m rear path `/path/11` starts at [−1851.605, −328.636], coinciding with a wall vertex. No entrance exists there. In an OSM extract with a 155 m half-extent around the rear point both walks join the mansion outline. The front node has `entrance=main` and `access=private`, while the rear node has no tags.

### Comparison

[OpenMapTiles · Shalimar Gardens, Lahore](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#16.25/31.5856/74.3817) shows a formal garden with axial paths, pavilions and identified entrances. It is a layout comparison only. The generated residence and its grounds are private.

### Proposed change

Insert the front door into the source outline and identify the existing rear wall contact as a secondary private entrance. Preserve all current access restrictions. Use the true wall contact for shared game and export vertices.

### Acceptance checks

- Keep exactly one main door and give the rear wall approach its own private entrance on the wall and path.
- Preserve the gate, fountain, lawn edges, private walk lengths and external streets. Public routes must not shortcut across the grounds.
- Check a second residence with a different rotation, a landmark with only one door and small extracts on each side of the house.

### Closer comparison

`#seed=Survey-f1900bf6&x=-1834&y=-333&z=19`

[OpenMapTiles · Garden walk in Shalimar Gardens](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#18.42/31.58556/74.38165)

## 9 · bug · Describe observation tower supports without orphan building parts

**Buildings** · [Survey 11 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/09-landmark.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/f9900f5d75e16ea34583f8e4857ead9b0ff46a8b)

### What happens

The 408 m observation tower has a name and a point, plus four stone supports mapped as parts of a nonexistent building. A 3D importer cannot identify a parent building for any support.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 11 used commit `f9900f5`, bundle `4a81b922f95a`, and 0.521 metres per map pixel.

`#seed=Survey-ce34989c&x=-109996&y=285949&z=17.55`

Extract a 360 × 360 m window at zoom 19 centred on [−110015.701, 286068.101]. `bay/landmark/observation_tower` is a point with `man_made=tower`, `tower:type=observation` and `height=408`. Its four `/stone/` polygons 2, 18, 34 and 50 are each about 667 m² and 6 m high. The XML has four `building:part=yes` ways. Zero are inside a `building=*` outline, and there is no building relation.

The [OSM building part documentation](https://wiki.openstreetmap.org/wiki/Key:building:part) describes parts as additions to a containing building outline. Here the plaza remains open under a lattice structure.

### Comparison

[OpenMapTiles · Monas and Merdeka Square, Jakarta](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.19/-6.1746/106.827) shows the monument's structured central footprint and open paths around it. The generated data and documentation establish the tag issue independently of visual style.

### Proposed change

Describe the four physical supports as independent tower components where no building exists, or provide coherent parent and part geometry if using a building model. Preserve the open public plaza and its walking routes. Avoid filling the square with a fictitious solid building.

### Acceptance checks

- Export four real supports, a single named tower and no orphan `building:part` ways in the full extract.
- Keep the open centre passable. Preserve both garden approaches, pools, tower search and the existing point of interest.
- Test another lattice tower at a different scale, cropped exports through a support and a true multipart building control.

### Closer comparison

`#seed=Survey-ce34989c&x=-110016&y=286068&z=18.32`

[OpenMapTiles · Base of the National Monument in Jakarta](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.96/-6.1754/106.82715)

## 10 · enhancement · Label named service alleys that carry street addresses in Campo Blanco

**Roads** · [Survey 11 image](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/10-street.webp) · [Review notes](https://github.com/BarneyChambers/Elsewhere/blob/main/docs/reviews/11/README.md) · [Source](https://github.com/BarneyChambers/Elsewhere/tree/f9900f5d75e16ea34583f8e4857ead9b0ff46a8b)

### What happens

Two public service alleys with eight numbered buildings never receive street labels. Their names disappear even when there are no competing labels.

### Reproduce

Open the offline viewer at **1280 × 820** with default layers. Round 11 used commit `f9900f5`, bundle `4a81b922f95a`, and 0.435 metres per map pixel.

`#seed=Survey-87f89cf3&x=-66&y=72&z=17.81`

At z19 the public asphalt way `p0/0/0/ward/4z~bab/s` is Calle de Manzana de la Vega, 163 m long, with house numbers 5, 13 and 14 in frame. The adjoining `p0/0/0/ward/4z~babb/s` is Calle de Pinar de Arriba, 83 m long, with house numbers 11, 16, 17, 24 and 25.

Pass each way alone to the recording context from `tests/rendering.test.js`, centred on its midpoint. At z17.81, 18.5 and 19 both yield zero label draws. A same-geometry `living_street` control yields 1/2/3 and 1/1/1 respectively. In `src/render.js` the labels loop starts at `roadOrder.slice(5)`, which excludes every `service` road.

### Comparison

[OpenMapTiles · Justicia shopping streets, Madrid](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.06/40.424/-3.697) labels small named streets amid dense buildings and house numbers. Names make individual storefronts easier to locate on foot.

### Proposed change

Admit named public service alleys to the street label pass at detailed zooms, after larger named roads and subject to existing line length, curvature and collision tests. Avoid promoting unnamed driveways, private access or parking aisles.

### Acceptance checks

- Both reported names should be eligible and visible in clear high-zoom views. Preserve readable major street labels and avoid repeat collisions.
- Check another language and a short or sharply bent alley where a label cannot fit.
- Keep low zooms and the labels toggle unchanged. Confirm no address, road classification or route changes.

### Closer comparison

`#seed=Survey-87f89cf3&x=-69&y=148&z=18.6`

[OpenMapTiles · Narrow streets in Justicia](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.85/40.4244/-3.6974)
