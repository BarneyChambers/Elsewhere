# Render the same game district with OpenStreetMap Carto

[Generation guide](../docs/OSM-and-generation.md) · [Layer inventory](../docs/carto-layers.csv) · [Checks and measurements](../docs/Validation.md)

The interactive viewer draws onto Canvas. This optional route hands the generated OSM XML to the upstream Carto style. It is useful when the game draws a crossing, a tree or a park differently and you want to distinguish a tagging error from a style difference.

![Detail of Northwick rendered with Mapnik and the upstream stylesheet](../docs/images/carto.webp)

## Run from the project root

Install Git, Node.js 20 or newer and Docker with Linux containers. The first two downloads are a shallow Carto checkout and the packages in the [Dockerfile](Dockerfile). Allow Docker to mount the project, export and style folders.

```sh
node tools/fetch-upstream.mjs --carto-only
node tools/export.mjs exports Halcyon 0 -165 3200 2600
node carto/draw.mjs exports samples 16 17 18 19 --check-trees
```

Open `samples/carto-z17.png`. Each image is 1,600 × 1,040 pixels and is centred on the manifest anchor. With the sample anchor at 50.63° N, a 256-pixel Web Mercator tile gives a similar centre resolution to the game zoom. For another latitude, use the [slippy map resolution](https://wiki.openstreetmap.org/wiki/Slippy_map_tilenames) when comparing.

The script defaults to the adjacent `../Upstream/openstreetmap-carto` folder. Set `CARTO_STYLE` to use an existing local checkout. The [pinned project](https://github.com/openstreetmap-carto/openstreetmap-carto/blob/104dc51f8a98517010e3954109675559904db179/project.mml) uses 19 stylesheets and 81 layers. Changing the upstream revision may require new import settings or SQL.

## What runs inside the container

1. Create an ephemeral PostgreSQL database with PostGIS and hstore. Only a Unix socket is used. The render container runs with networking disabled and the input folders mounted read-only.
2. Check the extract with Osmium, convert it to PBF and run [osm2pgsql flex](https://osm2pgsql.org/doc/manual.html) with Carto’s Lua file.
3. Load the upstream indexes, functions and style tables. Compile the CartoCSS and MML to Mapnik XML.
4. Draw each zoom into the output directory. Shut down the database and remove the container. The Docker image remains available for future runs.

See the [upstream install guide](https://github.com/openstreetmap-carto/openstreetmap-carto/blob/104dc51f8a98517010e3954109675559904db179/INSTALL.md) for the production data pipeline. In this local run the Earth ocean and ice tables are empty. The game writes its own water polygons. The extractor clips to the requested box, so zooming out beyond it can expose blank margins. A production service would import a larger region and crop buffered tiles.

## Reading renderer diagnostics

- The temporary style copy drops the inert `clip-path="none"` attribute from two flowerbed patterns. Mapnik 4.0.6 otherwise warns about unsupported clipping. All four Northwick images matched the originals byte for byte after this change.
- The same packaged Mapnik version can report an SVG dimension warning for the built-in ellipse used by trees. The upstream [marker source](https://github.com/mapnik/mapnik/blob/23e1cfb79abc09133d65f9f034c89bbb057849c2/src/marker_cache.cpp#L53-L68) explains the size fix. `--check-trees` renders the tree layer alone on a transparent background and counts marked pixels. It restores the original layer settings before the next zoom. An area without trees can legitimately report zero.
- In the [version 1.4 Northwick check](../docs/Validation.md), tree pixels numbered 4,037 at z16, 3,556 at z17, 2,575 at z18 and 2,369 at z19. The four full images were identical with and without the diagnostic pass. Package versions and font availability can change pixel output across machines.
