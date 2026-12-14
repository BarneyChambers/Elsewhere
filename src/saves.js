import { GENERATOR_ID } from './revision.js';
import { World, VERSION } from './world.js';

export const SAVE_SCHEMA = 'elsewhere.world/1';
export const MAX_SAVE_BYTES = 8 * 1024 * 1024;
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
  if (!jsonObject(data) || data.schema !== SAVE_SCHEMA) saveError('Choose an Elsewhere world save (.json).');
  if (data.generator !== GENERATOR_ID || data.version !== VERSION)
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
async function saveChecksum(text) {
  if (!globalThis.crypto?.subtle)
    saveError('Open the offline viewer or an HTTPS page to verify a world save.', 'NO_CHECKSUM');
  const bytes = new TextEncoder().encode(text);
  if (bytes.byteLength > MAX_SAVE_BYTES) saveError('The world save exceeds the 8 MiB limit.', 'SAVE_TOO_LARGE');
  const hash = await globalThis.crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(hash), v => v.toString(16).padStart(2, '0')).join('');
}

// The digest detects accidental changes. Loading a save never evaluates
// executable code from a file or copies unrecognized fields to the viewer.
export async function saveWorld(
  world,
  { camera = { x: 0, y: -165, z: 15.65 }, layers = {}, progress = null } = {}
) {
  if (world?.generatorId !== GENERATOR_ID || world?.version !== VERSION)
    saveError('Save this world with its original generator.', 'DIFFERENT_GENERATOR');
  if (!jsonObject(camera) || !jsonObject(layers)) saveError('Use a valid camera and map layers.');
  const data = {
    schema: SAVE_SCHEMA,
    version: VERSION,
    generator: GENERATOR_ID,
    seed: world.seed,
    camera: { x: camera.x, y: camera.y, z: camera.z },
    layers: { ...layers },
    progress
  };
  checkSavedState(data);
  const payload = JSON.stringify(data);
  const checksum = await saveChecksum(payload);
  const text = '{"checksum":"' + checksum + '","world":' + payload + '}';
  if (new TextEncoder().encode(text).byteLength > MAX_SAVE_BYTES)
    saveError('The world save exceeds the 8 MiB limit.', 'SAVE_TOO_LARGE');
  return text;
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
  if (!jsonObject(record) || typeof record.checksum !== 'string' || !jsonObject(record.world))
    saveError('Choose an Elsewhere world save (.json).');
  const data = record.world;
  let payload;
  try {
    payload = JSON.stringify(data);
  } catch {
    saveError('This save has too many nested objects.');
  }
  if (record.checksum !== (await saveChecksum(payload)))
    saveError('The save appears damaged or has been edited. Try the original file.', 'DAMAGED_SAVE');
  checkSavedState(data);
  const { x, y, z } = data.camera;
  return { seed: data.seed, camera: { x, y, z }, layers: data.layers, progress: data.progress };
}

export async function restoreWorld(text, options) {
  const { seed, camera, layers, progress } = await readWorldSave(text);
  return { world: new World(seed, options), camera, layers, progress };
}
