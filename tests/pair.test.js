import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pair } from '../tools/pair.mjs';

const git = (cwd, ...args) =>
  execFileSync(
    'git',
    ['-c', 'user.name=Pair test', '-c', 'user.email=pair@example.invalid', '-c', 'commit.gpgsign=false', ...args],
    { cwd, windowsHide: true, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }
  ).trim();
function init(dir, child, name) {
  git(dir, 'init', '-b', 'main', child);
  const path = join(dir, child);
  writeFileSync(join(path, 'package.json'), JSON.stringify({ name }));
  git(path, 'add', 'package.json');
  git(path, 'commit', '-m', 'Base');
  return path;
}

test('a pinned pair advances only the gitlink, refuses local changes, and checks both remotes', t => {
  const dir = mkdtempSync(join(tmpdir(), 'elsewhere-pair-'));
  t.after(() => rmSync(dir, { force: true, recursive: true, maxRetries: 3 }));
  const src = init(dir, 'Source atlas', 'elsewhere-atlas'),
    game = init(dir, 'Game', 'elsewhere-3d');
  const atlas = join(game, 'Elsewhere');
  git(game, '-c', 'protocol.file.allow=always', 'submodule', 'add', src, 'Elsewhere');
  git(game, 'commit', '-m', 'Pin');
  git(src, 'remote', 'add', 'origin', src);
  git(game, 'remote', 'add', 'origin', game);
  const initial = pair(src, game, { online: true, link: true });
  const edit = join(src, 'world.js');
  writeFileSync(edit, 'export const height = 3;');
  assert.throws(() => pair(src, game, { stage: true }), /Uncommitted/);
  git(src, 'add', 'world.js');
  git(src, 'commit', '-m', 'Raise');
  assert.throws(() => pair(src, game), /behind or divergent/);
  const local = join(atlas, 'work.txt');
  writeFileSync(local, 'in progress');
  assert.throws(() => pair(src, game, { stage: true }), /Uncommitted/);
  assert.equal(readFileSync(local, 'utf8'), 'in progress');
  assert.equal(git(atlas, 'rev-parse', 'HEAD'), initial.id);
  rmSync(local);
  writeFileSync(join(game, 'other.txt'), 'still working');
  const next = pair(src, game, { stage: true });
  assert.equal(git(game, 'diff', '--cached', '--name-only'), 'Elsewhere');
  assert.equal(git(atlas, 'rev-parse', 'HEAD'), next.id);
  assert.throws(() => pair(src, game), /behind or divergent/);
  git(game, 'commit', '-m', 'Pair');
  pair(src, game, { online: true });
  assert.equal(git(game, 'status', '--porcelain'), '?? other.txt');
  git(game, 'remote', 'set-url', 'origin', src);
  assert.throws(() => pair(src, game, { online: true }), /Origin HEAD differs/);
});
