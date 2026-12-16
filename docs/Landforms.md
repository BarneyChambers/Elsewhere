# Landforms

Open **Places → Landforms** in Elsewhere or in the 3D game's world atlas. The same seed always leads to the same places. In the standalone map, [copy a place link](Elevations.md#city-levels) to reopen the diagram at a particular spring, channel or island.

## Slot canyons and grand river gorges

In Halcyon, open **Niederstadt Narrows**. The floor is only 5.8 m wide at the survey line. Move the slider from A to B to compare the two rims and the dry stream bed between them. The hiking trail follows one side of the wash for about a kilometre. Its stream is marked seasonal and stays dry in this release. The sandstone walls have a different profile from the limestone narrows in Jacaranda.

At **Banyu Raya Gorge**, compare the high overlook, the middle terrace on the far side and the bank. The higher rim is 291 m above the river. The cross-section runs across the valley. The river survey runs downstream along the original channel. The geology preserves that channel's water levels, banks and destination.

For a visit on foot, open **Postcards → Canyons** in Elsewhere 3D. Each shelf and bank has a separate start. There is no marked descent down the gorge cliffs.

The tour searches for eligible sites in each seed. It can return fewer stops when the search area has no suitable reach. Both clients use the same signed distances, water levels and wall profiles. The game adds the fluted wall surfaces and scree.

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

## River deltas and barrier islands

Choose **Brierwood Delta** in `Halcyon`. The Brierwood splits into six tidal channels at the old shoreline. The plan in the inspector faces downstream, with the headwaters to the left and open water to the right. The arrows on the map show the same channels in their true orientation.

1. Pick **Branch D** and choose **Follow full river**. Start at the headwaters and trace the flow through the marsh. Try another letter to take a different path from the same mouth.
2. Choose a marsh island. The light green strip is the higher ground. Tidal cuts break into the lower salt marsh along the flanks.
3. Visit the lagoon, then **Brierwood Sands 2**. Behind the beach, a dune ridge rises several metres above the surrounding sea. Gaps between the three sand islands connect the lagoon to open water.

The regional survey selects one suitable river mouth on a wide shelf in the founding region. It requires a connected upstream catchment and enough open water for the new coastline. Each branch receives a fraction of the river's discharge. The survey uses a common mean sea level, without a simulated tidal cycle. The same cross sections cut holes in the sea, limit terrain heights and determine the ground cover in both clients.

```js
const visits = w.coastalDestinations();
const main = visits.find(s => s.feature.delta.kind === 'branch');
if (main) {
  const mouth = w.riverProfile(main.feature.delta.source);
  for (const id of mouth.distributaries) {
    const branch = w.riverProfile(id);
    console.log(branch.name, branch.runoff, w.traceRiver(id).metres);
  }
}
```

Tracing the parent follows the branch with the largest share. Selecting a branch preserves that choice. The shared upstream reach remains the basin identifier for all of the outlets. Crops and vector exports retain the tidal channel tags.

## Rivers and coasts

Choose **Halcyon → Places → Landforms**. Select a named survey, then drag its slider or use the arrow keys. The map previews the extent of water in blue. The reading gives the area newly covered. This preview leaves the clock in a running game alone.

- **Marstead Braids** divides the existing river around four shingle bars. Follow a side channel to its join, then look for the isolated, reed-lined crescent at **Marstead Oxbow**. At **Marstead Flood Meadows**, a low backswamp floods before either meadow. Raised levees stay above the water.
- **Birchway Estuary** opens between salt marshes. **Birchway Lagoon** lies behind a recurved spit. Start **Birchway Spit** on the tied island and follow the tombolo to shore. At **Birchway Flats**, watch the exposed mud disappear before the marsh fringes. The creeks stay wet.
- **Kaldvik Fjord** has a rock sill near its mouth and a deep basin between steep walls. Move along its axis to compare soundings. The starting ledge overlooks the water.

World.waterscapeDestinations() returns the named walks. World.waterscapesIn(box) returns intersecting surveys. Coordinates are east and south metres. The terrain and habitat queries give the low-water reference surface. A water sample reports the surface elevation and depth separately. In 3D the tide repeats every 744 game minutes and the flood peaks halfway through a six-day cycle. These cycles wet surveyed bands at fixed thresholds. They do not model currents or erosion.
