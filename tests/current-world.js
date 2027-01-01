import assert from 'node:assert/strict';
import { GENERATOR_ID } from '../src/revision.js';

// Keep the recorded contracts byte-for-byte. Replay their typed world keys
// against the active atlas, without translating any live saves or requests.
const archived = '9164733cd28edb52b03b2e26ed130588cee39e4bc569d763626d146230ade7da';
export function currentWorld(example) {
  assert.equal(example.pair.generator, archived);
  function plan(text) {
    const key = JSON.parse(text);
    assert.deepEqual(key, [archived, key[1], 'world', 1]);
    assert.equal(typeof key[1], 'string');
    return JSON.stringify([GENERATOR_ID, key[1], 'world', 1]);
  }
  return JSON.parse(JSON.stringify(example, (field, value) => {
    if (typeof value !== 'string' || !value.includes(archived)) return value;
    if (field === 'generator' && value === archived) return GENERATOR_ID;
    if (field === 'planKey') return plan(value);
    const [key, kind, ...rest] = JSON.parse(value);
    assert.ok((field === 'entity' && kind === 'entity') || (field === 'progressKey' && kind === 'progress'));
    return JSON.stringify([plan(key), kind, ...rest]);
  }));
}
