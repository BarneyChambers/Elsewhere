import {
  ASSET_VERSION, channels, macroDefaults, packValue, unpackValue
} from './channels.js';
import { generateAppearance, normalizeAppearance, profileNames } from './population.js';

export { modifiers } from './modifiers.js';
export {
  ASSET_VERSION, APPEARANCE_VERSION, macroDefaults, styleOptions, styleDefaults,
  stateDefaults, updateAppearanceState
} from './channels.js';
export {
  generateAppearance, normalizeAppearance, varyAppearance, relatedAppearance, populationAt,
  appearanceProfiles, profileNames
} from './population.js';

// H1 = renderer-independent recipe with sparse overrides. Version one is
// bounded even if every slider, garment, colour and gameplay field changes.
export const MAX_APPEARANCE_LENGTH = 1536;
const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
const prefix = 'H1';
function check(ok) {
  if (!ok) throw Error('Invalid human appearance code');
}

// Two check bytes detect broken copy/paste. Validate every field separately.
function checksum(bytes, end) {
  let a = 0, b = 0;
  for (let i = 0; i < end; i++) {
    a = (a + bytes[i]) % 251;
    b = (b + a) % 251;
  }
  return a + b * 256;
}
function toText(bytes) {
  let value = 0, bits = 0, result = prefix;
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 6) {
      bits -= 6;
      result += alphabet[(value >>> bits) & 63];
    }
  }
  if (bits) result += alphabet[(value << (6 - bits)) & 63];
  check(result.length <= MAX_APPEARANCE_LENGTH);
  return result;
}
function fromText(code) {
  check(typeof code === 'string' && code.length >= 13 && code.length <= MAX_APPEARANCE_LENGTH &&
    code.startsWith(prefix) && (code.length - prefix.length) % 4 !== 1);
  const bytes = new Uint8Array(Math.floor(((code.length - prefix.length) * 6) / 8));
  let value = 0, bits = 0, n = 0;
  for (let i = prefix.length; i < code.length; i++) {
    const digit = alphabet.indexOf(code[i]);
    check(digit >= 0);
    value = (value << 6) | digit;
    bits += 6;
    if (bits >= 8) {
      bits -= 8;
      bytes[n++] = value >>> bits;
    }
  }
  check((value & ((1 << bits) - 1)) === 0);
  const end = n - 2;
  check(checksum(bytes, end) === bytes[end] + bytes[end + 1] * 256);
  return bytes.subarray(0, end);
}

export function encodeAppearance(input) {
  const person = normalizeAppearance(input);
  const { assets, profile, seed } = person;
  const base = generateAppearance(seed, profile);
  const bytes = [assets, profileNames.indexOf(profile), seed & 255, (seed >>> 8) & 255, (seed >>> 16) & 255, seed >>> 24];
  let previous = -1;
  for (const field of channels) {
    const { id, group, index } = field;
    const value = person[group][id] ?? field.default;
    if (value === (base[group][id] ?? field.default)) continue;
    const gap = index - previous;
    if (gap >= 128) bytes.push((gap & 127) | 128, gap >>> 7);
    else bytes.push(gap);
    const n = packValue(field, value);
    for (let i = 0; i < field.bytes; i++) bytes.push((n >>> (8 * i)) & 255);
    previous = index;
  }
  const sum = checksum(bytes, bytes.length);
  bytes.push(sum & 255, sum >>> 8);
  return toText(bytes);
}

export function decodeAppearance(code) {
  const bytes = fromText(code);
  check(bytes[0] === ASSET_VERSION && bytes[1] < profileNames.length);
  const seed = new DataView(bytes.buffer, bytes.byteOffset, bytes.length).getUint32(2, true);
  const person = generateAppearance(seed, profileNames[bytes[1]]);
  let cursor = 6, index = -1;
  while (cursor < bytes.length) {
    let gap = bytes[cursor++];
    if (gap >= 128) {
      check(cursor < bytes.length && bytes[cursor] > 0 && bytes[cursor] < 128);
      gap = (gap & 127) | (bytes[cursor++] << 7);
    }
    index += gap;
    check(gap > 0 && index < channels.length);
    const field = channels[index];
    check(cursor + field.bytes <= bytes.length);
    let n = 0;
    for (let i = 0; i < field.bytes; i++) n += bytes[cursor++] << (8 * i);
    const value = unpackValue(field, n);
    const record = person[field.group];
    check(value !== (record[field.id] ?? field.default));
    if (field.group === 'morphs' && value === field.default && !Object.hasOwn(macroDefaults, field.id))
      delete record[field.id];
    else record[field.id] = value;
  }
  return person;
}

// The host can validate repeated packets in constant time without exposing
// mutable cached people to the renderer. Invalid packets never fill the cache.
const verified = new Set();
export function validAppearance(code) {
  if (typeof code !== 'string' || code.length > MAX_APPEARANCE_LENGTH) return false;
  if (verified.has(code)) return true;
  try {
    decodeAppearance(code);
    if (verified.size >= 64) verified.delete(verified.values().next().value);
    verified.add(code);
    return true;
  } catch {
    return false;
  }
}
