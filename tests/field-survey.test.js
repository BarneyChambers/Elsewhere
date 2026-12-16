import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { World } from '../src/world.js';
import { fieldRows, fieldSurvey } from '../app/field-survey.js';

test('neighbouring surveys agree up to the 3D sector edge on both axes', () => {
  const w = new World('Halcyon');
  const centre = fieldSurvey(w, [0, 0]);
  assert.deepEqual(fieldSurvey(w, [-64, 63.999]), centre);
  assert.deepEqual(fieldSurvey(w, [-64.001, 64]).centre, [-128, 128]);
  assert.deepEqual(fieldSurvey(w, [-3720890, 8773177]), {
    centre: [-3720832, 8773120], greens: 3, growHours: 16, regrowHours: 32, stock: 3, fishHours: 4,
    materials: { clay: 3, gravel: 2, sand: 2, rush: 2 }
  });
});

test('poor ground slows gardens and regrowth, the sea supports more fish', () => {
  const desert = fieldSurvey(new World('Survey-5be1e0a0'), [-261269, 684849]);
  const w = new World('Halcyon');
  const plain = fieldSurvey(w, [-3720890, 8773177]);
  const sea = fieldSurvey(w, w.earth.ocean.p);
  assert.ok(desert.greens < plain.greens && desert.growHours > plain.growHours);
  assert.ok(desert.regrowHours > plain.regrowHours);
  assert.ok(sea.stock > desert.stock && sea.fishHours < desert.fishHours);
  assert.throws(() => fieldSurvey(w, [NaN, 42]), RangeError);
});

test('ground survey presents the shared estimates alongside point measurements', () => {
  const source = readFileSync(new URL('../app/survey.js', import.meta.url), 'utf8');
  const lookupWorld = new World('Halcyon');
  const site = lookupWorld.contextAt(-3720890, 8773177);
  const el = (tag, name, value) => ({
    tag, value, style: {}, children: [],
    replaceChildren(...children) { this.children = children; },
    append(...children) { this.children.push(...children); }
  });
  const data = el('div');
  runInNewContext(source + '\nsiteFacts(site);', {
    site, lookupWorld, fieldSurvey, fieldRows, el, $: () => data, word: String, measure: String
  });
  assert.deepEqual(data.children.at(-1).children.map(node => node.value), fieldRows(fieldSurvey(lookupWorld, site.p)).flat());
  assert.ok(data.children[1].children.some(node => node.value === site.soil));
});
