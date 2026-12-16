import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { GENERATOR_ID } from '../src/revision.js';
import { readTrail, checkTrail, trailFormat, trailLimit } from '../app/trail-pack.js';

const pack = { format: trailFormat, generator: GENERATOR_ID, seed: 'Halcyon', title: 'Rush beds',
  stops: [{ title: 'Bridge', p: [-410, 90] }],
  recipes: [{ title: 'Cord', product: 'thread', cost: { rush: 2 }, count: 1, station: 'hand' }] };
const parse = raw => readTrail(JSON.stringify(raw), 'Halcyon', GENERATOR_ID);
test('trail packs keep route order and custom recipes, with no code, foreign world or invalid goods', () => {
  assert.deepEqual(parse(pack), pack);
  for (const changes of [{ seed: 'Elsewhere' }, { generator: 'old' }, { script: 'doSomething' }, { title: ' ' },
    { stops: Array(17).fill(pack.stops[0]) }, { stops: [{ title: 'outside', p: [2 ** 40, 0] }] },
    { stops: [], recipes: [] }, { recipes: Array(13).fill(pack.recipes[0]) }])
    assert.throws(() => parse({ ...pack, ...changes }));
  for (const change of [{ product: '__proto__' }, { cost: {} }, { cost: { rush: 0 } }, { count: 0.5 },
    { cost: { thread: 1 } }, { cost: { constructor: 1 } }, { station: 'unknown' }, { code: 'x' }])
    assert.throws(() => parse({ ...pack, recipes: [{ ...pack.recipes[0], ...change }] }));
  assert.throws(() => readTrail(' '.repeat(trailLimit + 1)));
  assert.throws(() => readTrail('{'));
});

test('viewer can load a workshop, append a stop at the map centre, revisit and remove it, then save', async () => {
  const viewer = readFileSync(new URL('../app/viewer.js', import.meta.url), 'utf8');
  const fragment = viewer.slice(viewer.indexOf('let trailStops'), viewer.indexOf('\nshowTrailStops();') + 18);
  const nodes = {}, el = (tag, cls, label) => ({ tag, label, value: '', children: [],
    append(...children) { this.children.push(...children); }, replaceChildren() { this.children = []; } });
  const $ = id => nodes[id] ??= el('div');
  let blob, point;
  runInNewContext(fragment, { $, el, Blob, trailLimit, GENERATOR_ID, trailFormat, readTrail, checkTrail,
    state: { seed: 'Halcyon', x: -130.5, y: 98.9 }, download: file => { blob = file; }, jumpTo: (...p) => { point = p; } });
  const open = obj => $('trail-file').onchange({ target: { files: [new Blob([JSON.stringify(obj)])] } });
  await open(pack);
  await open({ ...pack, seed: 'other' });
  assert.match($('trail-info').textContent, /matching world/);
  $('trail-stop').value = 'Cove';
  $('trail-add').onclick();
  const [go, remove] = $('trail-stops').children[1].children[0].children;
  go.onclick();
  assert.deepEqual(point, [-130, 99, 17]);
  $('trail-save').onclick();
  assert.deepEqual(JSON.parse(await blob.text()).stops[1], { title: 'Cove', p: [-130, 99] });
  remove.onclick();
  $('trail-save').onclick();
  assert.deepEqual(JSON.parse(await blob.text()), pack);
});

test('restoring a world clears the trail of the previous seed even after the camera has changed', () => {
  const viewer = readFileSync(new URL('../app/viewer.js', import.meta.url), 'utf8');
  const load = viewer.slice(viewer.indexOf('function loadSeed('), viewer.indexOf('  state.seed = next;')) + '}';
  for (const previous of ['Coast', 'Halcyon']) {
    let resets = 0;
    runInNewContext(load + '\nloadSeed("Halcyon")', {
      state: { seed: 'Halcyon' }, lookupWorld: { seed: previous }, fileError() {},
      resetTrailEditor() { resets++; }
    });
    assert.equal(resets, Number(previous !== 'Halcyon'));
  }
});
