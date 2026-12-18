"""Replay the original downtown OSM street survey, without GIS dependencies."""
import csv
import json
import math
from pathlib import Path
import subprocess
import sys
from xml.etree.ElementTree import iterparse

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'tests'))
from street_form import StreetGraph

# Keep the access classes, georeferencing and 300 m margin in density.py.
ROADS = {
    'motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified',
    'residential', 'living_street', 'motorway_link', 'trunk_link',
    'primary_link', 'secondary_link', 'tertiary_link',
}
Y_SCALE = 111319.49
X_SCALE = Y_SCALE * math.cos(math.radians(50.63))
EXPORT = """
import { World, extract, toOSM } from './src/index.js';
const world = new World(process.argv[1]);
const model = extract(world, [-1100,-1265,1100,935]);
process.stdout.write(toOSM(model));
"""


def street_graph(stream):
    """Read physical arms by shared node reference, preserving grade separation."""
    graph = StreetGraph(1600)
    nodes = {}
    for _, item in iterparse(stream):
        if item.tag == 'node':
            x = (float(item.attrib['lon']) + 30) * X_SCALE
            y = (float(item.attrib['lat']) - 50.63) * Y_SCALE
            nodes[int(item.attrib['id'])] = (x, y)
        elif item.tag == 'way':
            tags = {tag.attrib['k']: tag.attrib['v'] for tag in item.findall('tag')}
            if tags.get('highway') in ROADS and tags.get('area') != 'yes':
                refs = [int(nd.attrib['ref']) for nd in item.findall('nd')]
                if len(refs) >= 2:
                    graph.add(refs, (nodes[k] for k in refs))
        if item.tag in ('node', 'way', 'relation'):
            item.clear()
    return graph


def measure(seed):
    with subprocess.Popen(
        ['node', '--input-type=module', '-e', EXPORT, '--', seed],
        stdout=subprocess.PIPE, cwd=ROOT,
    ) as process:
        sample = street_graph(process.stdout)
        if process.wait():
            raise RuntimeError('Could not export ' + seed)
    return sample.metrics()


def improved(before, after):
    # Require a joint gain in all three continuity measures. An increase
    # in dangling streets disqualifies a sample, even with more crossings.
    return (
        after['junctions_4plus_pct'] > before['junctions_4plus_pct']
        and after['median_span_m'] > before['median_span_m']
        and after['spans_under_30m_pct'] < before['spans_under_30m_pct']
        and after['ends_per_km2'] <= before['ends_per_km2']
    )


def compare():
    with (ROOT / 'docs/street-form.csv').open(encoding='utf-8') as csvfile:
        original = [r for r in csv.DictReader(csvfile) if r['source'] == '293f948']
    rows = {}
    for row in original:
        seed = row['window']
        if seed in rows or row['side_m'] != '1600':
            raise ValueError('Unexpected survey window ' + seed)
        before = {k: float(v) for k, v in row.items() if k not in ('source', 'window', 'side_m')}
        now = measure(seed)
        rows[seed] = {'before': before, 'after': now, 'improved': improved(before, now)}
        print(seed, json.dumps(now), file=sys.stderr, flush=True)
    gains = [seed for seed, values in rows.items() if values['improved']]
    return {'baseline': '293f948', 'side_m': 1600, 'centres': rows, 'improved': gains}


if __name__ == '__main__':
    report = compare()
    print(json.dumps(report, indent=2))
    rows = report['centres']
    if len(rows) != 12 or len(report['improved']) < 6:
        raise SystemExit('Expected 12 centres and at least six improvements')
    if rows['Wintersea']['after']['junctions_4plus_pct'] <= max(
        v['after']['junctions_4plus_pct'] for k, v in rows.items() if k != 'Wintersea'
    ):
        raise SystemExit('The planned grid has lost its distinctive pattern')
