"""Measure OSM in metric windows. An optional reference check with no training or copied geometry."""
from collections import Counter
import sys, json, math
import osmium
from street_form import StreetGraph
from shapely import LineString, Polygon, box

# Square metres on a small, locally flat tangent plane for a scale check.
def survey(source, samples):
    windows=[]
    for name, lat, lon, width in samples:
        windows.append((name,lat,lon,box(-width/2,-width/2,width/2,width/2),Counter()))
    graphs = {name: StreetGraph(width) for name, _, _, width in samples}
    roads={'motorway','trunk','primary','secondary','tertiary','unclassified','residential',
           'living_street','motorway_link','trunk_link','primary_link','secondary_link','tertiary_link'}
    def xy(x,y,lat,lon):
        return ((x-lon)*111319.49*math.cos(math.radians(lat)),(y-lat)*111319.49)
    def poi(t): return any(key in t for key in ['shop','tourism','amenity','office','leisure','craft'])
    def count_poi(counts, tags):
        if not poi(tags): return
        counts['poi']+=1
        for key in ('amenity','shop','tourism'):
            value=tags.get(key)
            if value: counts[key+'='+value]+=1
    class Handler(osmium.SimpleHandler):
        def node(self,n):
            if not len(n.tags): return
            for name, lat, lon, rect, counts in windows:
                x,y=xy(n.location.lon,n.location.lat,lat,lon)
                if max(abs(x),abs(y))<=rect.bounds[2]:
                    count_poi(counts, n.tags)
                    if n.tags.get('addr:housenumber'):counts['addresses']+=1
        def way(self,w):
            if len(w.nodes)<2: return
            if not (w.tags.get('highway') or w.tags.get('building') or poi(w.tags)):return
            try: first=w.nodes[0].location; a,b=first.lon,first.lat
            except osmium.InvalidLocationError:return
            for name, lat, lon, rect, counts in windows:
                # Ignore ways starting more than 5km outside to keep the full-country scan economical.
                x,y=xy(a,b,lat,lon)
                if max(abs(x),abs(y))>rect.bounds[2]+5000:continue
                try: coords=[xy(n.lon,n.lat,lat,lon) for n in w.nodes]
                except osmium.InvalidLocationError:continue
                if w.tags.get('highway'):
                    hw=w.tags.get('highway')
                    shape=LineString(coords)
                    if not shape.intersects(rect):continue
                    if hw in roads and w.tags.get('area') != 'yes':
                        graphs[name].add((n.ref for n in w.nodes), coords)
                    metric='roads_km' if hw in roads else 'service_km' if hw=='service' else 'other_highways_km'
                    counts[metric]+=shape.intersection(rect).length/1000
                if w.is_closed() and len(coords)>=4:
                    shape=Polygon(coords)
                    if rect.covers(shape.centroid):
                        count_poi(counts, w.tags)
                        if w.tags.get('building') and w.tags.get('building')!='no':
                            counts['buildings']+=1
                            counts['footprint_pct']+=shape.area/rect.area*100
                        if w.tags.get('addr:housenumber'): counts['addresses']+=1
    Handler().apply_file(source,locations=True,idx='flex_mem')
    return {name:{k:round(v if k.endswith('pct') else v*1e6/rect.area,2) for k,v in sorted(counts.items())} | graphs[name].metrics()
            for name,lat,lon,rect,counts in windows}

if __name__=='__main__':
    windows=[('Luxembourg Centre',49.6118,6.1315,1600),('Gare',49.6017,6.1315,1200),
        ('Belair',49.6115,6.106,1600),('Esch-sur-Alzette',49.496,5.979,1600),
        ('Mersch',49.75,6.106,1600),('Rural west',49.73,5.936,3200)]
    # Alternatively specify latitude longitude width_m to sample an export.
    if len(sys.argv)==5:windows=[('sample',*map(float,sys.argv[2:]))]
    print(json.dumps(survey(sys.argv[1],windows),indent=2))
