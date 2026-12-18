# Standalone browser review

Run `node tools/build.mjs` at the atlas root before these checks. They use the local
`Elsewhere.html`, fresh headless browser contexts, disabled capture and offline
networking. Each run writes a new directory under `dist/review/`. Keep the JSON
report with the screenshots. Its revision, generator ID, SHA-256 of the exact HTML
and browser versions identify what was exercised. A dirty checkout is marked.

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
