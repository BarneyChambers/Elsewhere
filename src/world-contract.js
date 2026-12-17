import { GENERATOR_ID } from './revision.js';

// A transport descriptor, independent of the save schema. Sector origins are
// centres in metres. Floating origins belong to the renderer, never the wire.
export const sectorMetres = 128;
export const worldContract = 'atlas/1/' + GENERATOR_ID + '/east-south/' + sectorMetres;
export const sectorIndex = metres => Math.floor((metres + sectorMetres / 2) / sectorMetres);
export const sectorId = (i, j) => i + ':' + j;

export function worldIdentity({ seed, nonce, mode }) {
  if (typeof seed !== 'string' || !seed || !Number.isSafeInteger(nonce) || typeof mode !== 'string' || !mode)
    throw Error('Invalid world identity.');
  return JSON.stringify([worldContract, seed, nonce, mode]);
}
