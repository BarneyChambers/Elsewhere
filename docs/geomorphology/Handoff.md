# Terra Omnia handoff

**Current work.** The Halcyon rockslide now spreads into overlapping lobes and shares a settled deposit with the map, profiles, rock contacts and terrain mesh. The four closed basins share a bed and shoreline. All four basin visits have paired checks. The ocean survey now resolves shelf breaks and mineral chimneys. [Mountain lake outlets](../Headwaters.md) now span adjacent catchments and share a water level with the game. Check downstream transport and seasonal storage next. Preserve the irregular road banks, mixed urban and rural road surveys, foothills and cliff exposures.

## What is in the build

| System | Working behaviour | Limits |
|---|---|---|
| Regional geology | Seeded tectonic context, flexure, climate, wind and material influence candidate formation sites. Fourteen seafloor concepts have sampled depth evidence and an interactive map inspection. | The regional fields are procedural approximations. The game shades shallow water and checks contact against the streamed bed. The profile is a vertical section. No diving mode, ocean transport or vent chemistry. |
| Wind | Six dune forms, a deflation basin and a yardang have distinct profiles and visits. | Sediment supply and migration history are proxies. Extend to connected mobile and stabilised fields. |
| Rock volumes | Eleven visits cover eight karst forms, a sandstone arch, a lava tube and a granite adit. Shared floor, ceiling and roof geometry serves traversal and sections. | One overlying rock interval per horizontal point. The drained volumes and hydraulic karst routes remain separate. |
| Structure | Twenty validated models include fault blocks, folds, structural basins and jointed cliffs. Sections, marker horizons, exposure and fill share a local frame. | Regional context limits occurrence. The engine does not reconstruct geological time or balance an entire mountain chain. |
| Gravity | Eighteen models reconstruct the source slope, integrate erosion and deposition, account for bulking and reject movements without a net energy drop. Angular blocks can obstruct travel. | All eighteen have reviewed visits and in-game photographs. The automated flight review covers three of them. The finite grid approximates a static deposit. |
| Closed water | A kettle, an internally drained lake, a maar and a playa have one bed apiece, low, current and high stages, and a surveyed sill. | Static elevations and loss mechanisms stand in for groundwater, evaporation and infiltration. There is no overflow or river discharge here. |
| Everyday terrain | Rolling divides, hollows and foothills share site constraints. Road sections expose the cut, fill, verge and centre height in the atlas. The worker uses the same section for local terrain and the horizon. | Relief varies by setting. Check ordinary drives, suburban edges and stream crossings as well as scenic overlooks. Exact coordinates for the player's sunset screenshot were unavailable. |

