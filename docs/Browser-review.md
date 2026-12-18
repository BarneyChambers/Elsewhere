# Standalone browser review

Run `node tools/build.mjs` at the atlas root before these checks. They use the local
`Elsewhere.html`, fresh headless browser contexts, disabled capture and offline
networking. Each run writes a new directory under `dist/review/`. Keep the JSON
report with the screenshots. Its revision, generator ID, SHA-256 of the exact HTML
and browser versions identify what was exercised. A dirty checkout is marked.
The runner checks the build receipt against the input files and HTML before
opening a browser. Rebuild when any of those change.

These optional checks require Playwright on the Node module search path and an
installed Chrome. Set `BROWSER_CHANNEL` to select another installed Chromium
channel. Neither the standalone app nor its normal build needs Playwright.

## Two engines

Use Node 22.4 or newer, with Chrome and Firefox installed.

```sh
node tools/offline-engines.mjs
```

Firefox uses its native WebDriver BiDi endpoint on loopback and a disposable
profile inside the run directory. Set `FIREFOX_BINARY` if the executable is
outside its default Windows or macOS location or the Linux search path.

Each engine opens a Halcyon city view, waits for the map to finish painting,
zooms in and saves the world as JSON. The check samples canvas pixels, records
both camera hashes, validates the downloaded checksum, generator and camera,
and fails on viewer errors or observed HTTP, HTTPS or WebSocket requests.
Chrome also saves an HTML world, reopens it, zooms again and reopens a
second HTML copy. Both restores must preserve the original executable script,
the saved camera and the seed, and each must produce a painted map.
The local control connection and application requests are tracked separately.
The run tests the offline file in desktop headless browsers. Physical devices,
input hardware and assistive technology require separate review.

## Interruptions and retry

```sh
node tools/recovery-review.mjs
```

This Chrome check injects failures into its own test page only. It blocks the
first worker, interrupts a later draw, sends an error reply and a message error,
and stalls one job until **Stop drawing** is used. **Retry map** must keep the
seed and requested camera at each step. The last completed raster remains
available while the worker is replaced.

Area exports run on a separate worker. The check cancels a held export, fails
the next attempt, then reads a successful 1 km GeoJSON download and verifies its
generator and features. It also checks a late and an empty PNG result before a
successful image download. It rejects a truncated world, downloads the original
world and reopens it at the same camera. Inspect the failure and restored-view
screenshots together with the report.

## Touch and keyboard

```sh
node tools/mobile-review.mjs
node tools/mobile-review.mjs 320
```

The first command runs 320 × 568, 390 × 844, 568 × 320 landscape, 620 × 720,
768 × 1,024, 1,024 × 768 and 1,440 × 900 viewports. Pass a single listed width
to repeat one case. Each viewport gets a fresh keyboard session and a fresh
touch session. Chrome supplies the input and viewport emulation.

Each session explores Halcyon, inspects the map centre, finds a nearby café,
opens its details and returns to the result. It then plans a walk and saves a
JSON world. The check reads the file back, compares the seed and camera, checks
for overflowing controls and saves screenshots of each stage. Keyboard traversal
uses real Tab and Enter events and checks for obscured focus at each step.

Try the same trip by tabbing to the map. Use the arrow keys to pan, Enter to
inspect the centre, P for places and Escape to return. Press D, Tab to the
travel modes and press Enter on Walk. Enter chooses each endpoint. Press E to
export. A return from a nearby inspection restores the matching row after the
results arrive.

## Completed frames

```sh
node tools/latency-review.mjs
node tools/phone-review.mjs
```

Add `--sample` to run one pass while tuning. Keep the default three passes
for the report. Add `--check` to enforce the targets on the reference host.
Archive the whole run directory to preserve the exact timings.

The latency check opens five fixed cameras in fresh 1,440 × 900 contexts.
They include a dense city, street, mountain valley, region and world view.
The starting camera rotates between passes. A fresh context resets viewer
state but does not flush the OS file cache. Three 115 px drags and two arrow
pans enter new ground at each camera. Timing begins at file navigation or
pointer/key down and ends on the animation frame after the visible canvas
presents a completed result. The input debounce, worker reply, rasterization
and viewer paint are included. The report separates initial previews,
worker dispatch, delivery and final presentation. It includes all 15 starts
and 75 pans, pooled and per-camera medians, and nearest-rank p95. Check for
a median first complete view below 3 seconds and p95 pan below 750 ms.

The phone check uses a 390 × 844 CSS pixel viewport, a 2× device pixel ratio
and touch emulation. It reports the host separately from Chrome's normal
and 4× CPU throttle settings. This is a desktop emulation. Chrome determines
how much throttling applies to its workers. Each run checks the home view
and a dense city, samples painted pixels, and taps Zoom in. Compare the
first painted overview with a 3 second budget. The complete map arrives later.
For each throttled camera the first run also interrupts a job, uses Stop drawing
and retries at the requested zoom. Review the saved screenshots for legible
roads, water and place labels.

## Retained memory and reuse

```sh
node tools/memory-review.mjs
```

Use `--sample` for a short 48-change check. The normal run keeps one offline
page open for 200 changes. It starts in Halcyon at zoom 16, makes 49 arrow
pans including larger Shift pans, and opens Cedar in the same tab. Three more
legs alternate between the two seeds, ending at the original Halcyon camera.
At this zoom, every step has an exact binary representation. The run disables
accelerated 2D drawing for consistent comparisons and samples RGB values at
every 31st pixel. It checks the digest whenever the camera returns. It also
checks which reversals restore a cached frame and which require a new query
after leaving the three-frame window.

At start and every 25 changes, Chrome collects garbage and measures the page
and all its dedicated workers. The JSON keeps each reading and the totals for
JavaScript heap and backing storage separately, in bytes. These numbers
exclude GPU surfaces and browser process overhead. Compare matching seed
returns as well as the peaks in the middle of each leg.

After each change, the run checks the live workers' seed, cache capacities
and display budgets. It finishes by filling a worker's language boundary
cache, moving its oldest entry to the front and checking eviction and
deterministic regeneration. It then clears world and recent map caches,
rebuilds the first view and delivers a delayed reply from a retired worker.
The current seed, painted view and retry controls must stay unchanged.
The extra eviction, clear and interruption checks follow the 200 changes
and do not affect the retained memory samples.
