# Terra Omnia handoff

**Start at the snow-covered rockslide in Halcyon.** It exposes the main remaining realism problem. A slide can conserve material, follow a real downhill gradient and still leave an implausibly steep pile. Preserve the irregular road banks, mixed urban and rural road surveys, foothills and cliff exposures already in the shared world.

This checkpoint ends with rolling countryside and weathered road cuts integrated with the foothills, street junctions and architectural surveys on main. The next two jobs are to finish the contact between loose debris and its host slope, then give closed lakes a shared water level, bed and bank. Neither proposed extension is in the live generator.

## What is in the build

| System | Working behaviour | Limits |
|---|---|---|
| Regional geology | Seeded tectonic context, flexure, climate, wind and material influence candidate formation sites. Twelve seafloor concepts have depth evidence. | The regional fields are procedural approximations. Ocean-floor rendering and physical parity need a separate pass. |
| Wind | Six dune forms, a deflation basin and a yardang have distinct profiles and visits. | Sediment supply and migration history are proxies. Extend to connected mobile and stabilised fields. |
| Rock volumes | Eleven visits cover eight karst forms, a sandstone arch, a lava tube and a granite adit. Shared floor, ceiling and roof geometry serves traversal and sections. | One overlying rock interval per horizontal point. The drained volumes and hydraulic karst routes remain separate. |
| Structure | Twenty validated models include fault blocks, folds, structural basins and jointed cliffs. Sections, marker horizons, exposure and fill share a local frame. | Regional context limits occurrence. The engine does not reconstruct geological time or balance an entire mountain chain. |
| Gravity | Eighteen models reconstruct the source slope, integrate erosion and deposition, account for bulking and reject movements without a net energy drop. Angular blocks can obstruct travel. | Four visits have reviewed evidence. The remaining fourteen need visual and physical review. Source volume alone cannot guarantee a believable toe. |
| Everyday terrain | Rolling divides, hollows and foothills share site constraints. Road sections expose the cut, fill, verge and centre height in the atlas. The worker uses the same section for local terrain and the horizon. | Relief varies by setting. Check ordinary drives, suburban edges and stream crossings as well as scenic overlooks. Exact coordinates for the player's sunset screenshot were unavailable. |

The [coverage dashboard](Coverage.md) counts **1,722 distinct concepts** at this checkpoint. There are 1,596 catalogued only, 12 generated, 15 integrated, 56 rendered and 43 validated. No record stops at modelled or playable. The 1,268 records from [USDA GDS v5](https://www.nrcs.usda.gov/sites/default/files/2022-10/GDS_v5.pdf) include 643 choice-list terms. They include descriptors, synonyms and processes. Families overlap. Counts do not measure a percentage of playable landscapes.

Use [the source ledger](gds.json) for one-based evidence across 208 PDF pages, [relationships](relationships.json) for extensions and dependencies, and [validation](validation.json) for reviewed addresses. Classification still needs review of compound glossary mentions, synonyms with several meanings and cross-family dependencies. Keep the natural fluvial sense of `cut-and-fill` separate from an engineered `road-cut`. The dashboard is conservative. A missing renderer reference can mean a shared adapter awaits a subtype visit.

## Reproduce the problem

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

## First change to make

1. Add a failing case to `tests/mass-movement.test.js`. Sample the rockslide deposit every few metres in both local directions. Keep the exposed headwall and coherent slabs separate from mobile material. Also test the deposit in world coordinates after sector unload and reload.
2. In `src/mass-movement.js`, break up the intact raised wedge. Let successive lobes spread beyond the chute. On a bounded grid in the site frame, transfer only available sediment to lower neighbours where the free surface exceeds a material-dependent slope. Keep the eroded base fixed. Measure conserved volume, final toe, energy loss, residual gradient and runtime. Reference measurements of [talus slopes in USGS Professional Paper 235](https://pubs.usgs.gov/pp/0235/report.pdf#page=17) can guide calibration. Avoid treating one threshold as universal.
3. On the pre-merge terrain, a 125 × 110 survey over ±0.60 and ±0.54 of the two half axes, with a 1 m central difference, found **26%** of samples with deposit ≥0.18 m and net fill above a gradient of 0.83. The peak was **3.37 m/m**. These values identify a regression, not a physical safety rule. Re-measure on the current pin and at unseen seeds. Require conservation, lower final potential, no new edge discontinuities and a plausible downslope apron in snow and in bare terrain.
4. Rebuild the atlas contours and sections from the settled field. Recheck `runoutClasts`, the game’s `src/talus.js`, its contact bodies, `src/geomorphology.js`, `src/flora.js` and `src/panorama.js`. Revisit in high and low sun at ground height and from the quoted flight. Watch for checkerboard light, abrupt vegetation holes and floating fragments.
5. Review the other outstanding visits. They are `translational-slide`, `rockslide`, `slump-block`, `debris-flow`, `earthflow`, `talus-cone`, `colluvial-fan`, `creep-terrace`, `terracettes`, `debris-avalanche`, `lateral-spread`, `complex-landslide`, `block-glide`, `mudflow`. Each already has a survey ID. Update the evidence only after the paired checks and the actual visit.

## A shared model for closed water

Start with a kettle, an internally drained lake, a maar and a dry playa. Before adding more types, make one authoritative water surface drive the map, exported polygons, 3D mesh and swimmer. Investigate [USGS closed-basin hydrology](https://pubs.usgs.gov/publication/pp412), [glacial deposits and kettles](https://pubs.usgs.gov/gip/capecod/textglacial.html) and the [NPS description of maars and tuff rings](https://www.nps.gov/articles/000/maars-and-tuff-rings.htm).

- **Siting.** Extend `src/landforms.js` without perturbing the existing offer order or IDs. The current 9,952 m cells bound local sites to a maximum radius of 1,380 m. Check the complete rim, intervening saddles, existing watercourses, roads, inhabited sites and protected areas. Resolve the inherited catchment and any outlet before allowing inundation. Preserve the order between site planning and finished ground in `src/grade.js`. Avoid recursion from a water query back into road planning.
- **Water and floor.** Define a bed, a water surface, a signed bank distance in metres and a stage range. Keep the low, current and high stages ordered below a verified spill level. Any below-stage region disconnected from the intended basin needs its own justification. A sampled ring alone can miss a low saddle. A dry floor may have a high-water mark. Distinguish evaporation and infiltration from overflow. Keep still water out of the river flow graph unless there is a real connection.
- **Atlas.** Carry water through `formationSample`, `formationTerrain`, `World.watercourseAt`, habitat and drainage queries, `src/form-survey.js`, `src/relief.js` and the atlas inspector. Closed shore contours must preserve holes and islands. A section should show the bed and horizontal water line. Check exports and map crops on both sides of a narrow shoreline.
- **Game.** Read the shared datum and depth in `src/relief.js`, `src/tiles.js`, `src/riverbed.js`, `src/shore.js` and `src/space.js`. Avoid cutting the same bed again in `src/basins.js`. Cover banks without a flow vector. Test standing, wading, swimming, under-water contact, visibility at distance, dry vegetation, reflections, the survey card and a safe walk start above high water.
- **Acceptance.** Exercise a basin centre, exposed shelf, island, shallow inlet, rim, external slope and a sector seam. Check positive and negative coordinates, independent query order, cold caches, zoom, save reload and measured worker time. Keep routing coherent across seasonal stages. Add representative examples in at least two seeds.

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
| Submarine | Bring the canonical depth query into streamed terrain, contact and inspection. Resolve shelf breaks, submerged canyons, fans, ridges, trenches and vents without generating a second seabed. |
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
