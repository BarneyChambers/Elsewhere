# Local journey planning

Select **Plan a route** or press **D**, choose a travel mode, then pick the start and the destination. Switch modes to compare the same two points. The letters A and B mark the actual places on the network used for the trip. Reset clears both points. The planner keeps both clicks when a mode cannot join them.

## Street profiles

| Mode | Route choice | Boundaries |
| --- | --- | --- |
| Drive | Shortest legal road journey | Vehicle access, one-way traffic and restricted motorway movements |
| Walk | Shortest permitted walk | Pedestrian access, public passages and boarding links |
| Cycle | Quickest estimated ride | Bicycle access, contraflow signs and one-way traffic |
| Step-free | Shortest accessible path | Kerbs, gradients, surface, width, stairways and pedestrian access |

A bicycle may use an explicitly signed shared path. A footpath requiring dismounting is unavailable as a riding link. Motorways, motorway slips, motor roads and private land are excluded. Protected tracks have an estimated speed of 18 km/h. Ordinary streets use 16 km/h and busy traffic lanes use 13 km/h. Rough surfaces, narrow tracks and lower posted limits can slow a journey. A longer protected ride can save time. The displayed distance always measures the chosen route.

Step-free journeys use 3.6 km/h on level and gently sloping paths. The planner rejects known gaps narrower than 90 cm, raised kerbs, lips over 2 cm, grades over 5%, unsuitable surfaces and stops marked as having limited access. It avoids the carriageway on busy routes. A dropped kerb can join the paths on either side of a marked crossing. Route estimates describe the generated paths and their sampled heights. A missing measurement remains unknown.

## Crossing a busy street

Look for a blue cycle route number on a two-lane high street. Where the verge has space, a 2 m shared path runs along one side of the road and a 1.9 m pavement serves the other. A raised kerb separates the path from passing traffic. The path follows compatible bridge decks across a break in the verge. Cyclists share their side with pedestrians.

At a marked crossing the small ochre strips identify tactile paving on the lowered kerbs. Follow the step-free route along the pavement and across the zebra. At the mouth of a side road the kerbs follow its actual angle and width. Zoom to street detail to see the paving and signs. A street too narrow for both paths keeps its existing layout.

Try seed `Survey-db9ebe01` at `298400.58, -27132.67`. The C1894 crossing joins both street paths. A long building facing one of these streets keeps a surveyed doorstep height even when an extract contains only the rear wall. Its internal floor and the pavement can differ. A step-free trip along the street does not certify a building entrance.

## Routing API

Use `route(world, start, end, {mode})` for a world query or `pathfind(roadGraph(features, {mode}), start, end)` for a supplied network. The four profiles are `drive`, `walk`, `cycle` and `wheelchair`. Passing `groundAt(x, y)` in the graph options enables gradient sampling on paths without explicit grade tags. The world query supplies this automatically. Structured bridges and ramps use their own heights.

The returned `p` array follows the travelled line. The `ways` list gives the identifiers used. The results include `metres`, estimated `seconds` and the two distances in `snap` from the original points to the network. Set `maxSnap` close to zero for an exact entrance check. A disconnected trip returns `null`.

```sh
node --test tests/travel-modes.test.js tests/boarding-links.test.js tests/oneway-exits.test.js
```
