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

## Pick a fresh sample

A number without a saved manifest draws ten new cameras. A stable hash of the number and slot chooses each seed. The location, direction, distance from the subject and zoom also use seeded draws. To avoid a gallery of mostly water or empty countryside, the sample deliberately covers several scales and settings. Locations include unconstrained coordinates, remote settlements, coastlines, metropolitan districts and detailed streets. The transport slot rotates between airports, stations, junctions and rivers when available.

A draw never depends on the resulting image. Preserve the uninteresting scenes too. When a manifest exists, its saved coordinates take precedence. The same road or building can move between engine versions.

## Compare a pair

Choose a real place with similar terrain, urban scale and transport context. Use the [OpenMapTiles preview](https://openmaptiles.org/styles/) at approximately the same ground resolution. Elsewhere uses `100000 / 2^zoom` metres per screen pixel. For a preview with 512-pixel tiles, use `40075016.686 × cos(latitude) / (512 × 2^zoom)`, with latitude in radians. The two zoom numbers can be quite different. The preview and the offline map use different styles, so compare hierarchy, geometry and useful detail.

Check the generated features as well as the screenshot. A missing icon can mean a collision, a zoom threshold or a missing point in the data. Record a reproducible finding against a specific build. Include the camera, evidence, reference URL, proposed change and pass conditions. Reuse an existing issue if the cause is already covered. Link the live reference and keep the original generated screenshots in the repository.

After the fix, repeat the same camera. Test an adjacent area, one zoom on either side and any affected search, routing and export paths. Confirm the issue's pass conditions in the data even if the change is too small to see at the original scale.

## Update the gallery

Each numbered folder in [reviews](reviews/) has a `locations.json` manifest, a Markdown report and ten original WebP screenshots. Add the follow-up images with the same filename suffixed by `-after` and record the follow-up revision. An optional [closeups.json](reviews/03/closeups.json) records individual diagnostic cameras and the source revision for their first images. To add a comparison, render the same 1280 × 820 camera, save the new WebP with the `-after` suffix and enter the new revision in that view's `revision` field.

When an extra check uses a different baseline, set `original` on the individual view. It overrides the default revision for that round. For example, [the field walk](reviews/04/field-walk-after.webp) checks access while the camera stays fixed. The path planner test reproduces it by switching between walking and driving with the same endpoints.

Rebuild the local catalogue and run the optional offline browser checks.

```sh
node tools/build-reviews.mjs
node tools/build-reviews.mjs --check
node tests/reviews.cjs
node tests/routes.cjs
```

These tools only inspect and render local files. They never contact GitHub or collect third-party tiles.
