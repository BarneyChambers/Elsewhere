import { GENERATOR_ID } from './revision.js';
import { World, VERSION } from './world.js';

export const SAVE_SCHEMA = 'elsewhere.world/1';
// Use a distinct schema for alternate terrain so older viewers fail closed.
const stageSchema = 'elsewhere.world/lake-1';
const compatibleVersions = new Set([VERSION, '1.4.0']);
export const MAX_SAVE_BYTES = 8 * 1024 * 1024;
// A compact file is an envelope around a complete, checksummed native
// document. Keep ordinary saves byte-compatible with existing viewers.
export const MAX_CAMPAIGN_BYTES = MAX_SAVE_BYTES * 4;
const compactFormat = 'elsewhere.world/gzip-1';
const saveEnvelope = '{"checksum":"' + '0'.repeat(64) + '","world":}';
const layerFields = [
  'languages',
  'boundaries',
  'terrain',
  'waterways',
  'land',
  'buildings',
  'roads',
  'pois',
  'labels'
];
function saveError(message, code = 'INVALID_SAVE') {
  throw Object.assign(new Error(message), { code });
}
function jsonObject(x) {
  return (
    x !== null &&
    typeof x === 'object' &&
    !Array.isArray(x) &&
    [null, Object.prototype].includes(Object.getPrototypeOf(x))
  );
}
function checkProgress(x, depth = 0, seen = new Set()) {
  if (x === null || typeof x === 'boolean' || typeof x === 'string' || Number.isFinite(x)) return;
  if (depth > 64 || seen.has(x)) saveError('Game data is circular or nested too deeply.');
  if (!Array.isArray(x) && !jsonObject(x)) saveError('Progress must use JSON data with finite numbers.');
  seen.add(x);
  if (Array.isArray(x)) {
    for (const child of x) checkProgress(child, depth + 1, seen);
  } else {
    for (const child of Object.values(x)) checkProgress(child, depth + 1, seen);
  }
  seen.delete(x);
}
function checkSavedState(data) {
  if (!jsonObject(data) || !(data.schema === SAVE_SCHEMA && !Object.hasOwn(data, 'lakeStage') ||
    data.schema === stageSchema && ['low', 'high'].includes(data.lakeStage))) saveError('Choose an Elsewhere world save (.json).');
  if (data.generator !== GENERATOR_ID || !compatibleVersions.has(data.version))
    saveError(
      'This world needs the generator it was saved with. Open the matching portable HTML copy to continue.',
      'DIFFERENT_GENERATOR'
    );
  const { seed, camera, layers, progress } = data;
  if (typeof seed !== 'string' || !seed.trim() || seed.length > 80 || seed !== seed.trim() || /[\r\n]/.test(seed))
    saveError('The saved seed is invalid.');
  if (
    !jsonObject(camera) ||
    ![camera.x, camera.y, camera.z].every(Number.isFinite) ||
    Math.abs(camera.x) > 2 ** 39 ||
    Math.abs(camera.y) > 2 ** 39 ||
    camera.z < 4 ||
    camera.z > 19
  )
    saveError('The saved camera is outside the map limits.');
  if (
    !jsonObject(layers) ||
    Object.keys(layers).some(k => !layerFields.includes(k) || typeof layers[k] !== 'boolean')
  )
    saveError('The saved map layers are invalid.');
  checkProgress(progress);
}
async function saveChecksum(bytes) {
  if (!globalThis.crypto?.subtle)
    saveError('Open the offline viewer or an HTTPS page to verify a world save.', 'NO_CHECKSUM');
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), v => v.toString(16).padStart(2, '0')).join('');
}

function saveSizeError() {
  saveError('The backup exceeds 8 MiB even after compression. Keep the local run and your last backup.', 'SAVE_TOO_LARGE');
}

async function compactWorld(text, bytes) {
  if (!globalThis.CompressionStream || !globalThis.DecompressionStream)
    saveError('Large backups require gzip support. Keep this run and update the browser before exporting.', 'NO_COMPRESSION');
  const stream = new Blob([text]).stream().pipeThrough(new CompressionStream('gzip'));
  const compressed = new Uint8Array(await new Response(stream).arrayBuffer());
  if (compressed.length > MAX_SAVE_BYTES * 3 / 4) saveSizeError();
  // Bound the number of arguments, even for a large, poorly compressible file.
  let binary = '';
  for (let i = 0; i < compressed.length; i += 16384)
    binary += String.fromCharCode(...compressed.subarray(i, i + 16384));
  const encoded = JSON.stringify({ format: compactFormat, bytes, data: btoa(binary) });
  if (encoded.length > MAX_SAVE_BYTES) saveSizeError();
  return encoded;
}

