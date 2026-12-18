import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { launchReview, testArgs, reserve } from '../tools/check.cjs';

test('focused runs cannot silently expand into the full suite or override the cap', () => {
  assert.deepEqual(testArgs(['tests/pair.test.js'], false), ['--test', '--test-concurrency=2', 'tests/pair.test.js']);
  assert.deepEqual(testArgs([], true), ['--test', '--test-concurrency=2', 'tests/*.test.mjs']);
  assert.deepEqual(testArgs([], false), ['--test', '--test-concurrency=2']);
  for (const arg of ['--test-concurrency=30', 'tests/*.test.js', 'tests/no-such.test.js'])
    assert.throws(() => testArgs([arg], false));
});

test('one browser at a time even on launch failure or disconnect', async () => {
  const browser = new EventEmitter();
  const chromium = { launch: async () => browser };
  const probe = await reserve(0, 'test');
  const port = probe.address().port;
  probe.close();
  await launchReview(chromium, {}, port);
  try {
    await assert.rejects(launchReview(chromium, {}, port), /busy/);
  } finally {
    browser.emit('disconnected');
  }
  await assert.rejects(launchReview({ launch: async () => { throw Error('failed'); } }, {}, port), /failed/);
  await launchReview(chromium, {}, port);
  browser.emit('disconnected');
});

test('focused selection covers explicit tests, direct references and mapped routes without broadening a typo', async () => {
  const { focusedFiles } = await import('../tools/check.cjs');
  const map = {
    repo: 'game',
    files: [{ path: 'tests/a.test.mjs' }, { path: 'tests/b.test.mjs' }],
    trails: [{ steps: ['atlas/src/base.js', 'game/src/road.js', 'game/tests/b.test.mjs', 'atlas/tests/base.test.js'] }]
  };
  const choose = paths => focusedFiles(map, paths, file => file.endsWith('a.test.mjs') ? "import '../src/road.js'" : '');
  assert.deepEqual(choose(['.\\src\\road.js', 'tests/a.test.mjs']), ['tests/a.test.mjs', 'tests/b.test.mjs']);
  assert.deepEqual(choose(['Elsewhere/src/base.js']), ['tests/b.test.mjs']);
  assert.throws(() => choose(['src/road.js', 'src/missing.js']), /No focused tests/);
  assert.throws(() => choose([]), /No changed paths/);
});
