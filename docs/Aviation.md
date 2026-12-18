# Elsewhere · Airports and flying fields

Start with `Halcyon`. One city has a public passenger airport and a separate freight field. At the cape, walk out onto a public pier to reach a seaplane berth. Each site has its own approach, permission and footprint.

## Explore from the ground

With the seed **Halcyon**, choose **Places → Nearby → Airports**. Use **Passenger terminals** to find Northwick’s public door. Select **Route from airport gate** to walk to it, then switch to **Drive**. The road stops at a drop-off. The walk continues to the building. **Show whole airport** fits the site back into the visible map.

![Northwick's curved passenger hall, two runways, apron and site plan](images/air.png)

The orange dot on the plan marks the public entrance. The plan rotates to fit the runway and shows north with an arrow. Select a bus stop to visit its actual boarding point. A marked stop by itself makes no promise of a scheduled service. Use **Back to results** to look for another field. To find one again, search for the short code in the same area and seed.

<table>
<tr>
<td width="50%"><img src="images/aviation-water.webp" alt="Moorhead shore, pier, water lane and its approach"><br><b>Moorhead</b><br>The public landing is on the pier. Only the water lane and its approach extend out to sea.</td>
<td width="50%"><img src="images/aviation-medical.webp" alt="Three marked pads on one apron and two hangars"><br><b>Riva del Lago</b><br>The emergency heliport has three pads. It has no runway and offers no public passenger route.</td>
</tr>
<tr>
<td width="50%"><img src="images/aviation-crossed.webp" alt="Two unpaved strips meeting at an angle"><br><b>Karlsdal</b><br>Two strips intersect at a shared point. A separate drive reaches the hangars.</td>
<td width="50%"><img src="images/aviation-closed.webp" alt="A grass airfield with a gap in the former runway"><br><b>Castello della Pace</b><br>Use the disused filter to find the old runway fragments and surviving hangar.</td>
</tr>
</table>

### A terminal between runways

In `Survey-fc3c2768`, search for **International airports** around X −8,814, Y 21,265. The entrance is across a runway from the access road. The walk around the end measures 5.25 km. The planner keeps passengers off the runway and stops at the door. The shorter drive ends outside.

![A foot route around the runway end to the public entrance in a midfield hall](images/aviation-hub-walk.webp)

### Between two terminals

Choose seed `Aviation-2b3123d8fa`, then **Places → Nearby → Airports → Passenger terminals**. Open Terminal 1 at Muara Harapan and choose **T2** in the plan. Look for the circular hall, the gate fan and the curved edge of the drop-off road.

![The two passenger halls at Muara Harapan beside three parallel runways. Terminal 2 has fourteen gates around a circular building.](images/aviation-pair.webp)

Try `Aviation-c1cfcef3ed` for a different transfer. At Shivpur, **Route from T1 to T2** starts on the public side of the terminal. Switch between **Walk** and **Drive**. The walk uses the doors and the drive uses the kerbs. One-way traffic gives the return trip a different length.

| From | To | On foot | By road |
| --- | --- | ---: | ---: |
| T1 | T2 | 1.24 km | 3.76 km |
| T2 | T1 | 1.24 km | 1.17 km |

![The T1 to T2 drive follows the one-way drop-off roads at Shivpur](images/aviation-transfer.webp)

### Taking the terminal roundabout

At Shivpur near [17611, 21760] and Muara Harapan near [−23365, 15506], the through road serves two one-way forecourts. Give way to circulating traffic and follow the arrows counter-clockwise at 20 km/h. Take the through road for T1, the outer loop for T2 or the signed exit for the city. The order of these exits changes when the site faces the other way.

On foot or by bicycle, take the marked crossing on the arrival road. A 2.5 m shared path circles the junction outside the vehicle lanes. The two-way approaches have a refuge between their zebras and tactile strips at all four kerbs. The far pavement joins the path between the terminal doors. The minor approach at `Aviation-624b35ab87` keeps its two separate turning loops.

### Why some cities have two halls

A host with enough demand, several arterial approaches and access to rail or a port can divide its traffic between two halls. Their footprints, gate counts and approaches are independent. The largest sites need more than 4.5 km by 2.1 km of usable ground, a main road, at least seven arterial connections, a railway in the market and a catchment of at least 13.7 million. These thresholds tune this world. They do not describe real airport regulations.

A small coastal town gets a different test. The generator traces connected dry ground in 960 m steps. It must find water on every side within 65.28 km. Both town and runway must lie in that component before an island market can affect the field. Long peninsulas that reach the boundary remain mainland markets. In 100 detailed comparisons, all 31 positive island results agreed with the 240 m check. The coarser rule missed one more island.

## What the game builds

| Family in the airport brief | Modelled on the map | Represented by a role or local conditions | Deferred |
| --- | --- | --- | --- |
| Commercial civilian | International and regional airports, one or two public halls, stands, gates, parking and boarding points | Hub, tourism, seasonal service and secondary sites in one catchment | Airline networks, traffic, fares, borders and passenger counts |
| Private | Private drives, hangars and compact strips | Business, private and flying club use | Separate executive terminals and estates |
| Military | Abstract restricted land use only | None | All aviation detail |
| Government and emergency | Government heliports with one to three pads and private ground access | Emergency, medical or rescue | Agency operations and links to individual hospitals |
| Cargo and industry | Dedicated freight fields and mixed passenger sites with apron warehouses and service drives | Cargo and logistics | Production, storage yards, recycling and scheduled freight movements |
| General aviation | Small fields, club offices, hangar bays, crossed and diverging strips | Training, agricultural, recreational and community use | Discipline-specific equipment or activities |
| Helicopters | Ground-level pads on a shared apron | Local emergency role | Roof, ship and offshore pads |
| Water | Water runway and approach to an existing public pier | Charter and tourism | River bases, inland lake networks and amphibious ramps |
| Remote settings | Smaller public fields on eligible terrain, climate-sensitive surfacing | Remote and community, including upland and sparsely settled districts | Temporary camps, floating ice and frozen lakes |
| Special runways | Short strips and water lanes | Terrain and available length constrain the built form | Aircraft capabilities and flight procedures |
| Emerging aviation | None | None | Electric, autonomous and urban air mobility services |
| Space and aerospace | None | None | Spaceports and launch sites |
| Historical and inactive | Broken runway remnants, closed grounds and a surviving hangar | Former airfield | Historical events, conversion stages and heritage interpretation |

The site record separates seven sizes from `tiny` through `mega`, five forms of ownership and five access classes. A commercially owned airport can have a public terminal. A freight field can be active and restricted. A closed field has no active runway or public destination. Invitation systems are outside the model.

The runway plan can be single, parallel, staggered parallel, triple parallel, intersecting, open V or water. A pad site and a remnant have their own configurations. Surfaces include asphalt, concrete, gravel, compacted earth, grass, sand, snow and water. Snow needs a sufficiently cold site on suitable terrain. Ice and temporary surfaces are deferred. Each passenger hall has a linear, pier, finger, radial, circular, compact or remote-stand layout. A midfield terminal retains its underlying `concourse` shape. Separate satellite concourses are deferred.

Operational control is a game classification. `control` is `towered` for international, dedicated cargo or seven-plus-gate fields, `non_towered` for smaller operating sites and `none` for disused fields. `hours` is one of `24_hours`, `scheduled`, `daylight`, `on_call`, `seasonal` or `closed`. Only fixed weekly schedules produce `opening_hours`. Local-time searches omit sites with unknown hours. There is no physical tower model, airspace simulation, flight rules, weather service or timetable.

## Why it is here

1. A host measures residents within 24 km, distinct inter-town road connections and the presence of rail and port access. Demand changes the size budget and the chance of dedicated or mixed freight. Rail proximity indicates a market connection. It implies no airport station.
2. Metropolitan, regional and outlying hosts have a fixed order of precedence. A sparsely settled upland, cold, very dry or tropical district can support a small community field. Some districts get no field. Where metropolitan catchments meet, the full footprint and its approach must stay on the nearer city’s side. The neighbouring city’s planned wards, roads and roadside plots also have priority. Neither host needs to generate the other’s airports first. Complete host decisions survive camera movement and cache eviction.
3. Each land candidate starts on a real approach road. The site and its spur must clear adjoining streets, parcels, banks, mapped water and bridges. The generator checks flood exposure, the relief across the parcel and the elevation along every runway on the ungraded terrain. It can retry a smaller footprint. The game does not flatten terrain or guarantee that every region has an airport.
4. The available footprint and catchment set the number of runway strips, hangar bays, warehouses and stands. A hall changes the shape of the apron and the positions of its gates. A midfield road wraps around an end of the field. Its two physical boarding points connect to public paths. No shuttle route or running service is assumed.
5. Water bases require a walkable public pier. The water reservation follows the lane and its approach, checked against the mapped coast, sampled terrain, existing waterfront structures and ferry routes. The deck belongs to its port town. It is never duplicated as a road across the sea.

## Use the game records

```js
import { World, route } from './src/index.js';

const world = new World('Halcyon');
const box = [-42500, -42500, 42500, 42500];
const fields = world.airportsIn(box, { status: 'all' });
const [airport] = world.airportsIn(box, { role: 'passenger', access: 'public' });
const { code, arrival } = airport.aviation;
const [door] = world.nearby(airport.p, 'passenger terminal');
const walk = route(world, arrival.gate, door.p, { mode: 'walk', maxSnap: 0.05 });
const drive = route(world, arrival.gate, arrival.drive, { maxSnap: 0.05 });
```

`airportsIn` selects site centres within the box in game metres. Each side can span at most 550 km. The optional filters `type`, `role`, `access` and `status` combine. The default includes active and seasonal sites. Use `status: 'disused'` to find former fields or `status: 'all'` to include every status. For a footprint intersecting a boundary, use `facilitiesIn` and examine the zone. It also includes non-aviation land use.

A site has a stable `id`, a localised `name`, an `aviation` record shared with its zone and a fictional `E-` reference searchable near the site. Use the world and site ID as the persistent key. A short reference can collide. Each generated component carries `airportId`. Counts come from the actual features. The `context` record preserves the host, catchment, transport, climate, landform and measured relief used by the generator. Runway relief is in metres on the original terrain.

`arrival.gate` is the ground connection, distinct from a passenger boarding gate. `arrival.walk` and `arrival.drive` are public destinations. Either can be null. For a water base the walk ends on the pier and the drive is null. For a private, emergency, restricted or closed site both are null. `arrival.platforms` lists the available boarding point IDs and positions. A passenger terminal search returns the building and the coordinates of its public door. A general airport search returns site centres and can include private sites. Search for a former field explicitly or by its reference.

For multiple halls, use `airport.aviation.terminals`. Each record has `id`, `ref`, `name`, `p`, `concourse`, `gates`, `stands` and `arrival`. A terminal search returns one result per hall with a `terminalId` and the matching `terminal`. Site-level walk and drive coordinates continue to refer to the first hall. An airport-wide search still returns one result.

```js
const city = new World('Aviation-c1cfcef3ed');
const pair = city.startingFacilities().find(s => s.aviation?.terminals.length === 2);
const [t1, t2] = pair.aviation.terminals;
const trips = ['walk', 'drive'].map(mode =>
  route(city, t1.arrival[mode], t2.arrival[mode], { mode, maxSnap: 0.05 })
);
```

Map features retain their parent IDs through clipping. Standard export tags describe the built geometry and permissions. The game record contains the richer classification. These fictional records are intended for game use.

## Places to check

| Seed | Approximate centre in game metres | What to look for |
| --- | --- | --- |
| `Halcyon` | −16608, 17681 | Radial hall and staggered runways |
| `Halcyon` | 20700, −1242 | Freight warehouses with separate drives |
| `Halcyon` | 338071, 40481 | Public pier and water lane |
| `Halcyon` | 10347083, −4259984 | Seasonal snow strip in tundra |
| `Halcyon` | 4467150, 1749893 | Compacted strip in desert |
| `Survey-fc3c2768` | −8814, 21265 | Midfield hall and two walkable platforms |
| `Aviation-c1cfcef3ed` | 18656, 21871 | Two terminals and a transfer on foot or by road |
| `Aviation-2b3123d8fa` | −23952, 14622 | Circular T2 and three parallel strips |
| `Aviation-624b35ab87` | 9940, 25799 | Intersecting runways and two distinct terminals |
| `Survey-fc3c2768` | 2471, −25032 | Agricultural grass field |
| `ApronControl-4` | −21629, 7110 | Disused fragments |
| `ApronControl-4` | 25161, 1712 | Three emergency pads |
| `Aviation-609525ea34` | 247706, −156068 | Intersecting strips with a common node |
| `Aviation-2e486893be` | −6964, −22659 | Training field with an open V |
| `Aviation-dca5968bf5` | 1884636, 18203961 | Remote public gravel strip |

## Reproduce the survey

```sh
node --test tests/aviation.test.js tests/passenger-airports.test.js tests/boarding-links.test.js
node tools/aviation-audit.mjs 100 2 --deep
node tools/aviation-audit.mjs 100 3 --deep
node tools/aviation-audit.mjs 100 4 --deep
node tools/aviation-audit.mjs 100 5 --deep
node tools/aviation-audit.mjs 100 6 --deep
node tools/aviation-audit.mjs 15 13 --deep
```

To exercise the filters, clickable boarding points, terminal trips and site plans offline, run `node tests/aviation.cjs` after building the viewer. This browser check uses Playwright and Chrome and saves desktop and phone views in `qa/airports`.

Each series derives seeds with SHA-256. Each world contributes the home facilities, a cape window, one distant town window and, every fourth world, a bay window. The audit deduplicates sites per world. This sample intentionally overrepresents cities and the coast. Its counts describe those windows and do not estimate global frequencies. Empty windows are recorded.

The checks cover valid rings, containment, shared vertices, duplicate pavement, runway references, infield overlap, dry and wet terrain, building entrances, access permissions and boarding points. Deep mode also checks the generated map for missing features, outside roads, buildings, farmland, water, ferry crossings and connected approaches. The process returns a failing status for flagged sites.

### Passenger airports in 500 worlds

The design survey used series 2 through 6, with a detailed pass across every series and a repeat check at the cape after the fallback for small fields changed. It found 4,529 civil sites including 1,789 passenger airports. All 500 starting cities retained passenger service. The checks counted 643,455 terrain samples and 1,986 boarding points. No site was flagged. This sample favours settlements and deliberately includes large cities.

| Passenger layout | Airports |
| --- | ---: |
| Single runway | 1,147 |
| Staggered parallel | 239 |
| Parallel | 184 |
| Open V | 111 |
| Intersecting | 96 |
| Triple parallel | 12 |

Of these passenger airports, 110 had two halls and 1,679 had one. In the matched 100-world comparison, all 348 earlier sites kept their reference and 325 kept the same centre. Twenty-three moved when the plan changed. Two additional small passenger sites fit. The 348 matched sites went from 22 to 60 distinct combinations of runway arrangement, stand count, hangar count, ground network size and terminal placement. The most common combination fell from 158 to 48 occurrences. Store a site ID and generator version in a saved game, since a coordinate alone cannot follow a moved building.

The route audit covered 71 halls at 46 sites, including 25 with two terminals. It found the 455 expected trips and rejected 142 forbidden trips. A separate 15-world check of series 13 on the integrated engine covered 145 sites and 22,317 terrain samples. A regression test checks for extra city bus stops on airport roads at three scales. The offline browser check covers 17 desktop and phone tours.

For scale, [Heathrow reports](https://www.heathrow.com/company/about-heathrow/our-history/terminals-and-airfield) runways of 3,902 and 3,658 m. Muara Harapan has strips of 4,392, 3,818 and 3,775 m. The synthetic upper end is longer. The [FAA’s 2024 table](https://www.faa.gov/airports/planning_capacity/passenger_allcargo_stats/passenger/arp-cy2024-commercial-service-enplanements.pdf) counts 31 large hubs among 513 commercial service airports. The [FAA categories](https://www.faa.gov/airports/planning_capacity/categories) depend on people boarding flights. Elsewhere only estimates potential demand from geography. A terminal count cannot validate real passenger traffic.

### Earlier four-series survey

Series 2 exposed two defects. An almost coincident apron junction could disappear on export and a ground entrance could attach to an elevated road. The generator now merges close apron joins and checks road height at the actual entrance. Series 3 then found two open V fields with turf vertices just a millimetre apart after clipping. The game merges those corners before export. All four cases are in the regression suite. Series 4 exposed two additional conflicts in `Aviation-d97eabb2e4`. A neighbouring city 62.9 km away had wards on the proposed passenger and freight sites. Both airports now use clear plots and the original city blocks remain. Series 5 uses a fresh set of worlds.

| Series | Worlds | Sites | Empty windows | Terrain samples | Boarding points | Flagged sites |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| 2 | 100 | 906 | 12 | 133,398 | 381 | 0 |
| 3 | 100 | 880 | 15 | 129,125 | 377 | 0 |
| 4 | 100 | 897 | 9 | 129,010 | 388 | 0 |
| 5 | 100 | 937 | 6 | 137,610 | 400 | 0 |

All 400 starting cities retained passenger service. The 3,620 sites included 1,422 passenger airports, 524 dedicated freight sites, 671 operating general aviation fields, 232 former fields, 276 heliports and 495 water bases. The sample included 124 midfield terminals, 119 open V fields, 103 intersecting fields and all eight surface classes. Sand appeared three times and snow four times.

### Where two cities meet

A separate check selected 65 worlds in which two metropolitan centres were less than 87.5 km apart. The original plan had six affected airports across five worlds. One airport also overlapped another land reservation. The revised plan retained all 401 civil site IDs, moved eight sites and cleared the conflicts. A fresh sample of 77 similar worlds added 475 sites. All 284 cities in the combined check retained passenger service.

The second sample initially reported a broken pier walk in `Confluence-7c88ccf6a0`. A 293 m walk from the town centre used a landing split into a bridge deck. The audit now follows all connected pieces of that landing. Both city samples passed when rerun with this check. The regression tests also cover the occupied wards, a road extending beyond its city boundary and the effect of generating the cities in reverse order.

### Generation cost

An interleaved comparison of the first aviation build, before the two-city fix, against `4d7560b` used seeds `ApronControl-0` through `ApronControl-11`. Each fresh world generated its starting facilities, then queried `facilitiesIn` in 160 km and 500 km squares centred at the origin. The runs alternated which version went first. The larger windows contained 137 civil sites including disused fields, compared with 68 previously. Civil feature and road counts rose from 6,418 to 7,638. On this shared test machine the median per-seed increase was 67 ms for starting facilities and 98 ms for the larger square. A large cold regional search can still take several seconds. These measurements exclude drawing and depend on cache state and machine load.
