# Plots a game can use

A street map can show an apartment block with a café at ground level. A game also needs to know which plot contains it, which entrance it uses and whether two buildings belong to one industrial holding. `world.parcelsIn` returns those relationships for ordinary frontage buildings. Asking for the normal map does not create a separate plot layer.

```js
import { createWorld } from './src/index.js';

const world = createWorld('Halcyon');
const frame = [316500, 69050, 316990, 69440];
const plots = world.parcelsIn(frame);
const lane = plots.filter(p => p.address?.street === 'Millbrook Lane');
for (const plot of lane) {
  console.log(plot.holdingId, plot.address.number, Math.round(plot.floorArea));
}
```

The frame uses metres, with east and south positive. At revision `8e032eb` the example returned 30 plots, two on Millbrook Lane. Treat the counts as observations from that version. Keep the seed and generator revision with your save.

## Which part of the map owns a plot?

The building pass allocates space on a real street frontage. A plot starts with the accepted building and expands inside the block, taking neighbouring buildings, paths, gardens and existing claims into account. The complete block is considered before filtering for the requested window. Shared approaches can leave a strip outside any saleable plot.

A plot whose bounding box meets a query can appear in several chunks. Its ring is returned whole. Merge by `id`, then group by `holdingId` if several structures are to be bought together. Results are sorted by plot ID.

| Fields | Meaning |
| --- | --- |
| `id`, `p`, `box` | Stable plot ID within a build, polygon vertices and bounding box in game metres |
| `blockId`, `settlementId`, `buildingId` | Links to the parent block, settlement and building |
| `streetId`, `entranceId`, `accessId` | Frontage street, wall entrance and physical approach when available |
| `tenantIds`, `address` | Businesses and the street, number and city when known |
| `ownership`, `holdingId` | Household, shared or business use. Industrial buildings on one block can share a holding |
| `frontage`, `depth`, `setback` | Distances in metres |
| `area`, `footprint`, `floorArea` | Plot area, building area and estimated gross floor area in square metres |
| `levels`, `coverage`, `landuse` | Number of floors, fraction of the plot occupied by the building and block use |

## Limits

- This models frontage plots. Parks, open land, wetlands, campuses, landmarks and other specially placed structures need their own ownership rules.
- An entrance can exist without a safe approach. Check for null IDs and respect the access tags on the returned ways. A private home can have a path that the public router correctly excludes.
- A business link describes a generated occupant. Player ownership, asking prices and tenancy changes belong in game state. Polygon size and floor area are estimates.
- A plot can reference a building or entrance outside a narrow query. Load surrounding map geometry before resolving all references. A street divided into bridges or speed zones may have multiple ways under a shared source ID.

## Reproduce a survey

```sh
node --test tests/plots.test.js tests/loading-access.test.js tests/rail-pavements.test.js
node tools/parcel-audit.mjs 80 1249
node tools/arrival-audit.mjs 80 1249
```

The original 395-window control with generator ID beginning `e3bb8e25b34` covered 171,509 plots in 169,616 holdings and 35,309 businesses. The area checks flagged no overlap or containment failures. Six plots lacked a usable access link. Three of those buildings now connect to a real public pavement along the near side of a railway. Keep the bridge and waterfront cases in the audit until a dry approach is verified.
