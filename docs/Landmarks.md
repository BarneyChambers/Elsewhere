# Landmarks

The two featured cities introduce six kinds of landmark in each world. The starting city has a palace, an official residence and one cultural site. The coastal city has an observation tower and two other cultural sites. Other metropolises draw one to four from the same families. A regional capital or a large ordinary city occasionally gets one. Small towns and villages keep everyday civic buildings.

## Find one in a game

```js
import { createWorld } from '../src/index.js';

const world = createWorld('Halcyon');
const sights = world.landmarks(0, 0);
const tower = sights.find(s => s.type === 'observation_tower');
if (tower) {
  console.log(tower.name, tower.feature.tags.height, tower.front);
  const details = world.query(tower.box, 18)
    .filter(f => f.id === tower.id || f.site === tower.id);
  console.log(details.length);
}
```

- `world.landmarks(x, y)` returns a tour of nearby sites plus the two featured cities, ordered by distance from the requested point. It can include very distant sites.
- `world.landmarksIn([west, north, east, south])` returns every site with its anchor inside a window of up to 550 km per side. Each result includes its component features in `parts`.
- `world.nearby([x, y], 'landmarks', { radius: 80000 })` limits results to a circle. The maximum radius is 250 km. Try `palaces`, `official residences`, `towers`, `museums`, `opera houses` and `monuments`.
- `p` marks the named feature, `centre` frames the grounds, `front` meets a street, and `box` bounds the site. All coordinates use local metres. A public street beside a residence is an appropriate route destination. The residence and its drive carry private access tags.

## How placement works

1. Rank districts within reach of a major centre. Run the same subdivision cuts that will later make the streets, stopping at larger plots.
2. Find a real street edge and align an inscribed square to it. Test the clearance against every edge, including inward turns. Reject plots crossing lakes, channels and sea, or depending on a street cut by water.
3. Pick separate sites using usable space, distance from the centre, distance from other landmarks and a seeded score. Reserve each chosen branch of the subdivision before ordinary houses and side streets appear.
4. Build the footprint, approach, plazas, footpaths, ornamental beds, pools and trees in local coordinates aligned to the frontage. The drawing in the inspector reuses building outlines, orientation, height, storey count and materials. It is a stylised illustration. Its background skyline, windows and decorative details are illustrative.
5. Generate the local name from the city's language. Construction dates describe the fictional setting. Real-world site plans and real place data are unnecessary.

A seed can lack a particular type if geography leaves no suitable site. Sites remain rare by design. The tour makes them easier to discover without adding one to every town.

## Mapping conventions

| Site | Principal tags and geometry |
| --- | --- |
| [Palace](https://wiki.openstreetmap.org/wiki/Tag:castle_type%3Dpalace) | A building polygon with `historic=castle` and `castle_type=palace`. A closed court becomes an inner ring. |
| [Observation tower](https://wiki.openstreetmap.org/wiki/Tag:tower%3Atype%3Dobservation) | A `man_made=tower` node with `tower:type=observation`, material and height. The four supports have separate footprints. |
| [Official residence](https://wiki.openstreetmap.org/wiki/Tag:building%3Dgovernment) | A mansion with government office use and an oval approach. |
| [Museum](https://wiki.openstreetmap.org/wiki/Tag:tourism%3Dmuseum) | A `tourism=museum` building with two internal courts. OSM XML exports these as inner ways in a multipolygon. |
| [Opera house](https://wiki.openstreetmap.org/wiki/Tag:amenity%3Dtheatre) | A `building=theatre` with a curved auditorium, backstage wings and a public forecourt. |
| [Memorial](https://wiki.openstreetmap.org/wiki/Tag:historic%3Dmonument) | A `historic=monument` polygon with a stepped base and a radial garden. |

The game model retains local IDs and the link from each part to the main feature. Standard geographic exports use the generated shapes, names and OSM tags. They do not embed the viewer illustration. Keep all fictional exports separate from the live OpenStreetMap database.

## Checks

Run `node --test tests/landmarks.test.js` to test persistence, search, tagging, entrances and courtyard exports. Run `node tools/landmark-audit.mjs 225` for a wider check of site count, street access, water, footprint containment and neighbouring buildings. The larger check can take several minutes.
