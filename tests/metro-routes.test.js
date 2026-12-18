import test from 'node:test';
import assert from 'node:assert/strict';
import { World, metersPerPixel, extract, toOSM } from '../src/index.js';
import { centerBox, length } from '../src/math.js';

test('short metro links retain names and only through corridors carry national numbers', () => {
  const seed = 'Survey-00af9e7b',
    w = new World(seed),
    m = metersPerPixel(11.76);
  const box = centerBox([7372, -4104], 640 * m, 377.5 * m);
  const roads = w.query(box, 11.76).filter(f => f.kind === 'line' && f.tags.highway);
  const links = roads.filter(f => f.id.includes('/connector/'));
  assert.ok(links.length > 180);
  assert.ok(links.some(f => f.tags.highway === 'secondary'));
  for (const f of links) {
    assert.ok(f.tags.name);
    assert.equal(f.tags.ref, undefined);
  }
  const corridors = roads.filter(f => ['primary', 'trunk'].includes(f.tags.highway));
  assert.ok(corridors.length >= 10);
  for (const f of corridors) {
    assert.ok(length(f.p) > 20000);
    assert.match(f.tags.ref, /^NH [0-9]+$/);
  }
  assert.ok(roads.some(f => f.tags.highway === 'secondary' && f.tags.ref && length(f.p) > 20000));
  const byId = new Map(w.cityNetwork().map(f => [f.id, f]));
  for (const f of links) assert.deepEqual(f.p, byId.get(f.id).p);
  const detail = new World(seed).query(centerBox([7372, -4104], 2050), 16, { roadsOnly: true });
  const branch = detail.filter(
    f => f.id.includes('/connector/') && ['secondary', 'tertiary'].includes(f.tags.highway)
  );
  assert.ok(branch.length);
  assert.ok(branch.every(f => !f.tags.ref && f.tags.name));
});

test('Hindi village routes keep their names and district numbers through limits, crops and exports', () => {
  const seed = 'Survey-d0b1ae84', w = new World(seed);
  const b = centerBox([-2264753, -18080719], 2307, 1478);
  const roads = w.query(b, 14).filter(f => f.tags.highway && f.tags.ref);
  assert.ok(roads.some(f => f.tags.ref === 'NH 2' && f.tags.highway === 'secondary'));
  const villages = roads.filter(f => f.tags.highway === 'tertiary');
  assert.deepEqual([...new Set(villages.map(f => f.tags.ref))].sort(), ['MDR 317', 'MDR 741', 'MDR 749']);
  const names = { 'MDR 317': 'माधवपथ मार्ग', 'MDR 741': 'सागरखेड़ा मार्ग', 'MDR 749': 'चंद्रबस्ती रोड' };
  for (const road of villages) assert.equal(road.tags.name, names[road.tags.ref]);
  for (const [ref, name] of Object.entries(names)) {
    const road = villages.find(f => f.tags.ref === ref);
    const crop = centerBox(road.p[Math.floor(road.p.length / 2)], 35);
    const local = new World(seed).query(crop, 17, { roadsOnly: true });
    assert.ok(local.some(f => f.tags.ref === ref && f.tags.name === name));
    const xml = toOSM(extract(w, crop));
    assert.ok(xml.split('\n').some(s => s.includes('k="ref" v="' + ref + '"') && s.includes(name)));
  }
  const district = new World('Survey-00af9e7b').query(centerBox([7372, -4104], 30000), 12, { roadsOnly: true });
  assert.ok(district.some(f => f.tags.highway === 'tertiary' && f.tags.ref?.startsWith('MDR ')));
  assert.ok(district.some(f => f.tags.highway === 'primary' && f.tags.ref?.startsWith('NH ')));
  assert.ok(district.some(f => f.tags.highway === 'unclassified' && !f.tags.ref));
});
