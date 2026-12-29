import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { shareViewLink, viewNumber, viewParams, viewSeed, readViewSeed } from '../app/view-link.js';
import { GENERATOR_ID } from '../src/revision.js';
import { seedToken } from '../src/world-depth/seed.js';

test('share links rebuild an explicit view without local paths, prior markers, query strings or progress', () => {
  const state = { seed: 'River 和 & Delta', x: -287.118, y: 32.123, z: 15.125, progress: 'private' };
  const tour = { tour: 'district', feature: 'a/1', gate: 'west', notes: 'private' };
  const link = shareViewLink('file:///C:/Users/private/game.html?run=private#old', state, true, tour);
  assert.ok(link.startsWith('#seed='));
  assert.doesNotMatch(link, /private|old|file:|Users/);
  assert.deepEqual(Object.fromEntries(new URLSearchParams(link.slice(1))), {
    seed: state.seed, ew1: seedToken(state.seed), ewWorld: JSON.stringify([GENERATOR_ID,state.seed,'world',1]), x: '-287.118', y: '32.123', z: '15.125', traffic: '1',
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
    assert.equal(readViewSeed(fields), seed);
    for (const k of ['x', 'y', 'z']) assert.equal(Number(fields.get(k)), view[k]);
    assert.equal(viewParams(view).toString(), link.slice(1));
    assert.equal(Number(viewNumber(x)), x);
  }
});

test('the seed limit keeps supplementary characters whole without altering authored identifiers', () => {
  for (const seed of ['00123', 'Санкт-Петербург', 'नई दिल्ली', 'CAFÉ', 'CAFE\u0301', '香港', 'وادي 005 + Αθήνα']) {
    assert.equal(viewSeed(seed), seed);
    assert.equal(viewSeed('  ' + seed + '  '), '');
    assert.equal(viewSeed(new URLSearchParams(viewParams({ seed, x: 0, y: 0, z: 17 })).get('seed')), seed);
  }
  assert.notEqual(viewSeed('CAFÉ'), viewSeed('CAFE\u0301'));
  const full = '𠮷'.repeat(40);
  assert.equal(viewSeed(full), full);
  assert.equal(viewSeed(full + '港'), '');
  assert.equal(viewSeed('河'.repeat(79) + '𠮷'), '');
  assert.equal(viewSeed('河'.repeat(79) + ' A'), '');
  assert.equal(viewSeed('A\r\nB'), '');
  assert.equal(viewSeed(null), '');
  assert.equal(viewSeed('a\udc00b'), 'a\udc00b');
});

test('the viewer marks seeds, coordinates and shared text as identifiers and applies the same input boundary', () => {
  const read = name => readFileSync(new URL('../app/' + name, import.meta.url), 'utf8');
  const shell = read('shell.html'), viewer = read('viewer.js');
  for (const id of ['east', 'south', 'share-url'])
    assert.match(shell, new RegExp('id="' + id + '"[^>]*dir="ltr"[^>]*translate="no"'));
  assert.match(shell, /id="seed"[^>]*dir="auto"[^>]*translate="no"/);
  assert.ok(viewer.includes("selected = readViewSeed(query)"));
  assert.ok(viewer.includes("const seed = viewSeed($('seed').value)"));
  assert.ok(read('geomorphology.js').includes('compare: viewSeed(geoComparison)'));
  for (const axis of ['x', 'y']) assert.ok(viewer.includes('value = viewNumber(state.' + axis + ')'));
});

async function checkFormationLinks() {
  const { runInNewContext } = await import('node:vm');
  const { World } = await import('../src/world.js');
  const { formationModels } = await import('../src/landforms.js');
  const { landformShape } = await import('../src/landform-math.js');
  const code = readFileSync(new URL('../app/geomorphology.js', import.meta.url), 'utf8');
  const seed = 'pair-' + String.fromCharCode(0xd800) + '-A';
  const world = new World(seed, { cacheScale: 0.06 });
  const [site] = world.formationExamples('cave-chamber');
  const elements = [], commands = [], messages = [];
  const el = (tag, cls, textContent) => {
    const item = {
      tag, cls, textContent, dataset: {}, style: {}, add() {}, append() {}, replaceChildren() {},
      setAttribute() {}, get valueAsNumber() { return Number(this.value); },
      setCustomValidity(text) { this.problem = text; }, reportValidity() { messages.push(this.problem); },
      click() { this.onclick(); }
    };
    elements.push(item);
    return item;
  };
  const window = {};
  window.parent = window;
  const ui = {
    el, window, $: () => el('div'), Option: class {}, iconSVG: () => '', word: String,
    viewParams, viewNumber, viewSeed, lookupWorld: world, landformShape, formationModels,
    state: { seed, x: 0, y: 0, z: 16.75 }, worker: { postMessage: packet => commands.push(packet) },
    requestPaint() {}, refreshPlaces() {}
  };
  runInNewContext(code, ui);
  ui.chartProfile = () => {};
  ui.inspectFormation({ formation: { id: site.id, part: 'surface' } });
  const link = elements.find(node => node.cls === 'geo-open');
  const fields = () => new URL(link.href, 'https://example.invalid/atlas/').hash.slice(1);
  const check = point => {
    assert.match(link.href, /Elsewhere%203D\.html\?capture=off#seed=/);
    assert.equal(readViewSeed(fields(), JSON.stringify([GENERATOR_ID,seed,'world',1])), seed);
    const p = new URLSearchParams(fields());
    assert.equal(p.get('formation'), site.id);
    assert.deepEqual(['x','y','z'].map(k => Number(p.get(k))), [...point, ui.state.z]);
    return p;
  };
  const surface = world.formationSection(site.id, { samples: 161, across: !!site.structure });
  assert.equal(check(surface[80].p).has('alt'), false);
  elements.find(node => node.textContent === 'Follow the passage floor').click();
  const route = world.formationRoute(site.id);
  const passage = check(route[0].p);
  assert.equal(Number(passage.get('alt')), route[0].floor + 1.86);
  assert.equal(Number(passage.get('yaw')),
    (Math.atan2(route[3].p[0] - route[0].p[0], route[0].p[1] - route[3].p[1]) * 180) / Math.PI);
  assert.equal(passage.get('level'), '1');
  assert.equal(passage.get('pitch'), '3');

  ui.formationSearch(site.model);
  ui.browseGeomorphology(el('div'), '');
  const field = elements.find(node => node.placeholder === 'Second seed');
  const compare = elements.find(node => node.textContent === 'Compare');
  assert.ok(!(field.maxLength >= 0));
  for (const text of ['A'.repeat(81), ' bad', 'bad ', 'line\nbreak']) {
    field.value = text;
    field.oninput();
    compare.click();
    assert.equal(commands.length, 1);
  }
  let prevented = false;
  field.onpaste({ clipboardData: { getData: () => 'A\r\nB' }, preventDefault() { prevented = true; } });
  assert.ok(prevented);
  assert.equal(messages.length, 5);
  for (const text of ['0', '00', seed, 'pair-\\ud800-A', 'a\0b', '🌊'.repeat(40), '']) {
    field.value = text;
    field.oninput();
    compare.click();
    assert.equal(commands.at(-1).compare, text);
    assert.equal(commands.at(-1).seed, seed);
  }
}

test('formation sections and passages preserve exact world links and comparison seeds', checkFormationLinks);

test('worker validates both world identities before replacing any cached atlas', async () => {
  const { runInNewContext } = await import('node:vm');
  const constructed = [], sent = [];
  class ProbeWorld {
    constructor(seed) {
      this.seed = seed;
      this.lakeStage = 'current';
      constructed.push(seed);
    }
    formationExamples() { return []; }
  }
  const self = { postMessage: message => sent.push(message) };
  const script = readFileSync(new URL('../app/worker.js', import.meta.url), 'utf8');
  runInNewContext(script, { self, seedToken, GENERATOR_ID, World: ProbeWorld, displayTransfer: () => [] });
  const seed = 'map-\ud800-\u0000';
  const planKey = JSON.stringify([GENERATOR_ID, seed, 'world', 1]);
  const request = { cmd: 'formationSearch', id: 51, seed, planKey, generator: GENERATOR_ID };
  await self.onmessage({ data: request, ports: [] });
  assert.equal(sent.at(-1).error, undefined);
  assert.deepEqual(constructed, [seed]);
  for (const change of [{ seed: 'new' }, { seed: 'A'.repeat(81), planKey: undefined },
    { seed: ' bad', planKey: undefined }, { generator: 'older' }, { planKey: null },
    { seed: 'map-\ufffd-\u0000' }, { compare: 'too\nmany' }, { compare: 0 }, { compare: 'a'.repeat(81) }]) {
    const n = sent.length;
    await self.onmessage({ data: { ...request, ...change }, ports: [] });
    assert.equal(sent.length, n + 1);
    assert.match(sent.at(-1).error, /world|seed/i);
    assert.deepEqual(constructed, [seed]);
  }
  let closed = 0;
  const port = { postMessage: message => sent.push(message), close: () => closed++ };
  await self.onmessage({ data: { ...request, cmd: 'terrain', planKey: 'elsewhere' }, ports: [port] });
  assert.match(sent.at(-1).error, /world/i);
  assert.equal(closed, 1);
  await self.onmessage({ data: { ...request, compare: '00' }, ports: [] });
  assert.equal(sent.at(-1).error, undefined);
  assert.deepEqual(constructed, [seed, '00']);
  await self.onmessage({ data: { cmd: 'cancelTerrain', id: 52 }, ports: [] });
  await self.onmessage({ data: { cmd: 'formationSearch', seed: '0', compare: '' }, ports: [] });
  assert.equal(sent.at(-1).error, undefined);
  assert.deepEqual(constructed, [seed, '00', '0']);
});

test('correcting a rejected portable link restores only its saved world and never shares a fallback', async () => {
  const { runInNewContext } = await import('node:vm');
  const { World, saveWorld, readWorldSave } = await import('../src/index.js');
  const app = name => readFileSync(new URL('../app/' + name, import.meta.url), 'utf8');
  const viewer = app('viewer.js'), shell = app('shell.html');
  function part(start, end, code = viewer) {
    const a = code.indexOf(start), b = code.indexOf(end, a);
    assert.ok(a >= 0 && b > a, start);
    return code.slice(a, b);
  }
  const portable = runInNewContext(part('function portableCopy(', "$('save-html').onclick") + '\nportableCopy',
    { viewerTemplate: shell, viewerScript: '', viewerStyle: '', Blob });
  // Keep the actual startup, camera, restore and publication code. The only
  // substitutes here are the controls and the paint and worker schedulers.
  const script = [
    part('const state = { seed:', 'const recentMaps'),
    part('let worldProgress', 'const reduced ='),
    part('let cameraHash,', 'let lookupWorld'),
    part('function restoreView', 'function fileError(', app('world-files.js')),
    part('function loadSeed(', 'function randomize()'),
    part('function measure(m)', 'function resize()'),
    part("$('link').onclick", "$('share-copy').onclick"),
    part("window.addEventListener('hashchange'", 'const streetView='),
    part('async function startViewer()', 'const embedded = hostFrame'),
    'startViewer().then(() => ({ state, updateHUD, loadSeed, progress: () => worldProgress }))'
  ].join('\n');
  async function open(text, hash) {
    let change, shared = false;
    const empty = () => {};
    const initial = /id="seed"[^>]*value="([^"]+)"/.exec(shell)[1];
    const field = { value: initial, defaultValue: initial, focus() {}, setCustomValidity() {}, reportValidity() {} };
    const nodes = { seed: field, 'world-state': { textContent: text }, link: {}, 'share-status': {},
      'share-url': { select() {} }, 'share-view': { showModal() { shared = true; } } };
    const scope = {
      World, readWorldSave, readViewSeed, shareViewLink, viewSeed, URLSearchParams,
      $: id => nodes[id] || {}, all: () => [], hostFrame: null, lookupWorld: undefined,
      location: { hash, href: 'file:///Elsewhere.html' }, window: { addEventListener(name, fn) { change = fn; } },
      clamp: (v, min, max) => Math.max(min, Math.min(max, v)), document: { fonts: { load: empty } },
      embedded: null, pending: null, shot: null, active: '', recentMaps: { clear: empty }, interrupted: { clear: empty },
      map: { setAttribute: empty }, loadSymbols: empty, buildToggles: empty, createWorker: empty, fileError: empty,
      resetCamera: empty, finishExport: empty, stopZoom: empty, closePanel: empty, setRoute: empty,
      resize: empty, schedule: empty, requestPaint: empty
    };
    const api = await runInNewContext(script, scope);
    return {
      ...api, field, world: () => scope.lookupWorld,
      follow(next) { scope.location.hash = next; change(); },
      share() { nodes.link.onclick(); return shared && nodes['share-url'].value; },
      async export() {
        return readWorldSave(await saveWorld(scope.lookupWorld, { camera: { ...api.state }, progress: api.progress() }));
      }
    };
  }

  const empty = await open('null', '#traffic=1&seed=%FF');
  assert.equal(empty.world(), undefined);
  assert.equal(empty.share(), false);
  assert.equal(empty.field.value, '');
  assert.doesNotThrow(empty.updateHUD);
  for (const seed of ['0', 'pair-' + String.fromCharCode(0xd800) + '-A']) {
    const progress = { seed, survivor: 'Rowan', p: [12.125, -165] };
    const camera = { x: -32.25, y: 19, z: 14 };
    const corrected = shareViewLink('', { seed, ...camera });
    for (const lakeStage of ['current', 'low', 'high']) {
      const saved = await saveWorld(new World(seed, { lakeStage }), { progress });
      const html = await portable(saved).text();
      const text = /<script id="world-state"[^>]*>([^<]+)<\/script>/.exec(html)[1];
      const direct = await open(text, corrected);
      const expected = await direct.export();
      assert.deepEqual(expected.progress, progress);
      assert.equal(expected.lakeStage ?? 'current', lakeStage);
      assert.deepEqual(expected.camera, camera);
      const restored = await open(text, '#seed=%FF');
      restored.follow('#seed=bad%20');
      assert.equal(restored.world(), undefined);
      assert.equal(restored.share(), false);
      restored.follow(corrected);
      assert.deepEqual(await restored.export(), expected);
      assert.equal(readViewSeed(restored.share().slice(1)), seed);
      const manual = await open(text, '#seed=');
      manual.loadSeed(seed);
      assert.deepEqual(manual.progress(), progress);
      assert.equal(manual.world().lakeStage, lakeStage);
      const foreign = await open(text, '#seed=%FF');
      foreign.follow(shareViewLink('', { seed: '00', ...camera }));
      const other = await foreign.export();
      assert.equal(other.seed, '00');
      assert.equal(other.progress, null);
      assert.equal(other.lakeStage, undefined);
      const imported = await open(text, '#seed=%FF');
      imported.loadSeed(seed, false, { seed, survivor: 'New file' }, 'current');
      assert.equal(imported.progress().survivor, 'New file');
      assert.equal(imported.world().lakeStage, 'current');
    }
  }
});
