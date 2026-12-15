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
