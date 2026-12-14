import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toOSM } from '../src/index.js';
import { centerBox, dist, line, point } from '../src/math.js';

function tracks(xml) {
  return xml
    .match(/<way .*?<\/way>/g)
    .filter(w => w.includes('k="railway" v="subway"'))
    .map(w => w.match(/<nd ref="\d+"\/>/g));
}
const shared = ([a, b]) => a.filter(x => b.includes(x));
const tunnel = (ref, ps, id = ref) => line(id, ps, { railway: 'subway', tunnel: 'yes', layer: '-2', ref });
const sample = rows => extract({ seed: 'test', query: () => rows }, [-50, -50, 50, 50]);

test('T2 and T3 cross without sharing a track node, even at adjacent crop edges', () => {
  const w = new World('Survey-951a746e'),
    p = [-62460.49435768791, 327295.67661580886];
  for (const dx of [0, 85, -85]) {
    const e = extract(w, centerBox([p[0] + dx, p[1]], 85), { zoom: 17 });
    const lines = e.features.filter(f => f.tags.railway === 'subway');
    assert.deepEqual(
      lines.map(f => f.tags.ref),
      ['T2', 'T3']
    );
    if (dx === 0) assert.ok(!lines.some(f => f.p.some(q => dist(p, q) < 0.001)));
    else assert.ok(lines.every(f => f.p.some(q => dist(p, q) < 0.001)));
    assert.deepEqual(shared(tracks(toOSM(e))), []);
  }
});
test('station spacers and rounded vertices belong to the correct subway service', () => {
  const station = point('stop', [0, 0], { railway: 'station', station: 'subway', ref: 'T2', layer: '-2' });
  const t2 = tunnel('T2', [
    [-30, 0],
    [30, 0]
  ]);
  const t3 = tunnel('T3', [
    [0, -30],
    [0, 30]
  ]);
  const data = sample([t2, t3, station]);
  assert.equal(data.features.find(f => f.id === 'T2').p.length, 3);
  assert.equal(data.features.find(f => f.id === 'T3').p.length, 2);
  const near = tunnel('T3', [
    [0, -30],
    [0.0001, 0.0001],
    [0, 30]
  ]);
  const xml = toOSM(sample([t2, near, station]));
  assert.deepEqual(shared(tracks(xml)), []);
  const id = xml.match(/<node id="(\d+)" [^>]*><tag k="railway" v="station"/)[1];
  assert.ok(tracks(xml)[0].includes('<nd ref="' + id + '"/>'));
});
test('same-service sections, explicit switches and ordinary surface streets still join', () => {
  const a = tunnel(
      'T2',
      [
        [-40, 0],
        [0, 0]
      ],
      'a'
    ),
    b = tunnel(
      'T2',
      [
        [0, 0],
        [30, 0]
      ],
      'b'
    );
  assert.equal(shared(tracks(toOSM(sample([a, b])))).length, 1);
  const cross = [
    tunnel('T2', [
      [-30, 0],
      [30, 0]
    ]),
    tunnel('T3', [
      [0, -30],
      [0, 30]
    ])
  ];
  const joint = point('switch', [0, 0], { railway: 'switch', layer: '-2' });
  assert.equal(shared(tracks(toOSM(sample([...cross, joint])))).length, 1);
  const streets = cross.map(t => line(t.id, t.p, { highway: 'residential' }));
  const fs = sample(streets).features;
  assert.ok(fs.every(f => f.p.length === 3 && dist(f.p[1], [0, 0]) < 0.001));
});
