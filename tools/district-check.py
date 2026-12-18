"""Read a synthetic district with only Python's standard XML and JSON tools.

Use one district directory, or --corpus DIR for a twenty-district survey.
Add --controls to exercise structural rejection independently of file hashes.
"""
import argparse
from collections import Counter, defaultdict
from hashlib import sha256
import json
import math
from pathlib import Path
import re
import sys
import xml.etree.ElementTree as ET

FILES = ('region.osm', 'region.geojson', 'world.json', 'streets.json')
SCALE = 10**7


def require(condition, reason):
    if not condition:
        raise ValueError(reason)


def unique(pairs):
    result = {}
    for key, value in pairs:
        require(key not in result, 'duplicate JSON key ' + key)
        result[key] = value
    return result


def bad_number(s):
    raise ValueError('invalid JSON number ' + s)


def decode(raw):
    return json.loads(raw, object_pairs_hook=unique, parse_constant=bad_number)


def finite(n):
    return type(n) in (int, float) and math.isfinite(n)


def point(p, box, where, eps=0.001):
    require(isinstance(p, list) and len(p) == 2 and all(map(finite, p)), where + ': invalid coordinate')
    x, y = p
    require(box[0]-eps <= x <= box[2]+eps and box[1]-eps <= y <= box[3]+eps, where + ': point outside crop')
    return tuple(p)


def rectangle(b, where):
    require(isinstance(b, list) and len(b) == 4 and all(map(finite, b))
            and b[0] < b[2] and b[1] < b[3], where + ': invalid bounds')


def grid(p):
    return tuple(round(v * SCALE) for v in p)


def projection(meta):
    lat = math.radians(meta['anchor']['lat'])
    lon = meta['anchor']['lon']
    ox, oy = meta['origin']
    require(-83 <= math.degrees(lat) <= 83 and abs(lon) <= 179, 'invalid geographic anchor')
    radius = 6378137 * math.cos(lat)
    north = math.log(math.tan(math.pi/4 + lat/2))

    def project(p):
        u = lon + math.degrees((p[0] - ox)/radius)
        v = math.degrees(2*math.atan(math.exp(north - (p[1]-oy)/radius)) - math.pi/2)
        return (u, v)

    a, b = project(meta['bounds'][:2]), project(meta['bounds'][2:])
    box = [a[0], b[1], b[0], a[1]]
    rectangle(box, 'geographic')
    require(-180 <= box[0] and box[2] <= 180 and -90 <= box[1] and box[3] <= 90, 'outside geographic range')
    return project, box


def signed_area(path):
    x, y = path[0]
    return sum((a-x)*(d-y) - (b-y)*(c-x)
               for (a, b), (c, d) in zip(path, path[1:]+path[:1]))


def inside(p, ring):
    x, y = p
    odd = False
    for (a, b), (c, d) in zip(ring, ring[1:]+ring[:1]):
        if min(a, c) <= x <= max(a, c) and min(b, d) <= y <= max(b, d) and (y-b)*(c-a) == (x-a)*(d-b):
            return True
        if (b > y) != (d > y) and x < a + (c-a)*(y-b)/(d-b):
            odd = not odd
    return odd


def world_file(data, meta):
    for key in ('seed', 'version', 'generatorId', 'bounds', 'zoom', 'origin', 'anchor'):
        require(data[key] == meta[key], 'world identity differs at ' + key)
    by_id = {}
    for f in data['features']:
        name, kind = f['id'], f['kind']
        require(isinstance(name, str) and name and name not in by_id, 'duplicate or missing feature ID')
        require(kind in ('area', 'line', 'point') and isinstance(f['tags'], dict), name + ': invalid feature')
        path = [point(p, meta['bounds'], name) for p in f['p']]
        require(path, name + ': empty geometry')
        xs, ys = zip(*path)
        real = [min(xs), min(ys), max(xs), max(ys)]
        box = f['box']
        require(len(box) == 4 and all(map(finite, box)), name + ': invalid feature bounds')
        if kind == 'point':
            # Platform chains and waterfalls have an extent including the
            # entire structure. Their symbol is a single surveyed position.
            require(len(path) == 1, name + ': multiple point coordinates')
            require(box[0] <= xs[0] <= box[2] and box[1] <= ys[0] <= box[3], name + ': marker outside bounds')
        else:
            require(all(abs(a-b) < .0011 for a, b in zip(box, real)), name + ': stale bounds')
        if kind == 'line':
            require(len(set(path)) >= 2, name + ': collapsed line')
        if kind == 'area':
            require(len(set(path)) >= 3 and abs(signed_area(path)) > 1e-10, name + ': collapsed area')
            for hole in f.get('holes', []):
                ring = [point(p, meta['bounds'], name) for p in hole]
                require(len(set(ring)) >= 3 and abs(signed_area(ring)) > 1e-10, name + ': collapsed hole')
                require(any(inside(p, path) for p in ring), name + ': hole outside shell')
        by_id[name] = f
    require(len(by_id) == meta['count'], 'feature count differs')
    require(sum(bool(f['tags'].get('building')) for f in by_id.values()) == meta['buildings'], 'building count differs')
    return by_id


