# Performance and display detail

The worker generates the world. The main thread keeps a painted map under the pointer while the next area loads. The most expensive request is often a dense city just as individual buildings appear. Both a street close-up and a wider regional view can be much cheaper.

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

## What the fast path preserves

- Display zooms 14 and 15 store ordinary lot footprints and bounds as 64-bit coordinates with a dictionary for their fields. Each request sends a new buffer. The cache retains its own copy for the next movement.
- The cache evicts old blocks after scanning a view. Its limits account for both the number of blocks and estimated bytes. Calling `world.clear()` releases cached blocks.
- Eligible pixel-aligned pans reuse a painted base. Labels are placed again for the full view. Changing a layer redraws the base. Small antialiasing differences at a join are possible.
- An empty, large neighbourhood view shows an early road network. The export command waits for final detail. A superseded request cannot replace a finished map after returning to the original camera.
- `world.query()`, local searches and game exports work with the full feature objects. The compact representation stays inside the display path.

The regression tests compare reconstructed IDs, tags and coordinates against the ordinary query and exercise a second query after transferring the first buffer. The browser test pauses a real worker job to check premature PNG export, picking a house after panning, layer visibility and a jump during generation.
