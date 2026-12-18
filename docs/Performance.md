# Performance and display detail

The worker generates the world. The main thread keeps a painted map under the pointer while the next area loads. The most expensive request is often a dense city just as individual buildings appear. Both a street close-up and a wider regional view can be much cheaper.

## Interactive checks

The [browser review](Browser-review.md) covers fresh starts, completed drags and
keyboard pans, and phone previews with CPU throttling. It records view timings
against the exact local HTML and keeps incomplete views separate. On opening a
narrow city map, the viewer draws the actual arterial roads, rivers and terrain
while the workers prepare street detail. This preview is temporary. It cannot
enter the repeat-view cache or be exported as a completed image.

## Map drawing and repeat visits

Run the [retained memory check](Browser-review.md#retained-memory-and-reuse)
for an offline tour with repeated seed changes and exact camera reversals.

The viewer builds short canvas paths, joins them before painting, and keeps a screen-space index for label placement and junctions. Generation can run while fonts and symbols load. The map worker and relief worker share the terrain preview for the detailed pass. They fall back to serial generation when the second worker is unavailable.

For pans at the same zoom, the worker can refer to an unchanged feature by its index in the previous frame. Each patch names that frame. A missing reference triggers a complete request. The viewer also keeps up to three finished views for repeat visits within an estimated 80 MiB budget, reduced to 24 MiB on devices reporting 4 GB or less. Changing the seed or layers clears those views. Restoring a frame restores selection data as well as the canvas. Exports still use complete geometry. None of these changes alters the world generator ID.

### Small elevated queries in Halcyon

For a reproducible check, create a fresh Halcyon world and call
`query(centerBox(building.campus.door, 2), 19, {elevations:true})` on
the first five university buildings in order. On one Windows workstation
the four warm queries at the default cache size took 10–13 ms each
(previously 12.6–13.6 s at 95b1f1e). With `cacheScale: .04` they
took 34–99 ms. These are local measurements under load, not timing gates.

The route bounds test can reject an entire distant metro line. Where a
span can intersect the padded query, the complete line remains available
for grading and clipping. Bounding groups along displaced streams also
skip distant segments without changing their order or water levels.

### Measured results

At zooms 14 and 15, blocks in the display cache now share a dictionary of repeated building fields. The worker assigns the public packet indices in the same visible order as before. When the last block using a string leaves the cache, its slot can be reused. Large, mostly empty tables are compacted after packing the viewport. The memory limit includes the dictionary.

In 26 alternating pairs against `eeddb9e`, panning over 74,082 buildings in Halcyon at 1,440 × 820 took a median of 130 ms per worker reply, down from 153 ms. The change was faster in 21 pairs. These measurements cover a warm area from request to receipt, excluding paint. Continuous travel into new areas had no consistent improvement. A separate comparison of this dictionary change across five base revisions matched 478 worker responses and 5,820 exported features. The generator ID changes with this update.

Using the same generated records in Chrome, a dense Halcyon view at zoom 14.25 with 74,299 packed buildings at 1,440 × 820 took 265.5 ms to submit before the changes and 27.1 ms afterwards. Through full RGBA readback the median fell from 292.7 to 52.4 ms, a 5.58× improvement. These are medians of eight alternating pairs after warmup. Other zooms varied from 1.2× at 17.25 to 3.65× at 15.25 for submission. Software canvas comparisons matched 123,611,008 pixels exactly over 44 draws. Hardware antialiasing can vary between runs.

The following measurements include the worker and viewer. They compare eight alternating Chrome runs per version against `0de7873` at 1,440 × 930, centred on X −188466 and Y 293757, zoom 14.25. The pan result includes three 140 px drags per run. Repeat visits cover the next five arrow presses after stepping onto new ground. Host load varied, so the table reports both pooled medians and the median of paired ratios.

| Interaction | Earlier median | Current median | Paired speedup |
| --- | ---: | ---: | ---: |
| Open file to first full map | 3,203 ms | 2,924 ms | 1.13× |
| Paint after first detailed reply | 351 ms | 81 ms | 4.60× |
| Pan from dispatch through paint | 402 ms | 272 ms | 1.75× |
| Return to a cached view from key press | 282 ms | 19 ms | 14.45× |

First visits still pay for parcel generation. Opening a new map or exploring untouched ground benefits less from the cache. For the browser test, build with `node tools/build.mjs`, then run `node tools/browser-benchmark.cjs --revisit` with Playwright and Chrome available. The last five visits should issue no map requests if the views fit the device budget. `tests/viewport.cjs` checks the returned pixels, hit testing, layer changes, selection and image export.

## Airport layouts and ground access

The [passenger layout comparison](Aviation.md#passenger-airports-in-500-worlds) alternated the old and new generator on 12 fresh seeds and 12 seeds selected for unusual fields. Each run generated starting facilities and then queried 160 km and 500 km squares on the same World. Times are medians in milliseconds during development. Each paired change compares the same seed before aggregating. It need not equal the difference between the two group medians.

| Sample | Work | Earlier | Revised | Median paired change |
| --- | --- | ---: | ---: | ---: |
| Fresh | Start | 557 | 555 | +19 |
| Fresh | 160 km square | 100 | 92 | 0 |
| Fresh | 500 km square | 854 | 917 | +6 |
| Selected fields | Start | 516 | 535 | +24 |
| Selected fields | 160 km square | 24 | 29 | 0 |
| Selected fields | 500 km square | 996 | 1,054 | −51 |

These figures measure site planning, before the subsequent viewer and search changes. The wider query still has long outliers. In the fresh sample its slowest new run took 6.36 s. A large site can require extra terrain probes, a second terminal and a separate loop road. Overviews skip individual stand and parking details.

## Mountain streams

The catchment search starts at surveyed river vertices. It evaluates fine rock and relief only where the flood reaches. A convex boundary around each catchment skips distant valleys before constructing their mesh. A bounded index supports nearby water and bank queries. The same 42 windows went from 8.81 to 3.01 seconds of combined planning in a development comparison. All 23,547 branch records and 5,083 trace checks remained in the sample.

Five alternating runs with new worlds at each 1,240 × 760 camera compared [d9c1d0b](https://github.com/BarneyChambers/Elsewhere/tree/d9c1d0b) with the [headwater model](Headwaters.md). Median query times in milliseconds exclude browser rendering. These samples deliberately include the cost of discovering streams in previously empty mountains.

| Seed and centre | Zoom | Before | With tributaries |
| :-- | --: | --: | --: |
| Jacaranda · −6,819,903 · −949,452 | 11.88 | 51 | 125 |
| Douglas · 13,110,626 · −764,846 | 11.88 | 71 | 122 |
| Halcyon · 2,749,686 · −15,195,233 | 11.88 | 124 | 139 |
| Jacaranda · −6,819,903 · −949,452 | 8.12 | 521 | 751 |
| Halcyon · 318,015 · 70,964 | 14.20 | 513 | 504 |
| barney · 5,922,102 · 7,531,259 | 13.60 | 598 | 593 |
| Halcyon · 0 · 0 | 16.30 | 473 | 474 |

The wide mountain view still pays for checking individual summits against the channel surface. The comparison is a local sample under test load. It does not measure interactive pan latency.

## Discovering wilderness

The [forest search](Wilderness.md) runs on demand. It samples climate and land cover before paying to plan the roads around a possible summit. It reuses a wider transport query when trying a tighter valley at the same point. Later requests reuse the chosen sites. The viewer calls the search in its worker and ignores stale replies after a tab or seed change.

On [1776d6a](https://github.com/BarneyChambers/Elsewhere/tree/1776d6a), `node tools/wilderness-audit.mjs tour 100` measured a 573 ms median and a 1,353 ms 95th percentile for the first lookup in a new world. Every seed returned one to three candidates. These are engine timings under concurrent test load. They exclude painting, worker transfers and validation of the results.

Four alternating cold queries per version at eight 1,240 × 760 cameras compared this build with [c50697a](https://github.com/BarneyChambers/Elsewhere/tree/c50697a). Fairport, a metropolitan fringe, a city centre, a regional view and a settled highland control had matching IDs, tags and geometry. Their median times varied in both directions. The three new wilderness windows generated less infrastructure. In the Jacaranda valley at zoom 11.88 the median query fell from 715 to 138 ms. This small sample does not establish a browser-wide speedup.

## Regional search

A search for one airport used to generate every eligible airport and its approach roads in a square up to 500 km wide. The planner knows the minimum and maximum distance of each site from the town it serves. The search visits towns in order of their closest possible match. Once enough results are available, it skips towns that cannot beat the current last place. Door searches use the actual door. Equidistant sites remain eligible.

The comparison below used [the previous search](https://github.com/BarneyChambers/Elsewhere/tree/b36a4c9) and the search change alone. Each trial started with a new world. The run alternated the version that ran first. All 120 paired results matched when hashed as complete JSON, including site geometry and access. Times include site construction in Node.js 24.22.3, on a shared machine, with no browser painting. The last column counts host plans across the twelve seeds, including empty plans.

| Query | Radius | Limit | Median before | Median after | Plans before → after |
| :-- | --: | --: | --: | --: | --: |
| Nearest airport | 250 km | 1 | 1,203 ms | 366 ms | 136 → 12 |
| Passenger door | 250 km | 1 | 1,244 ms | 393 ms | 136 → 12 |
| Regional airports of all active types | 250 km | 12 | 1,213 ms | 888 ms | 136 → 92 |
| Default airport search | 80 km | 12 | 373 ms | 374 ms | 24 → 22 |
| Inland airport search | 215 km | 3 | 713 ms | 455 ms | 89 → 36 |

The default search usually needs every result. No consistent speedup is expected for a short list of rare sites. The other checks cover private fields, reference misses, water bases, closed sites and a freight query with an opening time. The comparison uses the historical engine on both sides. Later changes to layouts or access rules can intentionally change the digests.

```sh
node tools/facility-benchmark.mjs /path/to/previous-checkout 12
```

## V2 • Building the neighbourhood view

The first V2 profile found that the worker was constructing full building features only to unpack them again for display. Ordinary frontage lots now write directly to the existing compact representation at zooms 14 and 15. Courtyards, unfamiliar tags and other complex geometry still travel as complete features. An existing spatial index already includes the corridor buffer. Asking it to search a second margin added unnecessary work. Non-overlapping sibling intervals on a single straight frontage also avoid a polygon intersection.

The controlled comparison used Node 24.22.3 and the [pre-change world](https://github.com/BarneyChambers/Elsewhere/tree/5bc68ee) with just the packing and collision changes from [61560dd](https://github.com/BarneyChambers/Elsewhere/commit/61560dd). It excluded the separate lake change in that commit. Each 1,440 × 900 view had a 155 px margin. We captured complete input blocks once, replayed them with fresh display caches in alternating order, and discarded two warm-ups. These are the upper middle observations from ten measured trials in milliseconds. All three pairs matched the SHA-256 of coordinates, attributes and other features.

| Area | Blocks | Before | After | Digest prefix |
| :-- | --: | --: | --: | :-- |
| Halcyon bay at 14.25 | 6,591 | 1,005 | 822 | `50bd06f6e490` |
| barney centre at 14.65 | 3,092 | 485 | 413 | `ed28d7e07421` |
| Doorstep-10 at 15 | 1,556 | 295 | 240 | `f88595c9e96b` |

```sh
node --expose-gc tools/block-benchmark.mjs 10
```

Additional arguments can name other trusted local checkout roots with a compatible block cache. The current checkout supplies every variant with the same plans. Review the digests before interpreting time differences. New planning rules intentionally change the inputs and outputs.

Whole generation medians for the same patch over eight cold runs of each Halcyon camera were 2,501 → 2,211 ms at the bay, 755 → 696 ms downtown, 1,167 → 1,106 ms in the suburbs and 297 → 295 ms at the coast. The shop close-up at 17.4 bypasses this packer and measured 488 → 536 ms. These measurements include neither browser painting nor a guarantee for other seeds. A later dense-lake stress test of cold water polygons over a 48 × 28.8 km area rose from about 55 to 187 ms to preserve enclosed water identities at town zoom. Visiting connected samples depth first reduced its initial 439 ms. Limit that extra classification to scales where the shoreline grid can resolve the body.

## Reproduce a benchmark

From the project root, use Node.js 20 or later.

```sh
node tools/build.mjs
node --expose-gc tools/benchmark.mjs Halcyon 3 1440 840
```

For Chrome measurements, make Playwright available to Node and install Chrome. The optional tools also support a Playwright browser channel via `BROWSER_CHANNEL`.

```sh
node tools/browser-benchmark.cjs
node tests/viewport.cjs
node tests/layers.cjs
node tests/terrain-worker.cjs
```

The browser benchmark opens a fresh local file and moves 140 screen pixels three times. The optional arguments are a screenshot path prefix, viewport width and height, seed, zoom, X and Y. `preview` and `first` measure from navigation. `workerMs` starts when a full-detail job leaves the viewer and includes transfer back. `paintMs` ends two animation frames after the response, including time waiting for a frame.

The Node test measures generation and relief from an empty cache, a structured clone with transferable buffers and a 100-pixel move. `pan` includes generation and relief. `panTransfer` is the additional cost of sending the moved window. Times are milliseconds and each column is a separate median. Retained memory estimates use the difference in heap and array buffers after repeated garbage collections. Browser canvases, GPU allocations and peak memory are outside that figure. Omit memory comparisons when running without `--expose-gc`.

## Wide maps and regional views

At zoom levels below 14, browsers reporting at least four logical processors can compute relief in a second worker. The main worker receives the raster over a channel unique to the camera and sends one complete frame to the viewer. If the browser cannot start the helper, the map worker also computes relief. A new seed retires both workers. The optional browser test checks this with an interrupted request, a mismatched seed, a blocked helper and a simulated worker error.

The atlas keeps a separate cache for broad coastline tiles. In a 3,434 × 1,279 view a 140-pixel pan used to regenerate all 663 tiles. The first move now reuses 646. On the same camera, a single pan also reused 815 language cells. The caches are bounded and released by `world.clear()`. The noise function holds 16 KiB of reusable corner values per JavaScript runtime. A cache hit requires both the field seed and exact lattice cell coordinates.

The following Chrome timings are medians from three fresh loads and nine 140-pixel pans per camera. Both builds used the same machine and viewport, alternating the run order. The baseline is `a310198`. Each measurement ends two animation frames after the map arrives.

| Camera | First view before | First view after | Pan before | Pan after |
| --- | ---: | ---: | ---: | ---: |
| Halcyon, zoom 4 | 1,440 ms | 995 ms | 148 ms | 104 ms |
| Alpine region, zoom 8.07 | 2,297 ms | 1,629 ms | 235 ms | 182 ms |
| Wide barney coast, zoom 4 | 3,951 ms | 2,504 ms | 1,043 ms | 575 ms |

In the last run, 123 pixels differed across six before and after screenshot pairs, including small antialiasing differences. The wide pan still spends hundreds of milliseconds drawing and transferring the map. The terrain raster bytes matched in the single-worker and parallel browser checks. IDs, geometry and tags matched in 84 engine queries across 28 cameras, including both archived reviews.

Run these cameras from the repository root. Times vary with CPU, browser and screen size.

```sh
node tools/browser-benchmark.cjs "" 1440 930 Halcyon 4 8832886 -1924215
node tools/browser-benchmark.cjs "" 1280 820 Survey-b44b0f74 8.07 1339889 7457016
node tools/browser-benchmark.cjs "" 3434 1279 barney 4 1005340 -444561
```

## Coastlines and submerged land

For each terrain tile the engine tests the sign of the land field. In places far from the coast it can stop evaluating noise once the remaining terms are too small to reach any road or water threshold. It restores exact values at shoreline crossings. Recording signs while sampling also removes a second scan and the array of coordinates for points that never reach a contour.

In the viewer, a full, opaque rectangle of sea can skip the vegetation layer below it. An island, hole, pond or partial tile keeps that layer. Game queries and exports still receive the complete terrain. The [coast tests](../tests/visible-coast.test.js) cover camera order, a small island in the `barney` world and interpolation at mixed shorelines.

A comparison against `ddf00bb` kept 40,024 terrain features identical in 504 windows over 36 seeds and 14 zoom levels. The viewer omitted 10,898 submerged shapes across 147 of those windows. Of ten paired 1,280 × 820 screenshots, eight matched pixel for pixel. The other two differed by at most one channel value in 616 pixels combined.

These Chrome timings isolate the coastline changes on that baseline. Both variants used five fresh file loads and ten 140-pixel pans per camera, in alternating order. Values are medians in milliseconds. The first view includes page startup. Each pan measures from the map request through the second animation frame following the worker response.

| Camera | Zoom | First view before | First view after | Pan before | Pan after |
| --- | ---: | ---: | ---: | ---: | ---: |
| Open ocean | 9.10 | 823 | 744 | 71 | 49 |
| Outer harbour | 11.36 | 881 | 846 | 39 | 39 |
| Built-up bay | 10.15 | 1,906 | 1,659 | 552 | 486 |
| Mountain coast | 7.55 | 538 | 516 | 49 | 39 |
| Remote region | 5.05 | 762 | 777 | 61 | 61 |
| World view | 4.00 | 881 | 890 | 90 | 86 |

There was no consistent gain in the two widest views. A separate Node benchmark timed just the terrain tiles, using eleven runs per case. Its medians fell from 91 to 10 ms for open ocean and from 183 to 129 ms for the mountain coast. Those figures exclude the other layers, drawing and transfers.

Revisit the Chrome cameras in a current build with the commands below. The browser tool also records a third pan. Use the first two to repeat the comparison.

```sh
node tools/browser-benchmark.cjs "" 1280 820 Survey-6b2d9feb 9.10 -2236544 -554630
node tools/browser-benchmark.cjs "" 1280 820 Survey-6b2d9feb 11.36 -21445557 4040572
node tools/browser-benchmark.cjs "" 1280 820 Survey-6b2d9feb 10.15 -169233 216834
node tools/browser-benchmark.cjs "" 1280 820 Survey-6b2d9feb 7.55 1734354 957363
node tools/browser-benchmark.cjs "" 1280 820 Survey-6b2d9feb 5.05 -16210438 8071349
node tools/browser-benchmark.cjs "" 1280 820 barney 4 1005340 -444561
```

## A dense bay in version 1.2

These are development-machine observations on Node 24.22.3. The baseline is commit `22b110e`. There were 106,107 features in the padded bay window at zoom 14.25 in both runs. The measurements cover three cold runs with the seed and size above.

| Work | Before | After |
| --- | ---: | ---: |
| Generate the bay | 1,714 ms | 1,486 ms |
| Transfer the bay | 549 ms | 60 ms |
| Total cold bay, including relief | 2,366 ms | 1,643 ms |
| Generate a nearby bay view, including relief | 963 ms | 232 ms |
| Cold peninsula overview | 1,632 ms | 1,471 ms |
| Cold downtown | 662 ms | 602 ms |
| Cold world overview | 624 ms | 666 ms |

One Chrome pass at 1,440 × 930 reached a street preview in 1.23 s and full detail in 2.43 s. Three subsequent requests took 316, 316 and 273 ms including paint, compared with 1,528, 1,470 and 1,514 ms before. Very wide displays still cost several seconds on a first visit. A 3,434 × 1,279 run over the seed `barney` at zoom 14 took roughly 1.8 s to preview and 5.7 s to finish. Performance depends on hardware, device scale, map content and cache history.

## Terminal railway planning

Checking a surface line for its last junction used to build every regional route in the city. The first station now bounds the search at each end. The planner extends the search 12 metres beyond that span to allow for clearance at a buffer stop.

A comparison with `8865731` used the home and bay cities of 70 seeds. Network geometry and terminal markers matched across all 140 layouts. The cold layout step averaged 66.0 ms, down from 78.6 ms. The route cache held 1,758 entries across the run, down from 22,243. Full views often need many of those routes anyway. In five alternating runs at zoom 10.1, Halcyon went from a median 796 ms to 761 ms, while the bay of Survey-951a746e went from 785 ms to 789 ms. These figures precede the new mountain railway planner.

Run `node --test tests/rail-termini.test.js` to check that the smaller query still keeps each buffer clear of the full regional network.

## Mountain passes

The terrain sampler can skip small coastal features if even the lowest possible ceiling lies above the height needed for that slope. The full calculation remains available for coastlines and relief interpolation. A 200,000-point comparison with `4aae000` produced identical pass heights at both resolutions.

The expensive test is a cold regional road and rail query at zoom 8.07 in Survey-b44b0f74, centred at (1,339,889, 7,457,016) in a 1,280 × 755 frame. In two batches alternating builds, median times fell from 959 to 822 ms and from 939 to 798 ms. All 49 railway lines retained their geometry, elevations and structures. The coastal region in Survey-e2aaec5f varied by about 4 ms in either direction.

## Lowland climate and open water

Near the starting city and bay, the terrain blends into a low plain. At zero mountain weight, the same height and rainfall can be evaluated without the mountain and rain shadow samples. The foothills retain the complete blend. An eight-seed check against [2e92f00](https://github.com/BarneyChambers/Elsewhere/commit/2e92f006) matched all fields at 400,000 points, including both sides of the thresholds.

The viewer also skips shading a block if opaque sea sheets cover the whole block and two extra samples around it. A hole, an island or an incomplete sheet keeps the full calculation. Zooms 4–7 always evaluate the terrain because the atlas can insert small inhabited islands. The public `world.terrainRaster` still returns full coverage. The worker display path uses `displayRelief` so a skipped patch can never replace a public sample in the cache.

The table shows median milliseconds in Chrome at 1440 × 930. Each build opened each view three times in alternating order. The first frame includes opening the file and the pan figure covers nine movements of 140 pixels. The starting build was 2e92f00. The comparison build included just these two optimizations.

| Place | Zoom | First full frame before | After | Pan before | After |
| --- | ---: | ---: | ---: | ---: | ---: |
| Open ocean | 9.1 | 876 | 532 | 59 | 19 |
| Island channel | 10.58 | 660 | 547 | 79 | 79 |
| Headland | 12.84 | 824 | 834 | 40 | 41 |
| Central streets | 15.65 | 1,430 | 1,376 | 185 | 171 |
| Bay | 14.25 | 2,909 | 2,835 | 387 | 372 |

The first paired captures matched on all five views at rest and after three pans. On the [82-camera replay](Reviewing.md) no colour channel differed by 20 or more levels. A few pixels differed by up to 11 levels. Small timing changes need more runs to separate from normal variation. Five extra alternating pairs on the headland gave medians of 1,060 and 986 ms for the first frame and 53 and 51 ms for a pan. The direction of the difference reversed, so the result for that coast is inconclusive.

```sh
node tools/browser-benchmark.cjs qa/ocean 1440 930 Halcyon 9.1 -2457442.71 -645090.42
node tools/browser-benchmark.cjs qa/islands 1440 930 Survey-0b50e64b 10.58 -668255 18727701
node tools/browser-benchmark.cjs qa/headland 1440 930 Halcyon 12.84 331695.29 37352.03
node tools/browser-benchmark.cjs qa/centre 1440 930 Halcyon 15.65 0 -165
node tools/browser-benchmark.cjs qa/bay 1440 930 Halcyon 14.25 -188703 291650
```

Create the `qa` directory before running these commands. `node --test tests/display-relief.test.js` checks islands, masking on both workers, the public raster and the two lowlands.

## What the fast path preserves

- Display zooms 14 and 15 store ordinary lot footprints and bounds as 64-bit coordinates with a dictionary for their fields. Each request sends a new buffer. The cache retains its own copy for the next movement.
- The cache evicts old blocks after scanning a view. Its limits account for both the number of blocks and estimated bytes. Calling `world.clear()` releases cached blocks.
- Eligible pixel-aligned pans reuse a painted base. Labels are placed again for the full view. Changing a layer redraws the base. Small antialiasing differences at a join are possible.
- An empty, large neighbourhood view shows an early road network. The export command waits for final detail. A superseded request cannot replace a finished map after returning to the original camera.
- `world.query()`, local searches and game exports work with the full feature objects. The compact representation stays inside the display path.

The regression tests compare reconstructed IDs, tags and coordinates against the ordinary query and exercise a second query after transferring the first buffer. The browser test pauses a real worker job to check premature PNG export, picking a house after panning, layer visibility and a jump during generation.
