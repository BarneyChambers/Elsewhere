# Keep a long residential approach from joining the centre of a stream bridge at water level

## Repair and verification

[River junction tests](../tests/river-junctions.test.js) replay the eight approaches below. The [ward planner](../src/metro.js) moves each wet end to the bank along the crossing road. It keeps dry frontage beyond a suitable bend, moves side-street junctions and rebuilds the neighbouring plots before placing buildings. A bend at the abutment can change which plot touches each segment of the crossing road. A turning circle can move without moving the railway beyond it.

When moving a side road would leave another street disconnected, the first existing junction becomes a bend in the road and the plots on both sides. In Survey-efc5be6e this keeps Allée de Bonnebert connected through Rue de Vauxury to Rue de Clamval. At school gates on reshaped blocks, the entrance planner favours a wall facing the crossing. Fernview School in Halcyon retains the shared footpath and zebra on Brenthorpe Way.

At Яроградск stream the two frontage streets now join the cross street 20 m and 16 m from the old turn, on opposite banks. The original 26.311 m bridge stays in use. Start 140 m up the eastern frontage and end 110 m up the western one for a 286 m trip in either mode. The tests check occupied driveways, full bank outlines, small and wide extracts and two-way travel.

The observations below describe the original survey and preserve its reproduction coordinates.

## What happened

A local street follows a bend in Яроградск stream, leaves the bank and joins the middle of a bridge at water level. The router permits the turn. The affected arm is much longer than the short residential blocks in #127 and only its final 10.44% is in the water.

## Reproduce

Open the offline viewer at **1280 × 820** with default layers. The Round 11 survey used commit `f9900f5` and bundle `4a81b922f95a`. The same intersection survives the #127 repair and was rechecked using the road source at `165cf28`. This is an additional audit location outside the ten random frames.

`#seed=Audit-85e371d7&x=-14158&y=323940&z=18.25`

For the wider view use `#seed=Audit-85e371d7&x=-14168&y=323966&z=16.75`. The inset spans about 410.6 × 242.2 m. Follow улица Озеровский to улица Леснское. In a z18 query centred at [−14168, 323966], intersect the streets with the polygon `river/-3/18/banks`.

- The last **112.780 m** of `bay/ward/y~bbaab/s` runs inside the polygon. This 1,079.873 m residential way has no bridge tag. It never crosses the mathematical stream centreline.
- The junction at [−14168.207284, 323966.399675] is **3.722 m inside** the channel according to `watercourseAt`. It joins the surface street to `bay/ward/y~bbaa/s/bridge/291924`, a 26.311 m transverse tertiary bridge, and `bay/ward/y~bbaaabb/s/bridge/0`, a 63.839 m layer 1 continuation of the residential street. 52.606 m of that continuation follows the water.
- Both 3 m and 150 m half-width OSM extracts join all three ways at a single node. From [−14069.075192, 323847.245034] to [−14220.917491, 323922.546804], `route` with a 240 m buffer and 0.05 m snap tolerance returns **223.567 m** in both walk and drive modes. Each route turns onto the bridge at that node.

## Comparison

[OpenMapTiles · Nieuwe Spiegelstraat at Keizersgracht in Amsterdam](https://openmaptiles.org/maps/style-preview.html?style=openstreetmap#17.18/52.36431/4.88934) shows parallel frontage streets meeting the cross street on the two dry banks. The canal is wider than the generated stream. Both views cover about 0.32 metres per pixel. The visual comparison concerns street placement. The route and layer mismatch was measured directly in Elsewhere.

## Follow-up survey of submerged approaches

An additional sweep around 72 streams in 38 seeds covered 162,819 distinct surface-street endpoints in generated wards. The sample deliberately favours river districts and excludes cut bridge segments. Among 8,209 endpoints on ways longer than 480 m, three ways follow a stream for more than 8 m without intersecting its centreline. All three reproduce in the original survey build and the post-#127 road generator. The figures describe this sample only.

For shorter roads we also checked the five longest internal runs with a bridge meeting the endpoint and at least 10 m of road outside that run. All five reproduce. This matters because increasing a maximum street length alone cannot resolve cases where only one end follows the stream.

| Seed | Street | Wet endpoint X, Y | Street m | In channel m | Bank distance m | Walk and drive m |
| --- | --- | --- | ---: | ---: | ---: | ---: |
| Halcyon | `bay/ward/c9/s` | -183354.216, 301990.254 | 1066.087 | 331.114 | -10.886 | 382.069 |
| Audit-85e371d7 | `bay/ward/y~bbaab/s` | -14168.207, 323966.400 | 1079.873 | 112.780 | -3.722 | 136.347 |
| Survey-a87bd493 | `bay/ward/61~bba/s` | -219841.870, 214620.943 | 521.800 | 8.337 | -5.764 | 38.611 |
| Survey-297319e3 | `p0/0/0/ward/3d~bbb/s` | 792.271, 1023.698 | 296.931 | 139.497 | -3.447 | 163.350 |
| Survey-e49fe6ab | `bay/ward/51~bbab/s` | -59310.509, 279750.277 | 208.544 | 127.682 | -6.884 | 153.854 |
| Survey-ae7c4dfd | `p0/0/0/ward/n0~ab/s` | 706.425, 1274.614 | 194.087 | 70.610 | -3.078 | 95.495 |
| Halcyon | `bay/ward/5c~baaaba/s` | -182613.372, 283393.795 | 144.521 | 66.789 | -5.720 | 91.861 |
| Survey-c9877a4f | `p0/0/0/ward/4g~babbbb/s` | -195.671, 322.060 | 124.856 | 66.357 | -1.235 | 90.740 |

Each selected endpoint shares a bridge node in an OSM extract of 5 m half-width. Both modes take a route from a point 10 m before the bank to a dry end of the bridge using that node. The first three rows have identical wet extents, XML checks and path results in the original review source and the newer generator. The camera in the primary issue uses a longer route from another pair of coordinates.

The sweep uses 3.6 km windows, z14 road queries, and z18 bank polygons for streams of nominal width up to 17 m. It finds bank intersections along each surface way and measures the continuous wet length from the affected end. The targeted checks repeat the measurements at z18 with one-metre samples. The first dry sample came within one metre of the polygon boundary in all eight cases.

## Original proposal

Check partial intrusions against the bank outline as well as centreline crossings. In `src/metro.js`, `riversideCut` skips ways longer than 480 m and requires most of the span to be immersed. In `src/topology.js`, `spanRanges` has no centreline hit for this approach. Break the affected long frontage at a dry point, move the shared turn to the correct bank and refit local accesses before creating lots. Keep the existing good transverse crossing. Adding a bridge tag to the entire 1.08 km street would leave a mid-channel turn and invalidate dry frontage.

## Acceptance checks

- Test both ends of the 1,079.87 m and 814.98 m streets. All retained surface segments must be dry and the intersection with the tertiary road must be on dry ground. Keep a legal crossing between the two banks.
- Measure along the full bank polygon, including approaches without centreline intersections. Require usable access to the occupied plots on both sides of the change. Recheck the short streets and turning head from #127.
- Repeat the z18 full and narrow queries and the 3 m and 150 m XML crops. Check walking and driving across the river and along the frontage. Neither mode should use a ground-level edge that passes through the channel.

## Original viewer captures

[![The frontage reaching the bridge](bridge-detail.png)](bridge-detail.png)

[![The street in its wider neighbourhood](bridge-wide.png)](bridge-wide.png)
