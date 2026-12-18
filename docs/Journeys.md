# Journey planning

Select **Plan a route** or press **D**, choose a travel mode, then pick the start and the destination. Switch modes to compare the same two points. The letters A and B mark the actual places on the network used for the trip. Reset clears both points. The planner keeps both clicks when a mode cannot join them.

## Taking a train or ferry

Choose **Transit** to look for a service within walking distance at both ends. Dashed lines show connecting paths. Solid lines follow the train or ferry. Open the list of services to see each boarding point, direction, number of stops and arrival platform. Select a row to zoom to that place. **Step-free paths** checks the approaches and any changes of train. It does not certify access inside the vehicle.

In `Halcyon`, start near [2806, −1359] in Northwick and finish near [−266, 1083]. Board M1 towards Coalview on platform 2. Walk 1.75 km to the M5 platform for Southwall. The final walk takes you to a different street. Compare the journey with **Walk** before setting out. A train can take longer than a direct walk.

The planner uses the actual order of stations on each public surface line, regional railway, coastal branch and passenger ferry. A service must reach the chosen platform in the right direction. Each change requires a legal path between the two boarding points. Freight lines, private facilities, closed stations and the abandoned underground are unavailable. The S1 monorail, buses and waterbus have separate facilities outside this planner.

Displayed times include the connecting paths, time aboard and an average wait of half the estimated daytime interval at each boarding. These estimates use 12 minutes between urban trains, 30 minutes between coastal trains or ferries and an hour between mainline trains. They describe the relative convenience of services. The game advances the clock by the quoted ride time once you board.

## Street profiles

| Mode | Route choice | Boundaries |
| --- | --- | --- |
| Drive | Shortest legal road journey | Vehicle access, one-way traffic and restricted motorway movements |
| Walk | Shortest permitted walk | Pedestrian access, public passages and boarding links |
| Cycle | Quickest estimated ride | Bicycle access, contraflow signs and one-way traffic |
| Step-free | Shortest accessible path | Kerbs, gradients, surface, width, stairways and pedestrian access |

Drive uses the posted speed in the direction of travel to estimate time. The estimate includes the part of the first and last streets you actually use. An unsigned link uses 30 km/h. The planner permits arrival or departure on a connected group of customer or destination streets. It excludes through journeys across those yards. A point on their junction with the public road counts as a public endpoint. Passing traffic stays out of the yards.

In the JavaScript API, pass `{ avoidTolls: true }` to `route` or `roadGraph` to exclude signed toll directions for a car. This applies to tagged source data. The generated world currently has no toll roads, toll prices or toll collection. Street JSON retains the rules used to make the graph, including different travel times in each direction and destination groups.

## Following the road signs

Choose **Drive** and open **Road guide**. Select a section to see its first point. The guide follows the actual direction of traffic. It lists signs and posted limits where available, counts the marked lanes going your way and reports climbs, descents and structures along the selected path.

In `Survey-a27172ef`, drive from [9274.013, 1759.167] to [9423.211, 1588.173]. Leave M74 towards Woodcastle Road. The two through lanes at 100 km/h give way to a single 50 km/h slip. In `Survey-76b9edeb`, compare both directions on N-297 between [−498787, 198615] and [−499081, 198636]. The tunnel and bridge share an alignment that descends about 22 m in 300 m. Reverse the journey to see the climb.

`route(world, start, end, { mode: 'drive', roadbook: true })` attaches `roadbook` to the result. Each step has an entry point `p`, travel distance `metres` and horizontal offsets `from` and `to` along the map trace. The optional `up` and `down` values are the steepest sampled grades in percent in that direction. The guide uses surveyed road heights and samples ordinary streets on the ground. A layer alone cannot establish a deck gradient. Such gaps remain unknown and contribute nothing to `ascent`, `descent` or the sampled horizontal length `measured`.

## Cycling and step-free travel