def geo_file(data, meta, world, project, box):
    require(data['type'] == 'FeatureCollection' and data['synthetic'] is True, 'invalid GeoJSON collection')
    require(data['generator'] == 'Elsewhere ' + meta['version'], 'geographic version differs')
    for key in ('seed', 'generatorId', 'origin', 'anchor'):
        require(data[key] == meta[key], 'geographic identity differs at ' + key)
    points = set()
    seen = set()
    for f in data['features']:
        name = f['id']
        require(name in world and name not in seen, 'unmatched or duplicate geographic ID')
        seen.add(name)
        native = world[name]
        require(f['type'] == 'Feature' and f['properties'] == native['tags'], name + ': differing properties')
        kind = f['geometry']['type']
        coords = f['geometry']['coordinates']
        allowed = {'area': ('Polygon', 'MultiPolygon'), 'point': ('Point',), 'line': ('LineString',)}
        require(kind in allowed[native['kind']], name + ': geometry type differs')

        def check(p):
            q = grid(point(p, box, name, 6e-8))
            require(all(abs(a-b/SCALE) < 1e-12 for a, b in zip(p, q)), name + ': geographic precision')
            points.add(q)
            return q

        if kind in ('Point', 'LineString'):
            actual = [check(p) for p in ([coords] if kind == 'Point' else coords)]
            expected = []
            for p in native['p']:
                q = grid(project(p))
                if not expected or q != expected[-1]:
                    expected.append(q)
            require(actual == expected, name + ': projected path differs')
            require(len(actual) >= (1 if kind == 'Point' else 2), name + ': collapsed geographic path')
        else:
            polys = [coords] if kind == 'Polygon' else coords
            require(polys, name + ': empty polygon set')
            for poly in polys:
                require(poly, name + ': empty polygon')
                for i, ring in enumerate(poly):
                    path = [check(p) for p in ring]
                    require(len(path) >= 4 and path[0] == path[-1], name + ': open ring')
                    require(all(a != b for a, b in zip(path, path[1:])), name + ': repeated vertex')
                    require(signed_area(path) * (-1 if i else 1) > 0, name + ': invalid winding or area')
                    if i == 0:
                        shell = path[:-1]
                    else:
                        require(all(inside(p, shell) for p in path[:-1]), name + ': inner ring outside shell')
    for name in world.keys() - seen:
        f = world[name]
        planar = {grid(project(p)) for p in f['p']}
        require((f['kind'] == 'line' and len(planar) < 2) or
                (f['kind'] == 'area' and abs(signed_area([grid(project(p)) for p in f['p']])) <= 2),
                name + ': omitted geographic feature')
    return points



