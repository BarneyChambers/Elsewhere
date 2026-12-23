# What it takes to ship a world

**Reviewed estimate • 94 / 100** &nbsp; **Target • 95 / 100** &nbsp; **Scope • offline JavaScript game maps**

A player should be able to pick an unfamiliar seed, plan a journey, visit a real entrance, save the game and return to the same street after an update. A developer should be able to export that district and use it without the viewer.

The starting estimate of 62 / 100 is an engineering judgement from 14 December 2026. Use it to prioritise work, with the measured failure rates reported separately. [Review 08](reviews/08/checks.json) sampled 112 views without a continuity conflict, but found 28 residential doors without a ground-level path, three metro stops without a nearby boarding point and three marinas with dry ground. The [realism audit](Realism.md) describes what players would notice. Keep the original samples unchanged when recording a fix.

## Order of work

1. **Protect existing worlds.** Identify a build by its generation rules. Give saved games an offline recovery path. Lock down address, feature and geometry checks before changing more streets.
2. **Finish journeys.** Fit harbours to both coast models. Follow a person from a public street to the correct door, onto a platform and through a transfer. Exercise turn rules, bridges and isolated paths.
3. **Give regions local character.** Vary street history, footprints, growth along routes, farms and drainage. Compare maps with the labels hidden, then restore the labels and check language, names and visual priority.
4. **Test the release as a player and an integrator.** Use the packaged file offline. Cross-check the downloaded data independently. Exercise constrained devices, repeated travel, interruptions and recovery.
5. **Challenge the candidate.** Keep regression examples separate from fresh seeds. Rebuild cleanly and repeat the checks below. Log failures before changing the generator, then draw new holdouts for any retest.

## Scoring

| Area | Baseline | Target | Available |
| :-- | --: | --: | --: |
| Geometry and water | 15 | 19 | 20 |
| Journeys and access | 10 | 17 | 18 |
| Regional realism | 10 | 16 | 18 |
| Saved worlds | 6 | 12 | 12 |
| Exports | 8 | 10 | 10 |
| Performance | 6 | 9 | 10 |
| Usability and recovery | 4 | 7 | 7 |
| Release checks | 3 | 5 | 5 |
| **Total** | **62** | **95** | **100** |

A row earns its full increment once its evidence has been checked on a subsequent candidate. Retest successes in the baseline on new samples before taking credit. Reopen it if a later change breaks the behaviour. The five points beyond 95 are reserved for longer field testing with independent players, game integrations and lower-end hardware. Human judgement still matters for believable geography.

**Release blockers override the score.** Hold a release for a lost or silently changed save, an invalid export, a failed required journey, a reproducible crash or a failed clean build. An intentionally inaccessible place is allowed if the data and directions explain the restriction.

## Acceptance checks

Run `node tools/readiness.mjs` to total the reviewed evidence. `--release` also requires the target and an explicit clearance of the release blockers. The command checks the record. The linked tests and reports provide the measurements.

### Geometry and water

