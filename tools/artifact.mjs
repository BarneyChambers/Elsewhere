// Content receipts for the standalone atlas and its pinned 3D client.
// No timestamps, absolute paths or host names in the player-facing build.
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { git } from './pair.mjs';

export const sha256 = data => createHash('sha256').update(data).digest('hex');

export function inventory(entries) {
  const seen = new Set();
  const rows = [];
  for (const [path, bytes] of entries) {
    if (seen.has(path)) throw Error('Duplicate inventory path ' + path);
    seen.add(path);
    rows.push(JSON.stringify([path, sha256(bytes)]));
  }
  return sha256(rows.sort().join('\n'));
}

export function* inputs(root, directory) {
  for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
    const path = directory + '/' + entry.name;
    if (entry.isDirectory()) yield* inputs(root, path);
    else if (entry.isFile()) yield [path, readFileSync(join(root, path))];
    else throw Error('Expected a regular file or directory at ' + path);
  }
}

export function revision(root) {
  if (!existsSync(join(root, '.git'))) return 'archive';
  const commit = git(root, 'rev-parse', 'HEAD');
  return commit + (git(root, 'status', '--porcelain', '--untracked-files=normal') ? '-modified' : '');
}

export function artifact(details, data) {
  return { ...details, bytes: Buffer.byteLength(data), sha256: sha256(data) };
}

export function verifyArtifact(record, expected, data) {
  const values = artifact(expected, data);
  for (const field of Object.keys(values))
    if (record?.[field] !== values[field]) throw Error('Artifact mismatch for ' + field);
}

export function recordArtifact(root, file, details, data) {
  mkdirSync(join(root, 'dist'), { recursive: true });
  const receipt = artifact(details, data);
  writeFileSync(join(root, 'dist', file), JSON.stringify(receipt, null, 2) + '\n');
  return receipt;
}

export function atlasDetails(root, generator, format) {
  const { name, version } = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
  function* sources() {
    for (const dir of ['app', 'src', 'vendor']) yield* inputs(root, dir);
  }
  return { name, version, channel: 'offline', source: revision(root), generator, format,
    inventory: inventory(sources()) };
}
