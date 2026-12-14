# Visual checks

[Browse the comparisons](reviews/) or open [the interactive gallery](reviews/index.html) in a local checkout. The divider shows two Elsewhere renders of the same location. **OpenMapTiles reference** opens the independently hosted real place. **Explore this view** loads your current version of Elsewhere, which may have changed since the comparison.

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

Each numbered folder in [reviews](reviews/) has a `locations.json` manifest, a Markdown report and ten original WebP screenshots. Add the follow-up images with the same filename suffixed by `-after` and record the follow-up revision. Rebuild the local catalogue and run the optional offline browser check.

```sh
node tools/build-reviews.mjs
node tools/build-reviews.mjs --check
node tests/reviews.cjs
```

These tools only inspect and render local files. They never contact GitHub or collect third-party tiles.
