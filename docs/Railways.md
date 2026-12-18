# Surface railway boarding

The station marker stays on the service alignment. Select the station in nearby search to walk to its public platform. Selecting the train symbol alone can point at the middle of a level crossing.

## Reading a stop

The [service survey](../src/rail-platforms.js) reads the complete route before splitting it into map sections. Urban stops retain their order and cumulative distance along the line. Numbers in stop IDs may skip several alignment vertices. Mainline services identify both terminal towns, including regional services ending in a metropolis. Their [physical approaches](../src/topology.js) can share a rail without losing a destination.

At zoom 16 and above, urban surface stations and regional city termini carry a `railStop` record. The same survey runs around the endpoints of a walking request. Its `calls` give the line, signed direction, next stop and final destination. Its `platforms` list gives a separate boarding position and walk ID for each usable face. A through service uses opposite edges where both are reachable. Where only one face is public, that face serves both directions. A terminus displays the return service. An interchange lists every service continuing from its boarding point.

The concrete waiting area fits inside the railway reservation, five metres from the running line. A tactile edge is a separate `railway=platform_edge` way with a platform number. It cannot generate a railway crossing. Clearances use the actual carriageway width, tracks, turning circles, water and adjoining developed plots. The public approach is paved to the kerb and joins the walking graph and exported street there. For a turning circle, the node is at its centre. A missing stop sequence, restricted station, isolated street, obstructed platform or blocked approach is reported in `railStop.blocked`.

The wheelchair tag on an urban platform describes the sampled gradient of its approach. It does not establish accessibility of the entire surrounding district or of the rolling stock.

## Repeat the survey

```sh
node --test tests/rail-platforms.test.js tests/mainline-platforms.test.js tests/branch-platform.test.js
node tools/railway-boarding.mjs
node tools/railway-boarding.mjs --inventory > railway-boarding.jsonl
```

The [boarding audit](../tools/railway-boarding.mjs) takes the nearest 36 distinct mainline towns with a real railway service in a 360 km search radius along each axis. It checks every urban surface train stop in the corresponding city. The sample is chosen before looking for platforms. It includes coastal, inner-city and rural sites.

Both the live map and a noded export must provide exact walks in both directions between each platform and a public street at least 60 m away. Private and customer-only ways are removed. The audit checks each platform node in OSM XML, rejects a shared node with the running rail, and reports the ID and reason for each failure. The survey fails if a group falls below 98% or if there are fewer than 100 mainline or 30 urban stations.

| Seed and city | Mainline connected | Urban connected | Urban stops with two public edges |
| --- | ---: | ---: | ---: |
| Halcyon, Northwick | 36/36 | 40/40 | 35 |
| Survey-5e84131d, Дубицы | 36/36 | 41/41 | 35 |
| tidal-5, Santa María | 36/36 | 68/68 | 61 |

The [3D walk](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/tools/railway-walk.mjs) consumes the same inventory. It checks physical clearance, movement and actual departures in streamed sectors.
