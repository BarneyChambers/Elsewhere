# From street level to the upper garden

Open **Places → City levels** in the standalone map or in the game atlas. On `Halcyon`, choose **64 Yorkbridge Road**. The section crosses two separate floor plates, an internal flight and an outdoor stair. The dashed line follows the graded ground before the foundations are levelled.

| At this address | Height above the street door |
| --- | ---: |
| Street entrance | 0 m |
| Rear entrance, 11 risers up | 1.87 m |
| Garden, another 7 risers up | 3.06 m |

In Elsewhere 3D, choose **Travel here** from the atlas and walk inside. The two doors operate separately. You can walk up the internal flight, through the upper door and out to the herb beds. The garden has a retaining wall and handrails. Its access is private, so a public walking route will not take a shortcut through the house.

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

## Keep the two checkouts aligned

Run these commands in the separate Elsewhere checkout. Replace the path with your local game checkout. The first command records both paths in local Git configuration.

```sh
node tools/pair.mjs ../Elsewhere-3D --link
node tools/pair.mjs
```

After building, testing and committing a generator change, run `node tools/pair.mjs --stage`. It checks the source and submodule for edits, requires a fast-forward, and stages only the gitlink. The game can now build and test against that exact revision before you commit it with the 3D changes. A normal linked game build rejects a different pin. The check works offline.

Run `node tools/pair.mjs` again after committing both. When publishing, push Elsewhere first, then the game. Verify with `node tools/pair.mjs --remote`. The command compares each local commit to the default branch of its origin and checks the submodule's origin too. No pairing command publishes changes. Two repositories have independent branch updates, so a remote check describes the state when it runs.

Keep matching HTML builds for older portable JSON saves. A different generator digest can represent different geography, even at a familiar address.