async function expandWorld(record) {
  if (!globalThis.DecompressionStream)
    saveError('This backup needs a browser that can open gzip files. Keep the original file.', 'NO_COMPRESSION');
  const { bytes, data } = record;
  if (!Number.isSafeInteger(bytes) || bytes <= MAX_SAVE_BYTES || bytes > MAX_CAMPAIGN_BYTES ||
      typeof data !== 'string' || data.length % 4 || Object.keys(record).length !== 3)
    saveError('Invalid compact backup size or format.');
  try {
    const binary = atob(data);
    if (btoa(binary) !== data) saveError('Invalid compact backup encoding.');
    const gzip = new Uint8Array(binary.length);
    for (let i = 0; i < gzip.length; i++) gzip[i] = binary.charCodeAt(i);
    // Never inflate to an unbounded buffer or trust a claimed size. Closing
    // the reader early cancels the transform. Gzip also checks its final CRC.
    const reader = new Blob([gzip]).stream().pipeThrough(new DecompressionStream('gzip')).getReader();
    const result = new Uint8Array(bytes);
    let offset = 0;
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (offset + value.length > bytes) saveError('Invalid compact backup size.');
        result.set(value, offset);
        offset += value.length;
      }
    } finally {
      await reader.cancel().catch(() => {});
    }
    if (offset !== bytes) saveError('Incomplete compact backup.');
    // Exactly one level. The caller still verifies schema, generator, native
    // checksum, camera, layers and progress as for an uncompressed file.
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(result));
  } catch {
    saveError('The compact backup is incomplete or damaged. Try the original file.', 'DAMAGED_SAVE');
  }
}

// The digest detects accidental changes. Loading a save never evaluates
// executable code from a file or copies unrecognized fields to the viewer.
export async function saveWorld(
  world,
  { camera = { x: 0, y: -165, z: 15.65 }, layers = {}, progress = null, compact = false } = {}
) {
  if (world?.generatorId !== GENERATOR_ID || world?.version !== VERSION)
    saveError('Save this world with its original generator.', 'DIFFERENT_GENERATOR');
  if (!jsonObject(camera) || !jsonObject(layers)) saveError('Use a valid camera and map layers.');
  const data = {
    ...(world.lakeStage == null || world.lakeStage === 'current'
      ? { schema: SAVE_SCHEMA } : { schema: stageSchema, lakeStage: world.lakeStage }),
    version: VERSION,
    generator: GENERATOR_ID,
    seed: world.seed,
    camera: { x: camera.x, y: camera.y, z: camera.z },
    layers: { ...layers },
    progress
  };
  checkSavedState(data);
  const payload = JSON.stringify(data);
  const encoded = new TextEncoder().encode(payload);
  const bytes = encoded.length + saveEnvelope.length;
  if (bytes > MAX_CAMPAIGN_BYTES)
    saveError('The campaign exceeds 32 MiB before compression. Keep your local run and last backup.', 'SAVE_TOO_LARGE');
  if (bytes > MAX_SAVE_BYTES && !compact)
    saveError('The world save exceeds the 8 MiB limit. Enable compact backups.', 'SAVE_TOO_LARGE');
  const checksum = await saveChecksum(encoded);
  const text = '{"checksum":"' + checksum + '","world":' + payload + '}';
  return bytes > MAX_SAVE_BYTES ? compactWorld(text, bytes) : text;
}

export async function readWorldSave(text) {
  if (typeof text !== 'string') saveError('Choose an Elsewhere world save (.json).');
  if (text.length > MAX_SAVE_BYTES || new TextEncoder().encode(text).byteLength > MAX_SAVE_BYTES)
    saveError('Choose a world save no larger than 8 MiB.', 'SAVE_TOO_LARGE');
  let record;
  try {
    record = JSON.parse(text);
  } catch {
    saveError('Cannot read this world. Choose a complete Elsewhere save.');
  }
  if (record?.format === compactFormat) record = await expandWorld(record);
  if (!jsonObject(record) || typeof record.checksum !== 'string' || !jsonObject(record.world))
    saveError('Choose an Elsewhere world save (.json).');
  const data = record.world;
  let payload;
  try {
    payload = JSON.stringify(data);
  } catch {
    saveError('This save has too many nested objects.');
  }
  if (record.checksum !== (await saveChecksum(new TextEncoder().encode(payload))))
    saveError('The save appears damaged or has been edited. Try the original file.', 'DAMAGED_SAVE');
  checkSavedState(data);
  const { x, y, z } = data.camera;
  return { seed: data.seed, ...(data.lakeStage && { lakeStage: data.lakeStage }), camera: { x, y, z }, layers: data.layers, progress: data.progress };
}

export async function restoreWorld(text, options) {
  const { seed, camera, layers, progress, lakeStage = 'current' } = await readWorldSave(text);
  if (options?.lakeStage != null && options.lakeStage !== lakeStage)
    saveError('The requested lake stage conflicts with this save.');
  return { world: new World(seed, { ...options, lakeStage }), camera, layers, progress };
}
