import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { GENERATOR_ID } from '../src/revision.js';
import { viewSeed } from '../app/view-link.js';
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

function trailEditor() {
  const viewer = readFileSync(new URL('../app/viewer.js', import.meta.url), 'utf8');
  const fragment = viewer.slice(viewer.indexOf('let trailStops'), viewer.indexOf('\nshowTrailStops();') + 18);
  const nodes = {}, el = (tag, cls, label) => ({ tag, label, value: '', children: [],
    append(...children) { this.children.push(...children); }, replaceChildren() { this.children = []; } });
  const $ = id => nodes[id] ??= el('div');
  let blob, point;
  const state = { seed: 'Halcyon', x: -130.5, y: 98.9 };
  const change = runInNewContext(fragment + '\nswitchTrailEditor', {
    $, el, Blob, trailLimit, GENERATOR_ID, trailFormat, readTrail, checkTrail,
    state, download: file => { blob = file; }, jumpTo: (...p) => { point = p; }
  });
  const open = obj => $('trail-file').onchange({ target: { files: [new Blob([JSON.stringify(obj)])] } });
  return {
    $, open, point: () => point,
    switchSeed(seed) { change(state.seed, seed); state.seed = seed; },
    async save() {
      blob = null;
      $('trail-save').onclick();
      return JSON.parse(await blob.text());
    }
  };
}

test('viewer can load a workshop, append a stop at the map centre, revisit and remove it, then save', async () => {
  const { $, open, point, save } = trailEditor();
  await open(pack);
  await open({ ...pack, seed: 'other' });
  assert.match($('trail-info').textContent, /matching world/);
  $('trail-stop').value = 'Cove';
  $('trail-add').onclick();
  const [go, remove] = $('trail-stops').children[1].children[0].children;
  go.onclick();
  assert.deepEqual(point(), [-130, 99, 17]);
  assert.deepEqual((await save()).stops[1], { title: 'Cove', p: [-130, 99] });
  remove.onclick();
  assert.deepEqual(await save(), pack);
});

test('automatic names skip remaining and custom stop names after deleting any row', async () => {
  const { $, save } = trailEditor();
  $('trail-title').value = 'Local shops';
  for (const title of ['', '', 'Stop 4', 'Market']) {
    $('trail-stop').value = title;
    $('trail-add').onclick();
  }
  for (const index of [0, 1]) {
    $('trail-stops').children[index].children[0].children[1].onclick();
    $('trail-add').onclick();
    const names = (await save()).stops.map(s => s.title);
    assert.equal(new Set(names).size, 4);
    assert(names.includes('Market'));
  }
});

test('seed drafts keep their own unfinished stop, imported recipes and deletions', async () => {
  const { $, open, save, switchSeed } = trailEditor();
  await open(pack);
  $('trail-stop').value = 'Still writing';
  switchSeed('Coast');
  assert.equal($('trail-stops').children.length, 0);
  assert.equal($('trail-stop').value, '');
  $('trail-add').onclick();
  const coast = await save();
  assert.deepEqual(coast.recipes, []);
  switchSeed('Halcyon');
  assert.deepEqual(await save(), pack);
  assert.equal($('trail-stop').value, 'Still writing');
  switchSeed('Coast');
  assert.deepEqual(await save(), coast);
  $('trail-stops').children[0].children[0].children[1].onclick();
  switchSeed('Halcyon');
  switchSeed('Coast');
  assert.equal($('trail-stops').children.length, 0);
});

test('restoring a seed uses the previous world even after the camera has changed', () => {
  const viewer = readFileSync(new URL('../app/viewer.js', import.meta.url), 'utf8');
  const load = viewer.slice(viewer.indexOf('function loadSeed('), viewer.indexOf('  state.seed = next;')) + '}';
  for (const previous of ['Coast', 'Halcyon']) {
    let resets = 0;
    runInNewContext(load + '\nloadSeed("Halcyon")', {
      viewSeed, location: { hash: '' }, pendingRestore: null, worldProgress: null,
      state: { seed: 'Halcyon' }, lookupWorld: { seed: previous }, fileError() {},
      switchTrailEditor(from, to) { assert.equal(from, previous); assert.equal(to, 'Halcyon'); resets++; }
    });
    assert.equal(resets, Number(previous !== 'Halcyon'));
  }
});
