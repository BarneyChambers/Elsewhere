import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shareViewLink, viewNumber, viewParams, viewSeed } from '../app/view-link.js';

test('share links rebuild an explicit view without local paths, prior markers, query strings or progress', () => {
  const state = { seed: 'River 和 & Delta', x: -287.118, y: 32.123, z: 15.125, progress: 'private' };
  const tour = { tour: 'district', feature: 'a/1', gate: 'west', notes: 'private' };
  const link = shareViewLink('file:///C:/Users/private/game.html?run=private#old', state, true, tour);
  assert.ok(link.startsWith('#seed='));
  assert.doesNotMatch(link, /private|old|file:|Users/);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(link.slice(1))), {
    seed: state.seed, x: '-287.118', y: '32.123', z: '15.125', traffic: '1',
    tour: 'district', feature: 'a/1', gate: 'west'
  });
  const hosted = shareViewLink('https://example.org/world/?name=private#slot=private', state);
  assert.ok(hosted.startsWith('https://example.org/world/#seed='));
  assert.doesNotMatch(hosted, /private|tour|gate|traffic/);
  for (const source of ['', 'about:srcdoc', 'blob:local', 'untitled'])
    assert.ok(shareViewLink(source, state).startsWith('#seed='));
});

test('share links preserve signed metre coordinates, tiny offsets and fractional zoom exactly', () => {
  const seed = '000001 + 旅 & السَّاحِل / Île';
  for (const x of [-0, -0.0000017, 3e-12, -42.400000000000006, 2 ** 39 - 0.0003, -(2 ** 39)]) {
    const view = { seed, x, y: -x, z: 18.9300247823 };
    const link = shareViewLink('', view);
    const fields = new URLSearchParams(link.slice(1));
    assert.equal(fields.get('seed'), seed);
    for (const k of ['x', 'y', 'z']) assert.equal(Number(fields.get(k)), view[k]);
    assert.equal(viewParams(view).toString(), link.slice(1));
    assert.equal(Number(viewNumber(x)), x);
  }
});

test('the seed limit keeps supplementary characters whole without altering authored identifiers', () => {
  for (const seed of ['00123', 'Санкт-Петербург', 'नई दिल्ली', 'CAFÉ', 'CAFE\u0301', '香港', 'وادي 005 + Αθήνα']) {
    assert.equal(viewSeed('  ' + seed + '  '), seed);
    assert.equal(viewSeed(new URLSearchParams(viewParams({ seed, x: 0, y: 0, z: 17 })).get('seed')), seed);
  }
  assert.notEqual(viewSeed('CAFÉ'), viewSeed('CAFE\u0301'));
  const full = '𠮷'.repeat(40);
  assert.equal(viewSeed(full + '港'), full);
  assert.equal(viewSeed('河'.repeat(79) + '𠮷'), '河'.repeat(79));
  assert.equal(viewSeed('河'.repeat(79) + ' A'), '河'.repeat(79));
  assert.equal(viewSeed('A\r\nB'), 'AB');
  assert.equal(viewSeed(null), '');
  assert.equal(viewSeed('a\udc00b'), 'a\ufffdb');
});

test('the viewer marks seeds, coordinates and shared text as identifiers and applies the same input boundary', () => {
  const read = name => readFileSync(new URL('../app/' + name, import.meta.url), 'utf8');
  const shell = read('shell.html'), viewer = read('viewer.js');
  for (const id of ['east', 'south', 'share-url'])
    assert.match(shell, new RegExp('id="' + id + '"[^>]*dir="ltr"[^>]*translate="no"'));
  assert.match(shell, /id="seed"[^>]*dir="auto"[^>]*translate="no"/);
  assert.ok(viewer.includes("state.seed = viewSeed(params.get('seed'))"));
  assert.ok(viewer.includes("loadSeed(viewSeed($('seed').value))"));
  assert.ok(read('geomorphology.js').includes('compare: viewSeed(geoComparison)'));
  for (const axis of ['x', 'y']) assert.ok(viewer.includes('value = viewNumber(state.' + axis + ')'));
});