def osm_file(root, meta, geo_points, box):
    require(root.tag == 'osm' and root.get('version') == '0.6' and root.get('upload') == root.get('download') == 'never',
            'invalid OSM header')
    require(meta['generatorId'] in root.attrib['generator'], 'OSM identity differs')
    extent = root.findall('bounds')
    require(len(extent) == 1, 'missing or duplicate OSM bounds')
    actual = [float(extent[0].attrib[k]) for k in ('minlon', 'minlat', 'maxlon', 'maxlat')]
    require(all(abs(x-y) <= 6e-8 for x, y in zip(actual, box)), 'OSM bounds differ')
    nodes, ways = {}, {}
    count = Counter()
    for item in root:
        kind = item.tag
        if kind == 'bounds':
            continue
        require(kind in ('node', 'way', 'relation'), 'unexpected OSM entity')
        ident = int(item.attrib['id'])
        count[kind] += 1
        require(ident == count[kind] and item.get('version') == '1', 'invalid local OSM ID or version')
        tags = unique((q.attrib['k'], q.attrib['v']) for q in item.findall('tag'))
        require(all(k and v for k, v in tags.items()), 'empty OSM key or value')
        allowed = {'node': (), 'way': ('nd',), 'relation': ('member',)}
        require(all(t.tag == 'tag' or t.tag in allowed[kind] for t in item), 'invalid child in OSM ' + kind)
        if kind == 'node':
            p = [float(item.attrib[k]) for k in ('lon', 'lat')]
            nodes[ident] = grid(point(p, box, 'OSM', 6e-8))
        elif kind == 'way':
            refs = [int(t.attrib['ref']) for t in item.findall('nd')]
            require(2 <= len(refs) <= 2000 and all(n in nodes for n in refs), 'invalid OSM way node')
            require(all(a != b for a, b in zip(refs, refs[1:])), 'repeated OSM way node')
            ways[ident] = refs
        else:
            members = [(m.attrib['type'], int(m.attrib['ref']), m.attrib['role']) for m in item.findall('member')]
            require(members and all((t == 'node' and n in nodes) or (t == 'way' and n in ways)
                                    for t, n, _ in members), 'missing OSM member')
            roles = [(t, role) for t, _, role in members]
            if tags['type'] == 'restriction':
                require(roles == [('way', 'from'), ('node', 'via'), ('way', 'to')], 'invalid restriction roles')
                (a, via, b) = [n for _, n, _ in members]
                require(all(via in (ways[k][0], ways[k][-1]) for k in (a, b)), 'disconnected restriction')
                count['restrictions'] += 1
            elif tags['type'] == 'multipolygon':
                require(('way', 'outer') in roles and all(t == 'way' and r in ('outer', 'inner') for t, r in roles),
                        'unmatched multipolygon role')
                # A long boundary may consist of several 2,000-node ways.
                ends = Counter((role, end) for _, n, role in members for end in (ways[n][0], ways[n][-1]))
                require(not any(d % 2 for d in ends.values()), 'open OSM multipolygon')
            else:
                require(tags['type'] == 'route' and all(t == 'way' for t, _ in roles), 'unknown OSM relation')
    require(geo_points <= set(nodes.values()), 'GeoJSON coordinate missing in OSM')
    return count


def streets_file(graph, meta, world):
    for key in ('seed', 'version', 'generatorId', 'bounds', 'units'):
        require(graph[key] == meta[key], 'street identity differs at ' + key)
    nodes, edges = graph['nodes'], graph['edges']
    require(len(nodes) == meta['nodes'] and len(edges) == meta['edges'], 'street counts differ')
    expected, actual, incoming, outgoing = Counter(), Counter(), defaultdict(set), defaultdict(set)

    def valid(n):
        return type(n) is int and 0 <= n < len(nodes)

    for i, node in enumerate(nodes):
        require(valid(node['id']) and node['id'] == i, 'invalid node index')
        point(node['p'], meta['bounds'], 'street')
        for n, distance, fid in node['next']:
            require(valid(n) and n != i and finite(distance) and distance > 0, 'invalid adjacency')
            actual[i, n, distance, fid] += 1
    for edge in edges:
        a, b, fid = edge['a'], edge['b'], edge['way']
        require(valid(a) and valid(b) and a != b, 'invalid street endpoint')
        require(fid in world and world[fid]['kind'] == 'line' and 'highway' in world[fid]['tags'],
                'missing street source')
        way = world[fid]
        direction = way['tags'].get('oneway')
        one = direction in ('yes', 'true', '1', '-1')
        require(edge['oneway'] is one, 'direction disagrees with road')
        metres, seconds = edge['metres'], edge['seconds']
        p, q = nodes[a]['p'], nodes[b]['p']
        require(finite(seconds) and seconds > 0 and finite(metres) and metres > 0 and
                metres >= math.dist(p, q) - 1e-6, 'impossible street dimensions')
        path = way['p'] if direction != '-1' else way['p'][::-1]
        # Exported junctions share a centimetre key. Each endpoint may
        # move by just under the diagonal of one cell in the graph.
        require(any(math.dist(p, u) < .0142 and math.dist(q, v) < .0142 for u, v in zip(path, path[1:])),
                'street edge detached from ' + fid)
        expected[a, b, metres, fid] += 1
        if not one:
            expected[b, a, metres, fid] += 1
    require(actual == expected, 'street adjacency differs from directed edges')
    for a, b, _, fid in expected:
        incoming[b].add(a)
        outgoing[a].add(b)
    turns = graph.get('turns')
    roads = {fid: world[fid]['tags']['highway'] for _, _, _, fid in expected
             if world[fid]['tags']['highway'] in ('motorway', 'motorway_link')}
    if not turns:
        require('motorway_link' not in roads.values(), 'missing motorway turns')
        return 0
    states = turns['states']
    require(all(name in world and world[name]['tags'].get('highway') == t
                for name, t in turns['ways'].items()), 'turn references unknown highway')
    require(roads.items() <= turns['ways'].items(), 'missing controlled road')
    referenced = set()
    for at, prev in turns['arrivals'].items():
        j = int(at)
        require(str(j) == at and valid(j) and prev, 'invalid approach')
        for src, state in prev.items():
            i = int(src)
            require(str(i) == src and i in incoming[j] and type(state) is int, 'unreachable approach')
            idx = state-len(nodes)
            require(0 <= idx < len(states) and idx not in referenced, 'missing or duplicate turn state')
            record = states[idx]
            require(record['at'] == j and record['blocked'] and
                    all(valid(n) and n in outgoing[j] for n in record['blocked']), 'invalid turn target')
            referenced.add(idx)
    require(len(referenced) == len(states), 'lost motorway approaches')
    return len(states)