| Check | Points | Evidence | What must work |
| :-- | --: | :-- | :-- |
| coast | 2 | [Reviewed](Release-evidence.md#coast) | Trace both the rendered coast and game terrain in 100 or more marinas, including at least 40 fresh sites. All sampled basins and ferry exits must be wet. Verify dry walks and preserve working berths. |
| seams | 1 | [Reviewed](Release-evidence.md#seams) | Compare at least 100 views, including 30 fresh ones. Record at least 10,000 overlapping features across pans and zooms with no unexplained changes. Show skipped views. |
| crossings | 1 | [Reviewed](Release-evidence.md#crossings) | Test river crossings, grades and dry approaches at 20 or more sites. Reject unmarked walks across open water and bridges that return to the same bank without a valid viaduct. |

### Journeys and access

| Check | Points | Evidence | What must work |
| :-- | --: | :-- | :-- |
| doors | 2 | [Reviewed](Release-evidence.md#doors) | Inspect at least 50,000 residential doors and 100 schools. At least 99.99% of residential doors need a real arrival path. Explain any exceptions. All sampled school walks must end at the wall. |
| turns | 1 | [Reviewed](Release-evidence.md#turns) | Verify legal and prohibited approaches at 100 or more motorway exits, including partial starts and exported turn restrictions. No wrong-way shortcuts. |
| boarding | 1 | [Reviewed](Release-evidence.md#boarding) | Check at least 100 mainline stations and 30 surface metro stops. At least 98% must have a connected boarding point. Explicitly classify any blocked sites. |
| destinations | 1 | Open | Reach at least 98% of 100 sampled public destinations from nearby connected streets. Include shops, civic buildings and parks. Verify that private paths cannot become public shortcuts. |
| multimodal | 2 | [Reviewed](Release-evidence.md#multimodal) | Ship usable public transport and cycling routes. Demonstrate boarding, transfers, alighting and final walks in three different cities, plus a bike trip that avoids prohibited roads. |

### Regional realism

| Check | Points | Evidence | What must work |
| :-- | --: | :-- | :-- |
| streets | 1 | [Reviewed](Release-evidence.md#streets) | Compare the same 12 or more centres with the original street survey. Improve through streets in at least six low-continuity centres while retaining varied layouts. Test at least one new junction family. |
| housing | 1 | [Reviewed](Release-evidence.md#housing) | Distinguish six housing traditions with labels off. Check at least 10,000 homes for compatible materials, valid outlines, correctly placed doors and indoor tenants. |
| growth | 1 | [Reviewed](Release-evidence.md#growth) | Measure building coverage from centre to countryside in at least 12 towns. Compare roads with adjacent open ground, then inspect 20 different farmyards for access and repeated designs. |
| landforms | 1 | [Reviewed](Release-evidence.md#landforms) | Show connected water and terrain at coast, catchment and mountain scales. Follow 20 drainage profiles with no unexplained uphill flows. Inspect estuaries and wetland transitions. |
| services | 1 | [Reviewed](Release-evidence.md#services) | Search local services across all language regions. Test realistic hours, demand, addresses and access at 100 or more businesses. Show new, functional civic or utility sites. |
| labels | 1 | [Reviewed](Release-evidence.md#labels) | Inspect 30 matched views at three or more scales. Check neighbouring languages, route shields, names and points of interest. No duplicated or unreadable priority labels in the accepted set. |

### Saved worlds

| Check | Points | Evidence | What must work |
| :-- | --: | :-- | :-- |
| identity | 2 | [Reviewed](Release-evidence.md#identity) | Identify the actual generator revision in the game API, exports and saves. Two clean builds must agree. A rule change must invalidate the old identity. |
| restore | 2 | [Reviewed](Release-evidence.md#restore) | Round-trip seed, camera, layers and game data offline in at least 20 worlds. Compare restored geometry and feature IDs. Preserve an older playable world across an engine change. |
| integrity | 2 | [Reviewed](Release-evidence.md#integrity) | Reject damaged, malformed and incompatible saves before changing the open world. Exercise a supported recovery path and test it in a fresh browser session. |

### Exports

| Check | Points | Evidence | What must work |
| :-- | --: | :-- | :-- |
| formats | 1 | [Reviewed](Release-evidence.md#formats) | Independently parse OSM XML, GeoJSON, game data and street exports for 20 districts. Validate references, geometry and bounds. A bad file must fail the check. |
| integration | 1 | [Reviewed](Release-evidence.md#integration) | Read an exported district back in an independent game client. Reproduce a journey and a feature lookup, including a small crop, without running world generation again. |

### Performance

| Check | Points | Evidence | What must work |
| :-- | --: | :-- | :-- |
| latency | 1 | [Reviewed](Release-evidence.md#latency) | Measure five camera types including dense urban and world views in a 1,440 × 900 browser. Target a median first complete frame under 3 s and a 95th percentile completed pan under 750 ms on the reference machine. |
| memory | 1 | [Reviewed](Release-evidence.md#memory) | Run 200 camera changes, including seed switches and revisits. Measure retained memory in a repeatable harness and verify cache bounds, eviction, post-clear recovery and absence of stale results. |
| slow | 1 | [Reviewed](Release-evidence.md#slow) | Test an emulated slow processor and a phone-sized viewport. Verify a usable preview within 3 s and working cancel or recovery for interrupted long jobs. Report hardware and emulation separately. |

### Usability and recovery

| Check | Points | Evidence | What must work |
| :-- | --: | :-- | :-- |
| mobile | 1 | [Reviewed](Release-evidence.md#mobile) | Complete exploration, nearby search, directions, inspection and export at widths from 320 to 1,440 pixels. Include touch and keyboard use. Check focus and clipping. |
| recovery | 1 | [Reviewed](Release-evidence.md#recovery) | Trigger a failed worker, interrupted export and invalid input. Give a useful message, retain the world and demonstrate a working retry. |
| engines | 1 | [Reviewed](Release-evidence.md#engines) | Exercise the offline viewer in two browser engines. Check loading, navigation and a generated download without network requests. |

### Release checks

| Check | Points | Evidence | What must work |
| :-- | --: | :-- | :-- |
| clean | 1 | [Reviewed](Release-evidence.md#clean) | Build and test from a clean checkout. Match the distribution to the reviewed source, check documentation links and verify the packaged files by hash. |
| holdout | 1 | [Reviewed](Release-evidence.md#holdout) | Run the final candidate against a fresh set of at least 100 unseen seeds. Retain failures and coverage counts. Any tuning on that sample requires another unseen set. |

## Release decision

**Status • In development**

The [current public access survey](Release-evidence.md#open-findings-for-destinations) found five unreachable destinations in 180 attempts on generator `b577f6796e6b`. Keep the release open until the street-to-door and park results meet the 98% target on the original set and a fresh sample.

Keep a release candidate tied to its generator identity. Cite the tested build, sample definition, observed counts, timings and remaining exceptions with each reviewed result. A passing unit suite alone cannot decide visual realism.

[Map reviews](reviews/) · [Performance](Performance.md) · [Validation](Validation.md) · [Current issues](https://github.com/BarneyChambers/Elsewhere/issues)
