import test from 'node:test';
import assert from 'node:assert/strict';
import { artifact, verifyArtifact, inventory } from '../tools/artifact.mjs';

const files = [['app/b.txt', Buffer.from('second')], ['app/a.txt', Buffer.from('first')]];
const details = {
  name: 'elsewhere-atlas',
  version: '1.4.0',
  channel: 'offline',
  source: '1'.repeat(40),
  generator: '2'.repeat(64),
  format: 'elsewhere.world/1',
  inventory: inventory(files)
};

test('asset fingerprints are independent of enumeration order and sensitive to paths and bytes', () => {
  assert.equal(inventory(files.toReversed()), details.inventory);
  assert.notEqual(inventory([['app/c.txt', files[0][1]], files[1]]), details.inventory);
  assert.notEqual(inventory([files[0], ['app/a.txt', Buffer.from('First')]]), details.inventory);
  assert.throws(() => inventory([files[0], files[0]]), /duplicate/i);
});

test('the recorded artifact must match the exact distribution and the intended compatibility contract', () => {
  const data = Buffer.from('abc');
  const record = artifact(details, data);
  assert.equal(record.bytes, 3);
  assert.equal(record.sha256, 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  verifyArtifact(record, details, data);
  assert.throws(() => verifyArtifact(record, details, Buffer.from('abd')), /sha256/);
  assert.throws(() => verifyArtifact(record, { ...details, generator: '0'.repeat(64) }, data), /generator/);
  assert.throws(() => verifyArtifact(record, { ...details, format: 'elsewhere.world/2' }, data), /format/);
  assert.throws(() => verifyArtifact({ ...record, bytes: 0 }, details, data), /bytes/);
});