def district(path, controls=False):
    meta = decode((path/'manifest.json').read_bytes())
    require(meta.get('synthetic') is True and meta['units'] == 'm' and meta['orientation'] == 'east,south',
            'unexpected units or orientation')
    require(re.fullmatch('[0-9a-f]{64}', meta['generatorId']) and isinstance(meta['seed'], str), 'invalid identity')
    rectangle(meta['bounds'], 'manifest')
    point(meta['origin'], meta['bounds'], 'origin')
    require(set(meta['files']) == set(FILES), 'incomplete export inventory')
    require(meta['osm_sha256'] == meta['files']['region.osm']['sha256'], 'OSM digest differs')
    raw = {name: (path/name).read_bytes() for name in FILES}
    for name, data in raw.items():
        require(meta['files'][name] == {'bytes': len(data), 'sha256': sha256(data).hexdigest()}, name + ': file mismatch')
    project, box = projection(meta)
    native = decode(raw['world.json'])
    geo = decode(raw['region.geojson'])
    graph = decode(raw['streets.json'])
    root = ET.fromstring(raw['region.osm'])
    world = world_file(native, meta)
    points = geo_file(geo, meta, world, project, box)
    tally = osm_file(root, meta, points, box)
    tally.update({'world': len(world), 'geographic': len(geo['features']),
                  'edges': len(graph['edges']), 'states': streets_file(graph, meta, world)})
    if controls:
        # Bypass checksum checks explicitly to test structural rejection.
        def reject(d, k, new, test, reason):
            saved, d[k] = d[k], new
            try:
                test()
            except ValueError as exc:
                require(reason in str(exc), 'unexpected control failure: ' + str(exc))
                tally['rejections'] += 1
            else:
                raise ValueError('failed to reject ' + reason)
            finally:
                d[k] = saved
        nd = root.find('way/nd')
        reject(nd.attrib, 'ref', '-1', lambda: osm_file(root, meta, points, box), 'invalid OSM way node')
        area = next(f for f in geo['features'] if f['geometry']['type'] == 'Polygon')
        ring = area['geometry']['coordinates'][0]
        reject(ring, -1, ring[1], lambda: geo_file(geo, meta, world, project, box), 'open ring')
        reject(native['features'][0]['p'], 0, [meta['bounds'][0]-1, meta['bounds'][1]],
               lambda: world_file(native, meta), 'outside crop')
        reject(graph['edges'][0], 'way', '?', lambda: streets_file(graph, meta, world), 'missing street source')
        if tally['states']:
            reject(graph['turns'], 'arrivals', {}, lambda: streets_file(graph, meta, world), 'lost motorway approaches')
    return tally


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('path', type=Path)
    parser.add_argument('--corpus', action='store_true')
    parser.add_argument('--controls', action='store_true')
    args = parser.parse_args()
    paths = [args.path]
    if args.corpus:
        paths = sorted(p for p in args.path.iterdir() if p.is_dir() and re.fullmatch(r'\d\d-\w+', p.name))
        require(len(paths) == 20, 'expected 20 survey districts')
    errors, counts = [], Counter()
    for p in paths:
        try:
            result = district(p, args.controls and (not args.corpus or p.name in ('02-small', '03-slips')))
            counts.update(result)
            print(p.name, result['world'], result['edges'], result['states'], flush=True)
        except (KeyError, IndexError, TypeError, ValueError, OverflowError, ET.ParseError, OSError) as error:
            errors.append((p.name, str(error)))
            print('FAIL', p.name, error, file=sys.stderr, flush=True)
    print(json.dumps({'districts': len(paths), 'totals': counts, 'failed': errors}, indent=2))
    return int(bool(errors))


if __name__ == '__main__':
    sys.exit(main())
