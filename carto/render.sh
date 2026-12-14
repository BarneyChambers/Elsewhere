#!/bin/bash
# Run only inside the disposable Docker image as its unprivileged postgres user.
set -euo pipefail
export PATH="$(pg_config --bindir):$PATH"
export PGHOST=/tmp
export LC_ALL=C.UTF-8
export PGDATA=/tmp/ephemeral
initdb --no-sync --encoding=UTF8 --locale=C.UTF-8 -A trust > /tmp/initdb.log
pg_ctl -l /tmp/pg.log -o "-c listen_addresses='' -k /tmp -c jit=off -c fsync=off" start
trap 'pg_ctl stop -m fast >/dev/null' EXIT
createdb gis
psql -d gis -v ON_ERROR_STOP=1 -c "CREATE EXTENSION postgis; CREATE EXTENSION hstore;"
# Empty sea/ice tables replace the Earth-only external shapefiles. Marine fill
# in the local sample comes from the generator's water areas.
psql -d gis -v ON_ERROR_STOP=1 <<'SQL'
CREATE TABLE water_polygons(way geometry(MultiPolygon,3857));
CREATE TABLE simplified_water_polygons(way geometry(MultiPolygon,3857));
CREATE TABLE icesheet_polygons(way geometry(MultiPolygon,3857));
CREATE TABLE icesheet_outlines(way geometry(MultiLineString,3857),ice_edge text);
SQL
mkdir /tmp/style
cd /tmp/style
cp -r /style/{symbols,patterns,style,project.mml,openstreetmap-carto-flex.lua,functions.sql,indexes.sql,common-values.sql,line-widths.sql} .
# The Mapnik 4.0 SVG parser reports even explicit no-op clip paths as
# unsupported. Normalise only this no-op on the two temporary pattern files.
sed -i 's/clip-path="none"//g' symbols/flowerbed_{mid,high}_zoom.svg
osmium check-refs -r /data/region.osm
osmium cat /data/region.osm -o /tmp/region.osm.pbf
osm2pgsql -d gis -O flex -S openstreetmap-carto-flex.lua /tmp/region.osm.pbf
for file in indexes.sql functions.sql common-values.sql line-widths.sql; do
  psql -d gis -q -v ON_ERROR_STOP=1 -f "$file" > /tmp/load.log
done
psql -d gis -q -c "ANALYZE;"
carto -a 3.0.22 project.mml >project.xml 2>/tmp/carto.log || { tail -40 /tmp/carto.log; exit 1; }
python3 /render/mapnik_render.py "$@"

