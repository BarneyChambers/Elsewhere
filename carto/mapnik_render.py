"""Draw the Carto stylesheet directly with Mapnik. Takes a WGS84 anchor from the extract manifest."""
import json
import math
import os
from pathlib import Path
import sys

import mapnik


def canopy_pixels(map_view):
    """Count coverage from Carto's own tree symbolizers on transparent ground."""
    original = [layer.active for layer in map_view.layers]
    background = map_view.background
    try:
        map_view.background = mapnik.Color(0, 0, 0, 0)
        for layer in map_view.layers:
            layer.active = layer.name == 'trees'
        image = mapnik.Image(map_view.width, map_view.height)
        mapnik.render(map_view, image)
        alpha = image.tostring()[3::4]
        return len(alpha) - alpha.count(0)
    finally:
        map_view.background = background
        for layer, active in zip(map_view.layers, original):
            layer.active = active


manifest = json.loads(Path('/data/manifest.json').read_text(encoding='utf-8'))
lat = math.radians(manifest['anchor']['lat'])
lon = math.radians(manifest['anchor']['lon'])
R = 6378137.
mx = R * lon
my = R * math.asinh(math.tan(lat))
width, height = 1600, 1040
mapnik.register_fonts('/usr/share/fonts/truetype/noto')
m = mapnik.Map(width, height)
mapnik.load_map(m, '/tmp/style/project.xml', False)
print('Mapnik', mapnik.mapnik_version_string(), len(m.layers), 'compiled layers')
m.buffer_size = 192
for arg in (sys.argv[1:] or ['16', '17', '18']):
    z = int(arg)
    radius = math.pi * R / (256 * 2**z)
    m.zoom_to_box(mapnik.Box2d(mx - radius * width, my - radius * height,
                               mx + radius * width, my + radius * height))
    dest = f'/out/carto-z{z}.png'
    mapnik.render_to_file(m, dest, 'png')
    print('Rendered', dest)
    if os.environ.get('ELSEWHERE_CHECK_TREES'):
        print('Nontransparent pixels in trees at', z, canopy_pixels(m))
