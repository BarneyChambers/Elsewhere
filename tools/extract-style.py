"""Optional. Rebuild the canvas style data & layer inventory from the adjacent Carto checkout."""
import yaml,re,json,pathlib,csv,shutil
base=pathlib.Path(__file__).resolve().parents[1]
carto=base.parent/'Upstream/openstreetmap-carto'
def read(p):return yaml.safe_load((carto/p).read_text(encoding='utf8'))
width=read('line-widths.yaml')
def widths(v):
 if isinstance(v,str):return widths(width['classes'][v])
 return {k:width['progressions'][val] if isinstance(val,str) else val for k,val in v.items()}
sizes={k[8:]:widths(v) for k,v in width['classes'].items() if k.startswith('highway_')}
icons={}
shopIcons=[]
for folder,names in {
 'amenity':'aerodrome entrance place_of_worship atm bar bank bench cafe cinema dentist doctors drinking_water fast_food hospital ice_cream library parking pharmacy post_box post_office pub restaurant school theatre bicycle_parking fuel',
 'tourism':'hotel museum',
 'shop':'bakery florist beauty clothes optician bicycle convenience books butcher shoes hairdresser jewelry deli gift supermarket laundry greengrocer electronics',
 'highway':'bus_stop traffic_light',
 'religion':'christian muslim buddhist hinduist shintoist',
 'leisure':'playground'
}.items():
 for n in names.split():
  path=carto/'symbols'/folder/(n+'.svg')
  if path.exists():
   text=path.read_text(encoding='utf8')
   icons[n]=text
   if folder=='shop':shopIcons.append(n)
colors={}
for f in ('style','buildings','landcover','road-colors-generated','roads','water','amenity-points'):
 for k,v in re.findall(r'^@([\w-]+):\s*(#[\da-fA-F]{3,6});',(carto/'style'/(f+'.mss')).read_text(encoding='utf8'),re.M):
  colors[k]=v
out='// Generated from OpenStreetMap Carto. See vendor/Carto.LICENSE.txt (CC0).\n'
for k,v in [('widths',sizes),('icons',icons),('shopIcons',shopIcons),('colors',colors)]:
 out+='export const '+k+'='+json.dumps(v,separators=(',',':'))+';\n'
(base/'src/style.js').write_bytes(out.encode('utf8'))
shutil.copy(carto/'LICENSE.txt',base/'vendor/Carto.LICENSE.txt')
project=read('project.mml')
(base/'docs').mkdir(exist_ok=True)
with (base/'docs/carto-layers.csv').open('w',encoding='utf8',newline='') as dest:
 writer=csv.writer(dest,lineterminator="\n")
 writer.writerow(['Order','Carto layer ID','Geometry','Min zoom in MML','Max zoom in MML','Data tables','SQL source'])
 lines=(carto/'project.mml').read_text(encoding='utf8').splitlines()
 for i,layer in enumerate(project['Layer'],1):
  props=layer.get('properties',{})
  q=layer.get('Datasource',{}).get('table','')
  tables=sorted(set(re.findall(r'\b(?:FROM|JOIN)\s+((?:planet_osm_|carto_|icesheet_|water_|simplified_)\w+)',q,re.I)))
  lineno=next(n for n,l in enumerate(lines,1) if l.strip()=='- id: '+layer['id'])
  writer.writerow([i,layer['id'],layer.get('geometry',''),props.get('minzoom',''),props.get('maxzoom',''),', '.join(tables),'project.mml#L'+str(lineno)])
print(len(project['Layer']),'layers,',len(project['Stylesheet']),'stylesheets,',len(icons),'symbols,',len(sizes),'highway classes')
