import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pair } from '../tools/pair.mjs';
import { publishPair } from '../tools/publish-pair.mjs';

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

test('a rehearsal writes nothing and a divergent game origin blocks both pushes', t => {
  const dir = mkdtempSync(join(tmpdir(), 'elsewhere-release-'));
  t.after(() => rmSync(dir, { force: true, recursive: true, maxRetries: 3 }));
  const src = init(dir, 'Atlas checkout', 'elsewhere-atlas'),
    game = init(dir, 'Game checkout', 'elsewhere-3d');
  const manifest =
    '## File guide\n### Project\nTest project.\n- **Project** [config](package.json) [map](CODEMAP.md)';
  const gameMap = manifest + ' [gitlink](Elsewhere) [modules](.gitmodules)';
  function map(dir, text) {
    writeFileSync(join(dir, 'CODEMAP.md'), text + '\n');
    git(dir, 'add', 'CODEMAP.md');
    git(dir, 'commit', '-m', 'Update code map');
  }
  map(src, manifest);
  const publish = (checkout, name) => {
    const remote = join(dir, name);
    git(dir, 'clone', '--bare', checkout, remote);
    git(checkout, 'remote', 'add', 'origin', remote);
    return remote;
  };
  const remote = publish(src, 'atlas.git');
  git(game, '-c', 'protocol.file.allow=always', 'submodule', 'add', remote, 'Elsewhere');
  map(game, gameMap);
  const gameRemote = publish(game, 'game.git');
  const head = dir => git(dir, 'rev-parse', 'HEAD');
  const before = [head(remote), head(gameRemote)];
  map(src, '[3D adapter](https://github.com/BarneyChambers/Elsewhere-3D/blob/main/adapter.js)\n' + manifest);
  pair(src, game, { stage: true });
  git(game, 'commit', '-m', 'Advance');
  assert.throws(() => publishPair(src, game, { push: true }), /Broken atlas links to game: adapter.js/);
  writeFileSync(join(game, 'adapter.js'), 'export const adapter = 1;');
  git(game, 'add', 'adapter.js');
  git(game, 'commit', '-m', 'New adapter');
  assert.throws(() => publishPair(src, game, { push: true }), /Unmapped file adapter.js/);
  assert.deepEqual([head(remote), head(gameRemote)], before);
  map(game, gameMap + '\n- **Source** [adapter](adapter.js)');
  publishPair(src, game);
  assert.deepEqual([head(remote), head(gameRemote)], before);
  // Topic mode may publish two matching work branches only, and never
  // falls back to either default branch if the target does not yet exist.
  const options = { topic: true, push: true };
  assert.throws(() => publishPair(src, game, options), /cannot publish the default/);
  const topic = 'work/roads', ref = 'refs/heads/' + topic;
  git(src, 'switch', '-c', topic);
  assert.throws(() => publishPair(src, game, options), /Topic branches must match/);
  git(game, 'switch', '-c', topic);
  const local = publishPair(src, game, { topic: true });
  for (const dir of [remote, gameRemote]) assert.equal(git(dir, 'branch', '--list', topic), '');
  assert.deepEqual(publishPair(src, game, options), local);
  assert.deepEqual([remote, gameRemote].map(dir => git(dir, 'rev-parse', ref)), [local.id, local.gameId]);
  assert.deepEqual([head(remote), head(gameRemote)], before);
  assert.deepEqual(pair(src, game, { online: true, topic: true }), local);
  assert.throws(() => pair(src, game, { online: true }), /Origin HEAD differs/);
  for (const dir of [src, game]) git(dir, 'switch', 'main');
  const next = publishPair(src, game, { push: true });
  assert.deepEqual([head(remote), head(gameRemote)], [next.id, next.gameId]);
  // A second developer lands a different client change before our retry.
  const other = join(dir, 'Other');
  git(dir, 'clone', gameRemote, other);
  git(other, 'commit', '--allow-empty', '-m', 'Other client work');
  git(other, 'push', 'origin', 'main');
  git(src, 'commit', '--allow-empty', '-m', 'More geography');
  pair(src, game, { stage: true });
  git(game, 'commit', '-m', 'New pin');
  assert.throws(() => publishPair(src, game, { push: true }), /not an ancestor/);
  assert.deepEqual([head(remote), head(gameRemote)], [next.id, head(other)]);
});
