# Visual checks

[Browse the comparisons](reviews/) or open [the interactive gallery](reviews/index.html) in a local checkout. The divider shows two Elsewhere renders of the same location. **OpenMapTiles reference** opens the independently hosted real place. **Explore this view** loads your current version of Elsewhere, which may have changed since the comparison.

## Look up a finding

Use **Find a check** or press **/**. Search by number, place, seed or a phrase such as `bus platform`. Press Enter for the first match, or use the arrow keys to choose a different result. The gallery groups multiple reports of the same issue under its number.

- **Close-up** opens an extra camera chosen to show a specific finding. For example, try `#46` to inspect an enclosed pool at street scale.
- **Back to scene** returns to the wider sample and its other issues.
- **Awaiting check** shows reports without a recorded result. The archive is a snapshot. Follow the issue link for current GitHub status.

A link ending in `#03/06-coast/46` records the review, the original scene and the finding. It will open on the same detail in another checkout with those files.

## Reproduce a review

From the root of the checkout, list the ten cameras for a review.

```sh
node tools/review.mjs 2
```

To capture the same locations, build the viewer and run the command with a fresh output directory. This optional step uses Playwright with a local Chrome installation. The viewer itself has no Playwright dependency.

```sh
node tools/build.mjs
node tools/review.mjs 2 qa/review-02
```

The command opens the offline HTML file with networking disabled. It waits for the complete map response, embedded fonts and two animation frames. A preview cannot count as a finished render. It checks the seed and coordinates in the address bar before saving each 1280 × 820 PNG. The output includes the cameras and SHA-256 hashes for the viewer and images. Tiny differences in text and edge antialiasing are possible across captures.

Use `node tools/review.mjs 7 qa/replay-07 --replay` to include earlier fixes, with the same list of locations as the continuity check. It includes the ten original cameras for review 7 and problem locations from older reviews. Each earlier close-up must have a follow-up revision. Where a review predates close-ups, the relevant original scene stands in for them.

Each browser capture checks the text that reaches the canvas. The run fails if a missing value would print as `undefined`, `null`, `NaN` or `[object Object]`, or if a text coordinate is invalid. It still takes visual inspection to tell whether a real name is correct or well placed.

### Detect unintended changes

Run `tools/review.mjs` on the same archived cameras before and after a change, keeping each capture in its own directory. Both builds should use the same browser, fonts and display scale. For example, keep the first capture in `qa/before`. After rebuilding the app, run the following.

```sh
node tools/review.mjs 7 qa/after --replay
node tools/compare-reviews.mjs qa/before qa/after
```

The comparison pairs matching seed, coordinates and zoom and verifies the PNG hashes in both camera manifests. It skips the 65-pixel header and checks the full 1280 × 755 map, including controls. Each reported rectangle gives left, top, right and bottom pixels in the original screenshot. A change of at least 20 out of 255 in any colour channel flags that pixel. This catches single-pixel details and ignores small antialiasing changes. Different browser or font versions can still produce many flags.

Add `--json` for the count of pixels with any RGB change, the largest change and the flagged rectangle per camera. Use `--strict` to return a failing exit code for a flagged image when a speed or cleanup change should preserve the picture. For an intentional change, look inside the rectangle and follow up with the route, data or export check. For example, the ferry in review 6 was present in the data, but the sea covered the line. Reordering the drawing changed 660 pixels in the island close-up.

## Pick a fresh sample

A number without a saved manifest draws ten new cameras. A stable hash of the number and slot chooses each seed. The location, direction, distance from the subject and zoom also use seeded draws. To avoid a gallery of mostly water or empty countryside, the sample deliberately covers several scales and settings. Locations include unconstrained coordinates, remote settlements, coastlines, metropolitan districts and detailed streets. The transport slot rotates between airports, stations, junctions and rivers when available.

A draw never depends on the resulting image. Preserve the uninteresting scenes too. When a manifest exists, its saved coordinates take precedence. The same road or building can move between engine versions.

## Compare a pair

Choose a real place with similar terrain, urban scale and transport context. Use the [OpenMapTiles preview](https://openmaptiles.org/styles/) at approximately the same ground resolution. Elsewhere uses `100000 / 2^zoom` metres per screen pixel. For a preview with 512-pixel tiles, use `40075016.686 × cos(latitude) / (512 × 2^zoom)`, with latitude in radians. The two zoom numbers can be quite different. The preview and the offline map use different styles, so compare hierarchy, geometry and useful detail.

Check the generated features as well as the screenshot. A missing icon can mean a collision, a zoom threshold or a missing point in the data. Record a reproducible finding against a specific build. Include the camera, evidence, reference URL, proposed change and pass conditions. Reuse an existing issue if the cause is already covered. Link the live reference and keep the original generated screenshots in the repository.

After the fix, repeat the same camera. Test an adjacent area, one zoom on either side and any affected search, routing and export paths. Confirm the issue's pass conditions in the data even if the change is too small to see at the original scale.

## Look beyond the ten screenshots

[Map checks](reviews/checks.html) adds data to the visual comparisons. Select **Fixed sites** to follow the same 119 places across releases. Switch to **Fresh sites** to check a different set of settlements. Choose a row to see the original report, the detection rule and a selection of flagged examples. **Open map** loads the current viewer at a sample coordinate. Some checks concern data that cannot be seen directly at that scale. The build link identifies the saved survey.

- **Settlement checks** count the relevant objects in targeted samples. For example, a station with no platform vertex within 100 m deserves a closer look. A station with a nearby platform still needs a walkable connection. Large villages can have tall housing. The checks help decide what to investigate.
- **Tile checks** compare a single fresh query with the four game chunks around the nearest corner. When records disagree, the check clips both shapes to the same area to avoid reporting differences offscreen. It compares coordinates, holes and tags by feature ID. A feature can cross more than one chunk.
- **Zoom checks** follow named places, stations and landmarks one level closer. From zoom 14 they also follow buildings, railways and roads. New detail is allowed. Country and province labels have intentional cutoffs. The checks omit views without comparable features from the denominator.
- **Replays** use the cameras of previous fixes. When a review predates close-ups, the wider problem scene is used. Replays check continuity. The issue-specific tests still check whether the original defect has returned.

The same build should keep the fixed coordinates. Check the denominator too. Losing half the stations could reduce the number of missing platforms. Fresh samples use different seeds and settings each round, so their percentages can vary even if the code stays the same. These are targeted samples of a virtual world.

Run a single check from a checkout. Each command accepts `--json` for the full measurements. The numbers below select 24 fixed seeds, 20 new settlement seeds in series 7 and 30 extra cameras for review 7.

```sh
node tools/settlement-audit.mjs --fixed
node tools/settlement-audit.mjs 20 7
node tools/continuity-audit.mjs 7 30 --archive
```

For a complete survey, use `node tools/review-checks.mjs 7`. Substitute a new recorded review number and add `--save` to store a compact report in that review's folder. Saving checks the Git revision before and after the run and preserves existing results. Rebuild the gallery to make a new report available offline. Review 7 records the original generator at `4db4f21`, measured against the archived camera list. Earlier reviews have screenshots and issue records.

## Update the gallery

Each numbered folder in [reviews](reviews/) has a `locations.json` manifest, a Markdown report and ten original WebP screenshots. Add the follow-up images with the same filename suffixed by `-after` and record the follow-up revision. An optional [closeups.json](reviews/03/closeups.json) records individual diagnostic cameras and the source revision for their first images. To add a comparison, render the same 1280 × 820 camera, save the new WebP with the `-after` suffix and enter the new revision in that view's `revision` field.

When an extra check uses a different baseline, set `original` on the individual view. It overrides the default revision for that round. For example, [the field walk](reviews/04/field-walk-after.webp) checks access while the camera stays fixed. The path planner test reproduces it by switching between walking and driving with the same endpoints.

Rebuild the local catalogue and run the optional offline browser checks.

```sh
node tools/build-reviews.mjs
node tools/build-reviews.mjs --check
node tests/reviews.cjs
node tests/checks.cjs
node tests/routes.cjs
```

These tools only inspect and render local files. They never contact GitHub or collect third-party tiles.
