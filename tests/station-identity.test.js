import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM } from '../src/index.js';
import { centerBox, line, point } from '../src/math.js';

function stationAtCrossing(data, tracks, name) {
  const xml = toOSM(data).split('\n');
  const node = tag => {
    const matches = xml.filter(l => l.startsWith('<node ') && l.includes('k="railway" v="' + tag + '"'));
    assert.equal(matches.length, 1, tag);
    const row = matches[0],
      id = row.match(/<node id="(\d+)"/)[1];
    return {
      row,
      position: row.match(/lon="[^"]+" lat="[^"]+"/)[0],
      ways: xml.filter(l => l.includes('<nd ref="' + id + '"/>'))
    };
  };
  const station = node('station'),
    crossing = node('level_crossing');
  assert.equal(station.position, crossing.position);
  assert.ok(station.row.includes('k="name" v="' + name + '"'));
  assert.ok(station.row.includes('k="public_transport" v="station"'));
  assert.equal(station.ways.length, 0);
  assert.ok(!/public_transport|k="train"|k="name"/.test(crossing.row));
  assert.equal(crossing.ways.filter(l => l.includes('k="highway"')).length, 1);
  assert.equal(crossing.ways.filter(l => l.includes('k="railway" v="rail"')).length, tracks);
  return xml;
}

test('a branch station keeps its identity beside a level crossing in either feature order', () => {
  const w = new World('Survey-2e9b09eb'),
    p = [229960.826, -216740.698];
  for (const span of [60, 9]) {
    const data = extract(w, centerBox(p, span), { zoom: 18, origin: p });
    for (const features of [data.features, data.features.slice().reverse()]) {
      const rows = stationAtCrossing({ ...data, features }, 2, 'काशीगंज');
      assert.equal(rows.filter(l => l.includes('k="railway" v="crossing"')).length, 2);
    }
  }
});

test('a surface station within rounding distance of a crossing stays a separate site', () => {
  const items = [
    line(
      'street',
      [
        [-6, 0],
        [6, 0]
      ],
      { highway: 'secondary' }
    ),
    line(
      'branch',
      [
        [0, -6],
        [0, 6]
      ],
      { railway: 'rail' }
    ),
    point('station', [0.0001, 0.0002], { railway: 'station', public_transport: 'station', name: 'North Park' })
  ];
  const data = extract({ seed: 'station', query: () => items }, centerBox([0, 0], 7));
  stationAtCrossing(data, 1, 'North Park');
});