The [coverage dashboard](Coverage.md) counts **1,722 distinct concepts** at this checkpoint. There are 1,590 catalogued only, 1 integrated, 56 rendered, 14 playable and 61 validated. No record stops at modelled or generated. The 1,268 records from [USDA GDS v5](https://www.nrcs.usda.gov/sites/default/files/2022-10/GDS_v5.pdf) include 643 choice-list terms. They include descriptors, synonyms and processes. Families overlap. Counts do not measure a percentage of playable landscapes.

Use [the source ledger](gds.json) for one-based evidence across 208 PDF pages, [relationships](relationships.json) for extensions and dependencies, and [validation](validation.json) for reviewed addresses. Classification still needs review of compound glossary mentions, synonyms with several meanings and cross-family dependencies. Keep the natural fluvial sense of `cut-and-fill` separate from an engineered `road-cut`. The dashboard is conservative. A missing renderer reference can mean a shared adapter awaits a subtype visit.

## Revisit the settled slope

Run this from a clean atlas checkout using Node with ES modules. East and south are horizontal metres. The game puts elevation between them.

```js
import { World, formationSample, formPoint } from './src/index.js'
const w = new World('Halcyon')
const s = w.formation('formation/224/-175/rockslide')
console.log(w.generatorId, s.p, s.slide)
const p = formPoint(s, 176, 15)
console.log(formationSample(s, ...p, s.level), w.groundAt(...p))
console.log(w.formationSection(s.id, { samples: 129 })[64])
```

The slide centre is **2,237,100 east, −1,737,310 south**. Append the following to the offline game HTML URL to repeat the diagnostic flight. Leave pointer capture off for automated work.

```text
?capture=off#seed=Halcyon&x=2237159.342&y=-1737004.714&alt=1121&yaw=349&pitch=-39.678&fov=57&clock=545&sky=Clear&level=1
```

Use the atlas Geomorphology view and the game's formation cards to compare the same ID. Use `w.formationExamples(model, { attempts: 66000, limit: 2 })` for other candidates. Search can legitimately return an empty array. Never force a candidate into a showcase.

| Seed | East, south in metres | Regression to protect |
|---|---|---|
| Halcyon | −34638.468, −41544.719 | Deep cut. Compare `earthworkAt`, wheel contact and the distant mesh. Inspect litter near −34624, −41564 across the sector boundary. |
| Ember-Field | 4502.481, −41656.133 | Secondary road, the closest comparison to the reported flat sunset. Use cloudy weather and 17:51. Preserve frontage and grade the rural reach. |
| Ember-Field | 49414.955, −37259.512 | Trunk road, graded bank and stream approach. Keep the original bridge, ramp and water beneath it. |
| Viridian | −39847.911, 40058.392 | Follow the N11 crest from driving height and compare it with a cross-slope section. |
| Nacre | −20451.011, 56483.786 | Motorway in open country. Check long sightlines, fields and plants at both shoulders. |
| Salt-1X5H1H9 | 3227799, −8911176 | Castilete. Check intermediate town streets, lamp sequence, speed boundary and approach grades before leaving town. |

## Settled slopes

The [runout solver](../../src/runout.js) moves only the loose layer. Ten models use an equal-area grid with a material grade adjusted for age and moisture. The limit varies by model. These are art and simulation parameters. They do not estimate real-world hazards. The slump block under a complex landslide stays fixed. Adjacent packets use the same local frame and cache four evaluators. Worker messages carry the small survey, so a cold clone can reconstruct its deposit independently.

The [mass movement regression](../../tests/mass-movement.test.js) samples 125 × 110 points across ±0.60 and ±0.54 of the half axes, taking a 1 m central difference along each axis. Count only net fill with at least 0.18 m of deposit. The old Halcyon survey had 715 of 2,821 samples above 0.83 m/m with a peak of 3.388. The settled survey has 0 of 4,157, peak 0.824. Four independent rockslides in Viridian, Nacre, Drift-Frost and Ember-Field also had no samples above 0.83. This threshold tracks the regression. It does not constrain exposed cliffs or intact blocks.

For Halcyon the integrated cut is about 727,500 m³. Bulking raises that to 958,202 m³ of deposit. The centroid drops 23.94 m. The grid front reaches 326 m downstream of the centre. The last sweep leaves 0.0002 m/m of transferable excess grade. The field in `slide.settlement` exposes grid spacing, model grade, iterations, final excess, downslope front, volume and drop during relaxation. Its `moved` value counts every transfer, so the same grain can contribute multiple times.

### Field review

Check the game’s clast contact bodies, vegetation and horizon. Revisit in high and low sun at ground height and from the quoted flight. Watch for checkerboard light, abrupt vegetation holes and floating fragments.

The remaining fourteen slide and debris visits have saved addresses in [validation](validation.json) and in-game viewpoints. The game measures terrain detail using the full viewing distance in flight. Its visual review retains comparison tolerances and eight frames at each of three sites.

## A shared model for closed water

The [survey](../../src/closed-water.js) places new sites after the existing landform offers. Streets, river lines, power reservoirs, protected areas, settlements and other local surveys reserve their space first.

Each site has one profile. A wedge coordinate rises from the centre through a shelf to the seasonal high stand. Its value is linear across each bank segment, including the gaps between survey vertices. The same coordinate drives the [vector map](../../src/form-survey.js), the terrain, sections and the game depth grid. The internally drained lake has one island, retained as a hole at every wet stage. The dry pan shows only its high-water mark at the current stage.

The largest possible normalised high radius is 0.391 × 1.125 × (1 + 0.101 × 2.12), less than 0.535. The enclosing ellipse has radius 0.62. At every point on that ellipse the height equals the spill datum plus a positive coefficient times one minus the cosine of the angle from the downhill axis. The minimum therefore lies exactly on the axis, including between the radial probes. Any outside slope below the datum remains dry.

Pass `{ lakeStage: 'low' }`, `'current'` or `'high'` as a world option to compare the same site. The stage stays fixed for that world. `contextAt` supplies the closed catchment, `watercourseAt` returns signed distance in metres to the nearest bank, and `drainageIn` adds active lake polygons to the local river survey at zoom 12 and higher. Still water contributes no edge to the flow graph. The [regressions](../../tests/closed-water.test.js) include Halcyon and Viridian, alternate query orders and intact island holes in GeoJSON. The game uses the same floor at the two-metre terrain vertices. Interpolated contacts between vertices can differ slightly from the analytical curve.

The shapes draw on [NPS kettle pond formation](https://www.nps.gov/caco/learn/nature/lakes-and-ponds.htm) and [NPS maar and tuff ring profiles](https://www.nps.gov/articles/000/maars-and-tuff-rings.htm). [USGS closed-basin hydrology](https://pubs.usgs.gov/publication/pp412) informs the distinction between local loss and outflow. [USGS playa observations](https://pubs.usgs.gov/of/2004/1007/playas.html) inform the exposed salt and clay floor. Sizes, stage ranges and occurrence rules are game parameters.

## Remaining work by family

The following is a dependency order for further work. The [machine-readable graph](relationships.json) and generated coverage report give the full term list and evidence gaps.

| Family | Highest-value unresolved work |
|---|---|
| Tectonic | Connect ranges, shields, cratons and margins to regional uplift and denudation. Couple fracture-controlled drainage and bedding across adjacent local surveys. |
| Fluvial | Extend the existing drainage, waterfall and sediment systems. Check monotone stage and discharge through splits and joins. Distinguish braided and anastomosing reaches, cutoffs and oxbows, fans and deltas, terraces, spring heads, slot canyons and undercut falls. |
| Glacial and periglacial | Tie an ice-flow field to accumulation, overdeepening, cirques, hanging valleys and moraines. Feed outwash, eskers, drumlins and kettles downstream. Add patterned ground, pingos and thaw scars. |
| Aeolian and arid | Couple dunes to supply, deflation, shelter and stabilisation. Add sand sheets, loess, pavements, ventifacts, alluvial aprons and ephemeral washes. |
| Karst | Link recharge, sinking reaches, existing conduits and springs to walkable volumes. Support stacked branches, flooded sumps, dissolution textures, travertine and evaporites. |
| Volcanic and geothermal | Extend the lava tube to a parent vent or flow. Separate shields, composite cones, cinders, domes, fissures and collapse structures. Derive lava, ash, lahars and geothermal deposits from that history. |
| Coastal | Use tide, wave exposure, drift and relative sea level to connect cliffs, platforms, spits, barriers, estuaries, lagoons and tidal creeks. Reuse the volume machinery for arches and sea caves. |
| Submarine | Both apps read the same bed for shelf breaks, submerged canyons, fans, ridges, trenches and vent mounds. See [survey tests](../../tests/bathymetry.test.js). In Halcyon, inspect the map centre at x −565356, y −2735650 for a 3,935.00 m deep canyon. The game samples the signed bed every 2 m, clips submerged casts to its triangles and keeps the sea surface at zero. |
| Hillslope and weathering | Finish the fourteen visits above. Work on tors, differential weathering, rock pits, scarps, ledges, exfoliation and bedrock-controlled fragments. |
| Lakes and wetlands | After the closed-water slice, add fault and crater lakes, ribbon lakes, thermokarst, seasonal flats, lake terraces and delta margins. Connect bogs, fens, marshes and swamps to water table and sediment. |
| Biogenic | Separate living cover from persistent relief. Model peat accumulation, root erosion, stabilised ridges, organic islands, mangrove trapping and reef growth. |
| Impact | Distinguish natural meteorite scars from the anthropogenic GDS sense. Model rim, ejecta, breccia, melt and later erosion together. |
| Human | Link cut and fill to quarries, pits, spoil, tailings, reclamation, reservoirs, terraces and underground workings. Protect occupied lots, doors, rail beds, bridges and working water routes. |

## How to deliver a change

1. Read both repositories' `AGENTS.md` and code maps. Start with clean, paired checkouts. The independent atlas owns geography. The game's `Elsewhere` submodule feeds the world worker and embedded atlas. Preserve the previous three offline HTML files under their generator identity before a revision change. Older saves require a compatible build.
2. Add the failing atlas and game cases. For a new module update the offline packer, public exports, both code maps, [implementation evidence](../../tools/geomorphology.mjs) and the field guide. Make address tests resolve through the production pipeline. Compare identical coordinates at different crop sizes and after eviction.
3. In the atlas run `node tools/build.mjs`, `node tools/geomorphology.mjs --game ../Elsewhere-3D --write`, then `node --test`. Stage the intended files including the regenerated identity. Run `node tools/codemap.mjs` and commit. Use `node tools/pair.mjs --stage` to advance the game's gitlink. Supply the partner path if it is not configured.
4. In the game run `pnpm build`, `pnpm guide`, `pnpm lint`, `pnpm test`, and `pnpm codemap:check` with intended files staged. Check `pnpm atlas:check` before the update and after committing the game with its gitlink. Run `pnpm codemap` again after the commit.
5. Capture real game pictures of **each** tested component for the player, with seed, stable ID, generator revision, east, south, elevation, direction, pitch, lens, clock and weather. Show a driving or walking view and a wider view where useful. Use the same lens and weather on matched comparisons. Save original PNGs, attach reviewed field-card views in `assets/formations` and record validation evidence in the next paired atlas change. A pretty picture alone is insufficient.
6. Inspect timings on the same machine and seeds before and after. Include zoom 7, 12 and 19, cold and warm terrain, a 3 × 3 sector block, transfer bytes and contact checks. Include a city and ordinary roads as well as the affected formations. CPU generation time cannot establish frame rate.
7. From the atlas run `node tools/pair.mjs` then `node tools/publish-pair.mjs`. If a remote advances, fetch and integrate its commits and rerun the relevant checks. Publish only when authorised, using `node tools/publish-pair.mjs --push` and verify with `node tools/pair.mjs --remote` plus the game's `pnpm atlas:check --remote`. Never force an update.

The [full geography notes](../Geography.md) cover scientific sources, the PDF import and data contracts. Use `node tools/geomorphology.mjs --game ../Elsewhere-3D --check --json` to inspect the evidence and gap lists. Keep proposed, integrated and validated work separate in progress reports.
