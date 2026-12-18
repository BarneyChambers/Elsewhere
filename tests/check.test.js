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