A bicycle may use an explicitly signed shared path. A footpath requiring dismounting is unavailable as a riding link. Motorways, motorway slips, motor roads and private land are excluded. Protected tracks have an estimated speed of 18 km/h. Ordinary streets use 16 km/h and busy traffic lanes use 13 km/h. Rough surfaces, narrow tracks and lower posted limits can slow a journey. A longer protected ride can save time. The displayed distance always measures the chosen route.

Step-free journeys use 3.6 km/h on level and gently sloping paths. The planner rejects known gaps narrower than 90 cm, raised kerbs, lips over 2 cm, grades over 5%, unsuitable surfaces and stops marked as having limited access. It avoids the carriageway on busy routes. A dropped kerb can join the paths on either side of a marked crossing. Route estimates describe the generated paths and their sampled heights. A missing measurement remains unknown.

## Public floors

Select **Walk** or **Step-free**, open **Floors ↕**, then choose the floor at A and B. Use **G** for ground, **−1** for the S1 arcade and **+1** for a boarding platform or observation deck. Set both ends to **G** to return to the street planner. Closing the route panel also resets the floors.

In `Halcyon`, zoom in around [−1911, 1150]. For a step-free route from ground to **+1**, pick [−1917.97, 1144.55] and [−1904.44, 1156.29]. Open the list headed **G → −1 → +1**. Take lift D down, cross the arcade and take lift A up to the platform. Select any instruction to inspect the exact location. Try setting A to **−1** to start in the arcade instead.

`planIndoor(world, start, end, { mode: 'wheelchair', startLevel: 0, endLevel: 1 })` searches the detailed local survey for a public passage. Use `walk` to include stairways and escalators. Endpoints must be within 1.2 km of one another. The search extends 96 m around them by default. Set `buffer` up to 300 m to include more distant entrances. The closest path on the requested floor must be within `maxSnap`, normally 4 m.

S1 lifts connect the pavement to the underground arcade (−1) and the boarding platform (+1). Observation towers have a plaza (0) and an upper gallery (+1). Coordinates can be identical on different floors. Read `legs` in order, even if the combined map line `p` has only one point. A lift leg gives the exact `fixture` ID, the letter on its sign, and `from` and `to` records with level, point and height. Time includes a 12 s allowance for calling the lift and opening its doors, plus travel at 2 m/s.

For custom surveys, build `indoorGraph(features, { mode, groundAt, closed })` once and reuse it with `indoorRoute(graph, start, end, { startLevel, endLevel })`. Supply closed feature IDs in `closed`. The graph survives a JSON round trip. Its [fixtures](../tests/indoor.test.js) use these conventions.

* Give each corridor a numeric level. A tagged indoor wall or room boundary admits traffic only at an open door on that floor. A public room requires explicit public access and a door. Supply a `focus` point inside it or use its centroid.
* A point elevator needs at least two public `landings` with numeric `level`, horizontal point `p` and elevation `y`. Step-free service requires a lift marked `wheelchair=yes`.
* A stair line needs two such landings at its endpoints and a positive `step_count`. An escalator instead uses `conveying` to describe the permitted direction. A crossing halfway up a flight gives no access.
* Both landings must join actual paths. Removing a surveyed transfer, closing a door or clipping a flight can disconnect a trip. The planner returns `null` if it cannot join the requested floors.

## Parking a bicycle

Choose **Cycle** and tick **Park and walk**. Follow the pink line to the bicycle stands and the dashed line to the destination. Select the parking street above the map to see both legs. You can also search for **bike rack** near a place.

The planner compares up to five nearby public stands. It checks that a legal ride reaches the entrance and that a walk of at most 600 m leaves from the same place. The total includes 30 seconds to park. Each site has two steel loops for up to four bicycles, beside a through path. The planner does not reserve a space.

Try `Survey-db9ebe01` from [299556.08, −27560.83] to [298268.72, −27592.02]. Ride from the homes on Avenue des Érables to Rue de Châteaille. Walk through the park and along the promenade to Castille & Fils in Clamaumont. The trip takes about eight minutes.

