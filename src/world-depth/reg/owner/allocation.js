import { limitsCompileRegions } from './limits.js';

// Count the UTF-8 bytes of each retained JSON payload once. JavaScript string
// length counts code units, so non-ASCII settlement names need a separate count.
function byteLength(text) {
  let bytes = 0;
  for (const character of text) {
    const code = character.codePointAt(0);
    bytes += code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
  }
  return bytes;
}

function immutable(value) {
  if (value === null || typeof value !== 'object') return value;
  if (Array.isArray(value)) return Object.freeze(value.map(immutable));
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([key, child]) => [key, immutable(child)])));
}

// Every read goes through the current world and the existing limit checks.
// Only successful data can be shared. Keep the caller's live state opaque.
export function allocationCompileRegions(state, input, context) {
  const result = limitsCompileRegions(state, input, context);
  if (!result.ok) return result;
  return Object.freeze({ ...result, events: Object.freeze([]), receipt: immutable(result.receipt),
    input: immutable(result.input), limits: immutable(result.limits) });
}

// JSON serialises -0 as 0. Keep these distinct when reusing a live record so
// a second caller sees exactly the numbers returned by its own survey.
function identical(a, b) {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== 'object' || typeof b !== 'object') return false;
  const keys = Object.keys(a);
  return Array.isArray(a) === Array.isArray(b) && keys.length === Object.keys(b).length &&
    keys.every(k => Object.hasOwn(b, k) && identical(a[k], b[k]));
}

// One owner per open view. Handles and cleanup functions stay outside the
// durable result. No World, permission row, scratch survey or save is retained.
allocationCompileRegions.scope = function scope() {
  const rows = [];
  let handles = 0, bytes = 0;

  function retain(name, value) {
    let row = rows.find(entry => entry.name === name && identical(entry.data, value));
    if (!row) {
      row = { name, data: value, refs: 0, bytes: byteLength(JSON.stringify(value)) };
      rows.push(row);
      bytes += row.bytes;
    }
    row.refs++;
    return row;
  }

  function releaseOnce(held) {
    return function release() {
      if (!held) return false;
      for (const row of held) {
        row.refs--;
        if (row.refs) continue;
        rows.splice(rows.indexOf(row), 1);
        bytes -= row.bytes;
      }
      handles--;
      held = null;
      return true;
    };
  }

  function acquire(state, input, context) {
    const result = allocationCompileRegions(state, input, context);
    if (!result.ok) return { result, release: null };
    const held = ['input', 'limits', 'receipt'].map(k => retain(k, result[k]));
    handles++;
    const shared = Object.fromEntries(held.map(row => [row.name, row.data]));
    return Object.freeze({ result: Object.freeze({ ...result, ...shared }), release: releaseOnce(held) });
  }

  function stats() {
    return Object.freeze({ handles, records: rows.length, bytes });
  }
  return Object.freeze({ acquire, stats });
};
