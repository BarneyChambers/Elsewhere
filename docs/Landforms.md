# Landforms

Open **Places → Landforms** in Elsewhere or in the 3D game's world atlas. The same seed always leads to the same places.

## Limestone karst

Start with **Brookfield Pinnacle** in `Halcyon`. The stream section follows Brookfield Beck from left to right, downstream. Its blue line shows the height of the water along the entire course. The filled area above it is solid ground. Follow the links in the panel to see where the water sinks or reappears.

- Select **Swallow hole**. The last open reach enters the rock at 184 m above sea level. The dashed blue line marks the flooded conduit.
- Select **Underground river** and press **Follow full river**. Drag the slider to trace the stream through the 490 m passage and out at the resurgence. The last reach drains to a second sink in a blind valley.
- Select **Dry doline** to see a closed depression in section from west to east. Inward ticks on the map show which way the ground falls.

The height field includes both the steep fluted towers and the hollows. A site needs wet, exposed limestone, a suitable gradient, and clearance from settlements, railways, roads and existing river valleys. The coarse river basin and regional alignment survey happen before local erosion. Other land use is kept clear of the carved terrain. Only the exposed reaches are surface water in either application. The flooded conduit has no walkable interior.

### Query the same landscape

```js
import { World } from './src/index.js';

const w = new World('Halcyon');
const stops = w.karstDestinations();
const cave = stops.find(s => s.feature.karst.kind === 'conduit');
if (cave) {
  const { p, feature } = cave;
  console.log(w.terrainAt(...p), w.groundAt(...p));
  console.log(w.elevationProfile(feature));
  console.log(w.traceRiver(feature.id, { spacing: 30 }));
}
```

`w.landformDestinations()` returns the complete Places list. Tours are bounded searches and can be empty. Regular queries, exports and relief tiles work independently of opening a tour. Each waterway retains its full bed survey after clipping. `w.watercourseAt` describes the nearest **open** water within bank range. `w.traceRiver` also follows buried sections. A closed karst catchment has outlet `sinkhole` and receiver `aquifer`.
