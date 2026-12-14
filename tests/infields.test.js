import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toGeoJSON, toOSM } from '../src/index.js';
import { facilitiesIn } from '../src/facilities.js';
import { contains, overlaps, pad, rectangle, dist, sub, unit, lerp, area } from '../src/math.js';

function assertClear(site, runwayCount) {
  const fields = site.features.filter(f => f.surface === 'infield');
  const paved = site.features.filter(f => f.tags.building || f.tags.aeroway === 'apron').map(f => f.p);
  assert.equal(site.features.filter(f => f.tags.aeroway === 'runway').length, runwayCount);
  for (const { p, tags } of site.features.filter(f => ['runway', 'taxiway'].includes(f.tags.aeroway))) {
    for (let i = 1; i < p.length; i++) {
      const a = p[i - 1],
        b = p[i];
      paved.push(rectangle(lerp(a, b, 0.5), unit(sub(b, a)), dist(a, b), Number(tags.width)));
    }
  }
  assert.ok(fields.length >= 5);
  for (const field of fields) {
    assert.ok(field.p.every(p => contains(p, site.zone.p)));
    assert.ok(!paved.some(r => overlaps(r, field.p)), field.id);
    paved.push(field.p);
  }
  assert.ok(fields.reduce((a, f) => a + Math.abs(area(f.p)), 0) > 0.25 * Math.abs(area(site.zone.p)));
  return fields;
}

test('single and dual airport infields fit the apron, terminal and paved corridors', () => {
  const w = new World('Survey-fc3c2768');
  const sites = [facilitiesIn(w, [246000, -5500, 264000, 6000]), w.startingFacilities()];
  for (const [index, bank] of sites.entries()) {
    const airport = bank.find(a => a.zone.tags.aeroway);
    const fields = assertClear(airport, index + 1);
    const data = extract(w, pad(airport.box, 10), { zoom: 13 });
    const geo = new Map(toGeoJSON(data).features.map(f => [f.id, f.properties]));
    for (const f of fields) assert.equal(geo.get(f.id)?.landuse, 'grass');
    assert.ok(toOSM(data).includes('k="landuse" v="grass"'));
  }
});

test('arid ground uses a sand cover while leaving the runway clear', () => {
  const w = new World('Survey-fc3c2768');
  const terrainAt = w.terrainAt.bind(w);
  w.terrainAt = (x, y) => ({ ...terrainAt(x, y), biome: 'dunes' });
  const airport = w.startingFacilities().find(a => a.zone.tags.aeroway);
  assert.ok(assertClear(airport, 2).every(f => f.tags.natural === 'sand' && !f.tags.landuse));
});
