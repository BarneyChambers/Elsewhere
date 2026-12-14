"""Read the serialized motorway arms independently with Python's XML parser.

Run after node tools/interchange-audit.mjs 65 --turns --osm=qa/exits
with python tools/turn-xml.py qa/exits. Use a new output directory each time.
"""
from collections import Counter, defaultdict
import json
import math
from pathlib import Path
import sys
import xml.etree.ElementTree as ET


def tags(item):
    return {t.attrib['k']: t.attrib['v'] for t in item.iterfind('tag')}


def check(root):
    points = {p.attrib['id']: (float(p.attrib['lon']), float(p.attrib['lat']))
              for p in root.iterfind('node')}
    arms = defaultdict(list)
    for way in root.iterfind('way'):
        data = tags(way)
        kind = data.get('highway')
        if kind not in ('motorway', 'motorway_link'):
            continue
        wid = way.attrib['id']
        ids = [q.attrib['ref'] for q in way.iterfind('nd')]
        if len(ids) < 2 or any(i not in points for i in ids):
            raise ValueError(f'Broken reference on way {wid}')
        if kind == 'motorway_link' and data.get('oneway') != 'yes':
            raise ValueError(f'Unmarked ramp direction on {wid}')
        for end, adj, first in [(ids[0], ids[1], True), (ids[-1], ids[-2], False)]:
            x, y = points[end]
            x1, y1 = points[adj]
            # Bearing from the common tip toward the next vertex of an arm.
            bearing = math.atan2(y1 - y, (x1 - x) * math.cos(math.radians(y)))
            if (x, y) == (x1, y1):
                raise ValueError(f'Zero length arm at {end}')
            two_way = data.get('oneway') == 'no'
            arms[end].append((wid, kind, bearing, two_way or not first, two_way or first))
    expected = set()
    for via, ways in arms.items():
        if not any(w[1] == 'motorway' for w in ways):
            continue
        for a, atk, angle, inbound, _ in ways:
            for b, btk, other, _, outbound in ways:
                if not inbound or not outbound or a == b:
                    continue
                if atk == btk == 'motorway':
                    continue
                # Arms less than a right angle apart require the driver to
                # reverse direction. Both permitted arms must remain routable.
                if math.cos(other - angle) > 0:
                    expected.add((a, via, b))

    actual = set()
    for rel in root.iterfind('relation'):
        data = tags(rel)
        if data.get('type') != 'restriction':
            continue
        if data.get('restriction') != 'no_u_turn':
            raise ValueError(f'Unexpected restriction {data}')
        members = [(m.attrib['role'], m.attrib['type'], m.attrib['ref'])
                   for m in rel.iterfind('member')]
        if sorted((r, k) for r, k, _ in members) != [('from', 'way'), ('to', 'way'), ('via', 'node')]:
            raise ValueError(f'Invalid members {members}')
        refs = {r: v for r, _, v in members}
        turn = (refs['from'], refs['via'], refs['to'])
        if turn in actual:
            raise ValueError(f'Duplicate restriction {turn}')
        actual.add(turn)
    if expected != actual:
        raise ValueError(f'Missing {expected - actual}, unexpected {actual - expected}')
    return len(actual)


def audit(directory):
    files = sorted(directory.glob('*.osm'))
    if not files:
        raise ValueError('Missing extracts')
    totals = Counter()
    coverage = defaultdict(set)
    problems = []
    negative = False
    for path in files:
        site, kind = path.stem.split('-')
        coverage[site].add(kind)
        try:
            root = ET.parse(path).getroot()
            count = check(root)
            if kind == 'full' and count < 6:
                raise ValueError('Fewer than six prohibited turns on a full interchange')
            if not negative and count:
                # Prove that a well-formed but incomplete file is detected.
                missing = next(r for r in root.iterfind('relation') if tags(r).get('type') == 'restriction')
                root.remove(missing)
                try:
                    check(root)
                except ValueError:
                    negative = True
            group = 'full' if kind == 'full' else 'partial'
            totals[group] += 1
            totals[group + '_restrictions'] += count
        except (ET.ParseError, KeyError, ValueError) as error:
            problems.append({'file': path.name, 'problem': str(error)})
    if any(items != {'full', 'east', 'west'} for items in coverage.values()):
        raise ValueError('Incomplete sample of cropped junctions')
    if {int(n) for n in coverage} != set(range(1, len(coverage) + 1)):
        raise ValueError('Gap in exit numbering')
    print(json.dumps(dict(exits=len(coverage), **totals, broken_detected=negative, problems=problems), indent=2))
    return 1 if problems or not negative else 0


if __name__ == '__main__':
    sys.exit(audit(Path(sys.argv[1])))
