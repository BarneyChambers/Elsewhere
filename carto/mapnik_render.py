"""Draw the Carto stylesheet directly with Mapnik. Takes a WGS84 anchor from the extract manifest."""
import math
import json
import mapnik
import sys
import pathlib
R=6378137.
manifest=json.loads(pathlib.Path('/data/manifest.json').read_text(encoding='utf-8'))
lat=math.radians(manifest['anchor']['lat'])
lon=math.radians(manifest['anchor']['lon'])
mx=R*lon
my=R*math.asinh(math.tan(lat))
width,height=1600,1040
mapnik.register_fonts('/usr/share/fonts/truetype/noto')
m=mapnik.Map(width,height)
mapnik.load_map(m,'/tmp/style/project.xml',False)
print('Mapnik',mapnik.mapnik_version_string(),len(m.layers),'compiled layers')
m.buffer_size=192
for arg in (sys.argv[1:] or ['16','17','18']):
    z=int(arg)
    radius=math.pi*R/(256*2**z)
    m.zoom_to_box(mapnik.Box2d(mx-radius*width,my-radius*height,mx+radius*width,my+radius*height))
    dest='/out/carto-z'+str(z)+'.png'
    mapnik.render_to_file(m,dest,'png')
    print('Rendered',dest)

