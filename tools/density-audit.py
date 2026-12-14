"""Measure the same downtown window in several worlds. Requires osmium and shapely."""
from concurrent.futures import ThreadPoolExecutor
import json
from pathlib import Path
from statistics import median
import subprocess
import sys
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
SEEDS = [
    'Halcyon', 'barney', 'Survey-6fa9cce3', 'Survey-00af9e7b',
    'Survey-10d7022a', 'Survey-22e0779f', 'Caldera', 'Solace',
    'Alpine', 'Tango', 'Orion', 'Wintersea'
]


def measure(seed):
    # Leave 300 m of context on all four sides for boundary buildings.
    with TemporaryDirectory() as folder:
        subprocess.run(
            ['node', str(ROOT / 'tools/export.mjs'), folder, seed, '0', '-165', '2200', '2200'],
            check=True, stdout=subprocess.DEVNULL
        )
        data = json.loads(subprocess.check_output([
            sys.executable, str(ROOT / 'tests/density.py'),
            str(Path(folder) / 'region.osm'), '50.63', '-30', '1600'
        ]))
        return {'seed': seed, **data['sample']}


if __name__ == '__main__':
    with ThreadPoolExecutor(max_workers=2) as pool:
        rows = list(pool.map(measure, sys.argv[1:] or SEEDS))
    summary = {}
    for key in [
        'junctions_per_km2', 'ends_per_km2', 'junctions_4plus_pct', 'median_span_m', 'spans_under_30m_pct',
        'roads_km', 'footprint_pct', 'buildings', 'service_km', 'poi',
        'amenity=post_office', 'amenity=pharmacy', 'amenity=restaurant',
        'amenity=cafe', 'amenity=bank', 'shop=books', 'shop=supermarket', 'tourism=hotel'
    ]:
        # A missing shop category has zero examples. A sample with no
        # junctions has no meaningful percentage or median street interval.
        optional = key in ('junctions_4plus_pct', 'median_span_m', 'spans_under_30m_pct')
        values = [row.get(key, 0) for row in rows if not optional or key in row]
        if not values:
            continue
        summary[key] = {'min': min(values), 'median': round(median(values), 2), 'max': max(values)}
    print(json.dumps({'width_m': 1600, 'samples': rows, 'summary': summary}, indent=2))
