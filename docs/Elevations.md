# City levels

In **Places → City levels** or **Places → Landforms**, select a result and copy the view link. Opening it in the standalone atlas restores the diagram and the selected place. Follow another stop, spring or branch to share that location. **Back to results** returns to the tour. Close the panel before copying to share only the camera.

The link includes the seed, camera, tour name and the generated feature ID. Each viewer checks the ID against its own world and frames the location for the screen. If an ID no longer exists, the viewer uses the saved camera.

## From street level to the upper garden

### Near the water

On `Ash-JHQNUG`, look at X −10,684,138.9, Y 909,846.6 and follow the streets southwest to the market. The port and centre lie at different elevations. The waterfront now follows a smooth profile sampled every 128 metres, rising gently from the 2.45 m quay level. Streets, shop thresholds and market paving share the same ground in the atlas and game. The grading fades into the landscape beyond town. The sea stays at zero.

### Split-level homes

Open **Places → City levels** in the standalone map or in the game atlas. On `Halcyon`, choose **138 Kirkden Street** in Wilhaven. The section crosses two separate floor plates, an internal flight and an outdoor stair. The dashed line follows the graded ground before the foundations are levelled.

| At this address | Height above the street door |
| --- | ---: |
| Street entrance | 0 m |
| Rear entrance, 11 risers up | 1.87 m |
| Garden, another 7 risers up | 3.06 m |

In Elsewhere 3D, choose **Travel here** from the atlas and walk inside. The two doors operate separately. You can walk up the internal flight, through the upper door and out to the herb beds. The garden has a retaining wall and handrails. Its access is private, so a public walking route will not take a shortcut through the house.

## Ride across Northwick

On `Halcyon`, **Places → City levels → Wickhaven** centres the map on the first stop of S1. The turquoise line follows Clevemere Road. Select a station to see the platform and underground hall in section. Distances in the stop list follow the beam. Select another stop to visit its street entrance.

The dashed purple paths pass under the road. At Wickhaven, lift A serves all three levels. B and C lead to the ends of the arcade. D opens across the street. In Elsewhere 3D, use **E** at a lift, choose **S1 platform** at A and press **E** again to board. The line calls at John Drive, Old Avenue and Spring Street on the way to Clevemere.

**Chapel Way · Upper** leads to a one-way through lane. It climbs 6.15 m above the avenue on an 82 m ramp and returns to street level after crossing several side streets. Amber arrows mark its direction. Cars on the surface can pass under the main span.

The layout varies by city. A suitable avenue needs room to turn, a dry approach and enough clear kerb for supports. Passages need a straight stretch with a buried roof. An upper road also needs a second long avenue outside the old centre. The generator omits an unsuitable structure rather than forcing it through an obstruction.

## Use the same levels in a game

```js
import { createWorld } from './src/index.js';
const w = createWorld('Halcyon');
const house = w.levelDestinations().find(a => a.feature.split);
if (house) {
  const { origin: [x, y], gardenId } = house.feature.split;
  const bounds = [x - 40, y - 40, x + 40, y + 40];
  const features = w.query(bounds, 19, { elevations: true });
  const deck = features.find(f => f.id === gardenId);
  console.log(deck.elevation.ground, deck.elevation.structure);
  const title = w.parcelsIn(bounds).find(l => l.buildingId === house.id);
  console.log(title.entranceId, title.rearEntranceId, title.gardenId);
}
```

- `terrainAt(x,y).elevation` is the underlying terrain in metres. `groundAt(x,y)` samples the smooth settlement grade shared with the game. The game can still level individual pads, water banks and road surfaces.
- `elevationProfile(feature, index)` returns ground and structural heights, a sample for each vertex, extra points along lines, and a height and top for buildings. Pass a map of neighbouring IDs to resolve an ordinary door to its building. The optional query flag does this for built features in the window. A two-dimensional query avoids that cost.
- Explicit `structure` records carry a start height and, for a slope, a second height and two world coordinates. `structureAt(structure, p)` interpolates against those original endpoints even after a crop. A split house also exposes `splitFloor(split, p)`. The game models stair treads visually and uses a continuous walking surface between landings.
- A legacy bridge or tunnel with only a stacking order has an **estimated** clearance. Check `profile.estimated` before using that value. A layer number alone does not establish a surveyed height or a separate playable deck.
- A qualifying house needs a sustained uphill plot, a dry legal approach, a rectangular footprint, a long enough rear garden and no tenant or party wall. Both rooms and the garden are selected from the same complete block. The seed tour samples a bounded set of hillside settlements and can return no examples.

## Hills through a town

Inland settlements keep the broad 512 m terrain field. Between it and the 16 m ground samples, a 160 m grid carries the local ridges and valleys through the streets. The additional rise grows towards the outer streets and fades into the existing countryside. Small villages, steep slopes and river margins get less of it. Quay approaches, offshore islands and engineered terraces keep their own surveys.

The control points use world metres. The standalone atlas, game workers and dedicated server all use the same grade. A new grade can change which plots have room for a split-level entrance. Keep the previous build with your exported save and use the game's copy option to try the new terrain.

## Route between levels

`world.cityLevels()` returns the complete public network of the home metropolis. Supply another metropolitan town to survey that city. At street zooms, `query` includes the features touching the requested bounds. For a surface-only planning pass use `{ baseStreets: true }`. The default map, game and exports use the complete network.

```js
import { createWorld, route } from './src/index.js';

const city = createWorld('Halcyon');
const network = city.cityLevels();
const hall = network.find(f => f.transit.kind === 'arcade');
const door = network.find(f => f.stationId === hall.transit.station && f.transit.code === 'D');
const walk = route(city, door.p[0], hall.p[0], {
  mode: 'walk',
  startLevel: 0,
  endLevel: -1,
  buffer: 180
});
console.log(walk.ways, walk.metres);
```

Level 0 is the default for both ends. Use −1 for a concourse or +1 for a platform or upper lane. The beam is on its own rail level. Only explicit transfer points and ramp ends connect different floors. The routing graph and OSM exporter both use `levelAt(feature, point)` to distinguish vertices at the same horizontal position. Cropped ways retain the original street joins and elevation survey. Legacy bridge layers still connect to their original approach roads.

The lift paths represent travel between two landings. Their length includes the rise. The walking time estimate uses the usual walking pace and excludes waiting for a lift or train.

## Keep the two checkouts aligned

Run these commands in the separate Elsewhere checkout. Replace the path with your local game checkout. The first command records both paths in local Git configuration.

```sh
node tools/pair.mjs ../Elsewhere-3D --link
node tools/pair.mjs
```

After building, testing and committing a generator change, run `node tools/pair.mjs --stage`. It checks the source and submodule for edits, requires a fast-forward, and stages only the gitlink. The game can now build and test against that exact revision before you commit it with the 3D changes. A normal linked game build rejects a different pin. The check works offline.

Run `node tools/pair.mjs` again after committing both. Use the paired release command in the source checkout once the two builds and test suites pass.

```sh
node tools/publish-pair.mjs
node tools/publish-pair.mjs --push
node tools/pair.mjs --remote
```

The first command rehearses both pushes with no remote updates. The second repeats those checks, then sends the exact reviewed commits in order, source first. It verifies both remote default branches and the origin configured for the game's submodule. The last command repeats that read-only comparison whenever you need it.

Git cannot update two independent origins atomically. If a push races with another change, integrate that work and repeat verification before retrying. The command refuses divergent branches and never forces an update.

Keep matching HTML builds for older portable JSON saves. A different generator digest can represent different geography, even at a familiar address.
