# Elsewhere

Elsewhere generates a fictional, scrollable world for JavaScript games. The same seed and coordinates reproduce the same place within a generator version. The offline viewer draws from the same features as the game API.

Use Node.js 20 or later. From the repository root, run `node tools/build.mjs`, then open `Elsewhere.html` in a browser. No server, package installation or API key is needed to build the viewer.

```js
import { createWorld } from './src/index.js';

const world = createWorld('Halcyon');
const chunk = world.chunk(0, 0, 16);
console.log(chunk.id, chunk.features.length);
```

Coordinates use ground metres, with east positive on X and south positive on Y. Use `node tools/export.mjs exports Halcyon 0 -165 3200 2600` to create a local OSM XML extract, GeoJSON, a road graph and game data. The geographic coordinates are synthetic. Never upload them to OpenStreetMap.

The project uses an original generator, styling and symbols derived from [OpenStreetMap Carto](https://github.com/openstreetmap-carto/openstreetmap-carto), and libraries and fonts under the licences in [vendor](vendor/). The optional reference renderer uses a separate checkout of the upstream style.

