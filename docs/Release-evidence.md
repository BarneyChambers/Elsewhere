# Release evidence

[Scoring rules](Readiness.md) · [Reference views](reviews/) · [Original realism audit](Realism.md)

The measurements below describe a particular candidate and sample. Reopen a check in the [release plan](Readiness.md) if its underlying behaviour changes. Keep negative results with the corresponding follow-up so it is possible to see why the rule changed.

## coast

**Reviewed on 14 December 2026** · [Candidate 5248e8b](https://github.com/BarneyChambers/Elsewhere/tree/5248e8bac0106090399dde181e9587de1db9db03) · [Survey code](../tools/harbour-audit.mjs)

A street-scale chart interpolates between samples 50 metres apart. A narrow spit can fall between them. Near a conflict the harbour planner now draws a finer shoreline and intersects it with the water visible on the map. It tries other breakwater roots, shortens decks before the opposite shore and moves landings along the waterfront until the whole approach stays dry.

| Set | Seeds | Full basins | Water samples | Piers with a joined walk | Failed marinas |
| :-- | --: | --: | --: | --: | --: |
| 1 · calibration | 72 | 142 | 2,579,454 | 708 | 0 |
| 2 · fresh | 72 | 135 | 2,486,757 | 673 | 0 |
| 3 · fresh | 72 | 129 | 2,273,139 | 639 | 0 |

Two independently drawn sets provided **264 fresh marinas, 4,759,896 water samples and 1,312 pier walks**. Across those 288 potential sites, 24 had no full basin. Of those 24, 17 already lacked a full basin at [the baseline](https://github.com/BarneyChambers/Elsewhere/tree/f15b80fdae17d6e9112f387897f9f1251912544f). All seven that changed had previously failed the same checks. All 171 formerly passing marinas retained their berth counts.

The initial calibration found a wall grazing land along two metres at `Harbour-126b7bef5b`. [Its regression test](../tests/harbour-audit.test.js) also disconnects a walk deliberately to check the detector. The two fresh series ran after the repair. An earlier [five-site regression](../tests/marina-shore.test.js) covers the narrow spit, curved approaches and offshore islands.

```sh
node tools/harbour-audit.mjs 72 1
node tools/harbour-audit.mjs 72 2
node tools/harbour-audit.mjs 72 3
node --test tests/harbour-audit.test.js tests/marina-shore.test.js tests/pier-shore.test.js tests/passenger-ferries.test.js
```

The basin check samples every two metres inside the polygon. Walks and ferry channels are checked every metre and at the last vertex. Decks and walls cross the uncertain shoreline, so their overwater checks start 26 metres from the root and always include the tip. These tests establish local geometry. The journey checks separately cover routing from town to the landing.
