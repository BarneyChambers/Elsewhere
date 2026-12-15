# Heritage

Open **Places → Heritage**. A link in the inspector opens another stop at the same site. The atlas saves the selected stop in the URL. All heights use the shared [built elevation model](Elevations.md).

## Brookfield Abbey

In **Halcyon**, start at **Pilgrim Way**. The lodge and well stand at 183.9 m. The switchback has 975 steps in 13 flights and gains 169.4 m. A bridge and a gate lead to two herb gardens, the refectory and dormitory, the library and the abbey church. From the gardens, take the other flight down to the footbridge and hermitage. The west balcony looks down the valley.

The [site survey](../src/abbey.js) selects a satellite of an existing limestone tower field. It checks summit width, relief, neighbouring outcrops, distance to the stream and space below the approach. Some provinces remain unoccupied. The main pinnacle and its cave are left intact. The survey cuts level terraces and a recessed face for the stair galleries. It keeps the floor of each bridge separate from the rock beneath it.

```js
import { World, route } from './src/index.js';
const world = new World('Halcyon');
const abbey = world.monastery();
if (abbey) {
  const start = abbey.entry.p[0];
  const door = abbey.church.abbey.door;
  const walk = route(world, start, door, { mode: 'walk', maxSnap: 0.05 });
  console.log(abbey.steps, walk.metres);
}
```

- `world.monastery()` finds the first suitable abbey in a bounded search. `world.monastery(point)` uses the limestone province containing the point. Both return `null` when no site exists.
- `world.heritageDestinations(origin)` includes nearby stops and the world sample. A stop has a feature, centre, zoom, group and description.
- A path can have an elevation at every vertex. Its routing distance includes the rise on each surveyed segment, even for partial journeys. The survey line follows the slope through the stair nosings. The individual steps are detailed in 3D.
- The six main buildings have surveyed doors and floor heights. The belfry, well and gate are landmarks. [Tests](../tests/abbey.test.js) check the terrain, river exclusion, public access, step geometry and exports.

## Hauty and the old brickworks

In **Halcyon**, follow Camley Road to **Hauty Old Road**. From the entrance, walk up Company Street through Kiln Row and the green. Works Road passes the old school, store and water tower. The tramway beyond it is out of service. The old haul road drops 12.6 m down three benches in the clay pit. The public road and access lane accept vehicles. Routes into the abandoned streets and pit are on foot.

Hauty is a fictional company settlement. It was founded in 1890. The brickworks closed in 1967 and the last residents left in 1969. Eight roofs survive among 24 ruins. The map uses filled roofs, broken outlines for shells and pale dotted outlines for the lowest foundations. Select a footprint to see the year, original use, condition and floor elevation.

[The site planner](../src/ghost.js) looks for a dry shoulder beside an existing road. It excludes active settlements, water, transport corridors and other major facilities. Local rock and resource potential determine whether there is a clay pit and brickworks or a stone quarry and cutting plant. Each building has its own age and condition. The map describes a single period after abandonment. The dates and decay stay fixed within a world.

- `world.ghostTown()` returns a reproducible sample or `null`. Pass a point to find the survey covering it. `world.heritageDestinations()` includes nine stops at the settlement.
- `world.terrainAt(x,y)` retains the natural terrain. `world.groundAt(x,y)` includes the built platform and quarry. The haul road's structural elevation follows the excavation.
- Former shops, schools and railways have abandoned-use tags. A surviving shop has no opening hours and cannot be found as a live business. `world.nearby(point,'ghost town')` and `world.nearby(point,'old quarry')` search the historic inventory.
- [Tests](../tests/ghost.test.js) cover road junctions, routes to the thresholds, an agricultural track crossing, quarry levels, exports and cold map queries.
