import { resolveRole } from '../contract.js';

// Decode own, enumerable JSON data fields only. Never invoke a caller's getters,
// trim an opaque ID, convert a numeric string or default a missing integer to 0.
// World consistency, index construction and physical identity belong to the
// accepted ID contract, which requires the pure atlas lookup in context.
const id = value => typeof value === 'string' && value.length > 0;
const u16 = n => Number.isInteger(n) && n >= 0 && n <= 65535;
const i16 = n => Number.isInteger(n) && n >= -32768 && n <= 32767;
const fields = [
  ['planKey', id, 'invalid_id'],       // exact JSON [generator, seed, "world", 1]
  ['schema', u16, 'invalid_schema'],   // version 1, checked before use
  ['role', id, 'invalid_id'],          // logical role, including aliases
  ['entity', id, 'invalid_id'],        // required physical object ID
  ['level', i16, 'invalid_level'],     // signed floor index, not elevation
  ['source', id, 'invalid_id'],        // optional, never null
  ['slot', u16, 'invalid_slot']        // logical interaction slot
];

export function schemaResolveRole(state, input, context) {
  const fail = (reason, field) => ({
    ok: false, next: state, events: [], reason, receipt: Object.freeze({ field })
  });
  if (!input || typeof input !== 'object' || ![null, Object.prototype].includes(Object.getPrototypeOf(input)))
    return fail('invalid_input', 'input');
  const descriptors = Object.getOwnPropertyDescriptors(input);
  for (const key of Reflect.ownKeys(descriptors)) {
    if (!fields.some(([name]) => name === key))
      return fail('unknown_field', typeof key === 'string' ? 'input.' + key : 'input');
  }
  for (const [name] of fields) {
    if (name !== 'source' && !Object.hasOwn(descriptors, name))
      return fail('missing_field', 'input.' + name);
  }
  const decoded = Object.create(null);
  for (const [name, valid, reason] of fields) {
    if (!Object.hasOwn(descriptors, name)) continue;
    const entry = descriptors[name];
    if (!entry.enumerable || !Object.hasOwn(entry, 'value') || !valid(entry.value))
      return fail(reason, 'input.' + name);
    decoded[name] = entry.value;
  }
  return resolveRole(state, decoded, context);
}
