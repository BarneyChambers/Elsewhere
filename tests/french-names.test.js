import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, toGeoJSON, toOSM } from '../src/index.js';
import { labelled, placePhrase } from '../src/languages.js';
import { facilityName, streetName } from '../src/names.js';
import { searchText } from '../src/search.js';
import { centerBox } from '../src/math.js';

test('French names elide de before vowels only in the joining phrase', () => {
  assert.equal(labelled(0, 'airport', 'Écourt'), 'Aéroport d’Écourt');
  assert.equal(labelled(0, 'marina', 'Aumont'), 'Port de plaisance d’Aumont');
  assert.equal(labelled(0, 'harbour', 'Hautval'), 'Port de Hautval');
  assert.equal(labelled(0, 'pier', 'Montfort'), 'Jetée de Montfort');
  assert.equal(placePhrase(0, 'Rue de la @', 'Gare'), 'Rue de la Gare');
  assert.equal(facilityName(0, 51, 'station', 'Ardebois'), 'Gare d’Ardebois');
  assert.equal(labelled(3, 'airport', 'Alicante'), 'Aeropuerto de Alicante');
  assert.equal(labelled(11, 'airport', 'Aveiro'), 'Aeroporto de Aveiro');
  const roads = Array.from({ length: 200 }, (_, n) => streetName(0, n, true, 'Ardebois'));
  assert.ok(roads.includes('Route d’Ardebois'));
  assert.ok(!roads.some(n => /\bde [AEIOU]/.test(n)));
  assert.equal(searchText("Palais d'Aumy"), searchText('Palais d’Aumy'));
});

test('the palace name agrees in the tour, Nearby and both exports', () => {
  const w = new World('Survey-85ebdbf6'),
    p = [-1689, 1684];
  const site = w.landmarks().find(t => t.id === 'p0/0/0/landmark/palace');
  assert.equal(site.name, 'Palais d’Aumy');
  assert.equal(site.feature.tags['name:fr'], site.name);
  assert.equal(w.nearby(p, "Palais d'Aumy", { radius: 500 })[0].name, site.name);
  const extract1 = extract(w, centerBox(p, 460, 310));
  const places = toGeoJSON(extract1).features.map(f => f.properties.name);
  assert.ok(places.includes(site.name));
  assert.ok(places.includes('Parc d’Avonteuil'));
  assert.ok(toOSM(extract1).includes('k="name:fr" v="Palais d’Aumy"'));
});