Use `parkingJourney(world, start, end, {maxWalk: 600})` for journeys within 6.2 km. The result includes both legs and a `parking` record with the exact point and parking time in seconds. A missing or disconnected stand returns `null`.

## Cycling to a train or ferry

Choose **Transit** and tick **Cycle to a stand**. The bicycle stays at the first stop. The planner compares the time spent riding, parking, walking to the platform, waiting, travelling and completing the journey on foot. If you also tick **Step-free paths**, the step-free checks start at the stand and apply to every remaining path.

In `Port-7`, compare [225556.83, −4110.60] to [211185.62, 18702.28]. The direct street search finds no road, cycleway or path across the water. Walking to the ferry takes the trip to about 96 minutes. Riding 1.13 km, parking, then walking 348 m to the same ferry brings the estimate to about 87 minutes. The crossing takes 62 minutes, plus an estimated 15 minutes of waiting. Both trips finish with the same 102 m walk to a shop. This ferry has no permission for bicycles aboard, and the planner cannot find a step-free connection between these points.

## Crossing a busy street

Look for a blue cycle route number on a two-lane high street. Where the verge has space, a 2 m shared path runs along one side of the road and a 1.9 m pavement serves the other. A raised kerb separates the path from passing traffic. The path follows compatible bridge decks across a break in the verge. Cyclists share their side with pedestrians.

At a marked crossing the small ochre strips identify tactile paving on the lowered kerbs. Follow the step-free route along the pavement and across the zebra. At the mouth of a side road the kerbs follow its actual angle and width. Zoom to street detail to see the paving and signs. A street too narrow for both paths keeps its existing layout.

Try seed `Survey-db9ebe01` at `298400.58, -27132.67`. The C1894 crossing joins both street paths. A long building facing one of these streets keeps a surveyed doorstep height even when an extract contains only the rear wall. Its internal floor and the pavement can differ. A step-free trip along the street does not certify a building entrance.

## Routing API

Use `route(world, start, end, {mode})` for a world query or `pathfind(roadGraph(features, {mode}), start, end)` for a supplied network. The four profiles are `drive`, `walk`, `cycle` and `wheelchair`. Passing `groundAt(x, y)` in the graph options enables gradient sampling on paths without explicit grade tags. The world query supplies this automatically. Structured bridges and ramps use their own heights.

The returned `p` array follows the travelled line. The `ways` list gives the identifiers used. The results include `metres`, estimated `seconds` and the two distances in `snap` from the original points to the network. Set `maxSnap` close to zero for an exact entrance check. A disconnected trip returns `null`.

Use `planJourney(world, start, end, { access: 'walk' })` for trains and ferries or set `access` to `wheelchair` for step-free connections. Endpoints can be up to 64 km apart. The default search allows 1.5 km to and from the service, 1.9 km between services and an 80 m snap at the two map points. Adjust these limits with `maxAccess`, `maxTransfer` and `maxSnap`, up to 6 km. A missing boarding path cannot be replaced by snapping to another street.

Pass `parkBike: true` to begin with a bicycle ride to a public stand. The first leg then has role `park`, followed by a walk to the boarding point. Set `maxCycle` to limit the combined approach to the first service. The default is 3 km. Set `maxWalk` to limit the part on foot from the stand, up to 1.4 km.

The remaining `legs` alternate between paths and rides. Each ride includes the service ID, direction, stops, boarding and arrival points, and the expected wait in seconds. The total `seconds` already includes `wait`. An unreachable enquiry returns `null`. For a supplied network, `planServices` takes ordered line geometries, stops with cumulative distances in metres, intervals in seconds and a `connect` callback that returns an actual path. See the [transfer tests](../tests/journey.test.js) and [parking tests](../tests/cycle-transit.test.js) for examples of changed permissions and missing links.

```sh
node tools/check.cjs tests/roadbook.test.js tests/drive-rules.test.js tests/journey.test.js tests/passenger-services.test.js tests/travel-modes.test.js tests/boarding-links.test.js tests/oneway-exits.test.js
```
