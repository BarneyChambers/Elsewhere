"""Optional validation of the emitted OSM, independent of the JS generator.
Uses pyosmium for references and Shapely for actual geometry intersections.
"""
import json,sys,collections,osmium
from pathlib import Path
from shapely import Polygon,LineString,STRtree,MultiPolygon
from shapely.geometry import shape as as_shape
from shapely.validation import explain_validity
from xml.etree import ElementTree as ET

def verify_vectors(path):
    for item in json.loads(path.read_text(encoding='utf-8'))['features']:
        if 'kind' in item:
            if item['kind']!='area':continue
            geom=Polygon(item['p'],item.get('holes',[]))
        else:
            if not item['geometry']['type'].endswith('Polygon'):continue
            geom=as_shape(item['geometry'])
            for shell in getattr(geom,'geoms',[geom]):
                assert shell.exterior.is_ccw and not any(h.is_ccw for h in shell.interiors),item['id']
        assert geom.is_valid and geom.area>0,(path.name,item['id'],explain_validity(geom))

def assemble(parts):
    while parts:
        p=list(parts.pop())
        while p[-1]!=p[0]:
            edge=next((s for s in parts if s[0]==p[-1]),None)
            assert edge,'open multipolygon ring'
            p.extend(edge[1:])
            parts.remove(edge)
        yield Polygon(p)

def verify(filename):
    tree=ET.parse(filename)
    root=tree.getroot()
    coordinates={n.get('id'):(float(n.get('lon')),float(n.get('lat'))) for n in root.findall('node')}
    seen={'node':set(coordinates),'way':set(),'relation':set()}
    buildings=[];roads=[];water=[];invalid=[];stats=collections.Counter()
    members={m.get('ref'):None for r in root.findall('relation') for m in r.findall('member')}
    for w in root.findall('way'):
        seen['way'].add(w.get('id'))
        t={p.get('k'):p.get('v') for p in w.findall('tag')}
        refs=[p.get('ref') for p in w.findall('nd')]
        assert 2<=len(refs)<=2000
        assert all(a!=b for a,b in zip(refs,refs[1:]))
        p=[coordinates[ref] for ref in refs]
        if w.get('id') in members:members[w.get('id')]=p
        if 'highway' in t:
            if not t.get('bridge') and t.get('highway') not in ('track','footway','cycleway','path'):
                roads.append(LineString(p))
            if 'bridge' in t:stats['bridges']+=1
        elif p[0]==p[-1] and len(p)>3 and 'railway' not in t and 'waterway' not in t:
            poly=Polygon(p)
            if not poly.is_valid:
                invalid.append((w.get('id'),str(t)[:38],explain_validity(poly)))
                continue
            if 'building' in t:buildings.append(poly)
            if t.get('natural')=='water':water.append(poly)
    stats['simple_buildings']=len(buildings)
    for r in root.findall('relation'):
        seen['relation'].add(r.get('id'))
        for m in r.findall('member'):assert m.get('ref') in seen[m.get('type')]
        t={p.get('k'):p.get('v') for p in r.findall('tag')}
        if t.get('type')!='multipolygon':continue
        def rings(role):
            return list(assemble([members[m.get('ref')] for m in r.findall('member') if m.get('role')==role]))
        outer=sorted(rings('outer'),key=lambda p:p.area)
        holes=[[] for _ in outer]
        for hole in rings('inner'):
            i=next((j for j,p in enumerate(outer) if p.covers(hole)),None)
            assert i is not None,('orphan inner',r.get('id'))
            holes[i].append(hole.exterior)
        parts=[Polygon(p.exterior,h) for p,h in zip(outer,holes)]
        geom=MultiPolygon(parts)
        if not geom.is_valid:invalid.append(('relation '+r.get('id'),str(t)[:54],explain_validity(geom)))
        elif 'building' in t:buildings.extend(parts)
        elif t.get('natural')=='water':water.extend(parts)
    for name in seen:stats[name]=len(seen[name])
    stats['all_buildings']=len(buildings);stats['invalid_rings']=len(invalid)
    if invalid:print('Geometry issues',invalid[:5])
    if buildings:
        ix=STRtree(buildings)
        for name,other in [('building_overlap',buildings),('building_road',roads),('building_water',water)]:
            if not other:stats[name]=0;continue
            pairs=ix.query(other,predicate='intersects').T
            n=0
            for i,j in pairs:
                if name=='building_overlap' and i>=j:continue
                shape=buildings[j].intersection(other[i])
                if (shape.length>1e-6 if name=='building_road' else shape.area>1e-11):n+=1
            stats[name]=n
    # Pyosmium independent parse with correct referenced locations.
    class Reader(osmium.SimpleHandler):
        def way(self,w):
            for n in w.nodes:assert n.location.valid()
    Reader().apply_file(filename,locations=True,idx='flex_mem')
    print(json.dumps(stats,indent=2))
    assert not invalid and not stats['building_overlap'] and not stats['building_water'] and not stats['building_road']
if __name__=='__main__':
    verify(sys.argv[1])
    for file in sys.argv[2:]:verify_vectors(Path(file))

