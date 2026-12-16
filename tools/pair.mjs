// Coordinate two *existing* checkouts. Never write a remote, commit,
// reset, or stage any 3D file except its Elsewhere gitlink.
import { execFileSync } from 'node:child_process';
import { existsSync, realpathSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { syncIdentity } from './identity.mjs';

const here = fileURLToPath(new URL('../', import.meta.url));
export function git(cwd, ...args) {
  return execFileSync('git', args, {
    cwd,
    windowsHide: true,
    timeout: 60000,
    encoding: 'utf8',
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0', GCM_INTERACTIVE: 'never' }
  }).trim();
}
function project(dir, name) {
  if (!existsSync(join(dir, '.git')) || JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')).name !== name)
    throw Error('Expected an existing ' + name + ' checkout at ' + dir);
}
export function clean(dir) {
  if (git(dir, 'status', '--porcelain', '--untracked-files=normal'))
    throw Error('Uncommitted changes in ' + dir + '. Keep local edits safe and review them before pairing.');
}
function same(actual, expected, message) {
  if (actual !== expected) throw Error(message + ' (' + actual + ' vs ' + expected + ')');
}
// Opt-in topic releases use only the two matching checked out branches.
// A detached checkout fails here before either repository can be pushed.
export function topicRef(source, game) {
  const ref = git(source, 'symbolic-ref', 'HEAD');
  if (!ref.startsWith('refs/heads/')) throw Error('Expected a local branch.');
  same(git(game, 'symbolic-ref', 'HEAD'), ref, 'Topic branches must match');
  return ref;
}
function remote(dir, local, ref) {
  const head = git(dir, 'ls-remote', '--exit-code', 'origin', ref).split(/\s+/)[0];
  same(head, local, 'Origin ' + ref + ' differs from the local commit in ' + dir);
}
export function pair(source, partner, { stage = false, link = false, online = false, topic = false } = {}) {
  if (topic && !online) throw Error('Use --topic with --remote when verifying a topic branch.');
  if (online && stage) throw Error('Use --remote after committing and publishing the game pin.');
  project(source, 'elsewhere-atlas');
  const game = realpathSync(partner),
    atlas = join(game, 'Elsewhere');
  project(game, 'elsewhere-3d');
  project(atlas, 'elsewhere-atlas');
  if (realpathSync(source) === realpathSync(atlas))
    throw Error('Use the independent Elsewhere checkout, outside the game submodule.');
  const id = git(source, 'rev-parse', 'HEAD'),
    gameId = git(game, 'rev-parse', 'HEAD');
  const committed = git(game, 'rev-parse', 'HEAD:Elsewhere'),
    index = git(game, 'rev-parse', ':Elsewhere');
  let actual = git(atlas, 'rev-parse', 'HEAD');
  console.log(
    'Source     ' +
      id +
      '\nGame       ' +
      gameId +
      '\nPinned     ' +
      committed +
      '\nIndex      ' +
      index +
      '\nCheckout   ' +
      actual
  );
  clean(source);
  clean(atlas);
  if (realpathSync(source) === realpathSync(here)) syncIdentity(undefined, true);
  if (stage) {
    if (index !== committed && index !== id)
      throw Error('A different submodule revision is staged. Review it first.');
    if (actual !== committed && actual !== id)
      throw Error('The game submodule has an independent checkout. Review it first.');
    if (actual !== id) {
      // Check ancestry on the full source. The game may have only one
      // shallow commit. Fetch only after confirming this is an advance.
      same(
        git(source, 'merge-base', committed, id),
        committed,
        'The source is not a fast-forward from the current pin'
      );
      git(atlas, 'fetch', '--no-tags', '--no-recurse-submodules', realpathSync(source), id);
      same(git(atlas, 'rev-parse', 'FETCH_HEAD'), id, 'Unexpected fetch result');
      git(atlas, 'merge', '--ff-only', id);
      actual = git(atlas, 'rev-parse', 'HEAD');
    }
    same(actual, id, 'Submodule did not advance');
    git(game, 'add', '--', 'Elsewhere');
    same(git(game, 'rev-parse', ':Elsewhere'), id, 'Incorrect staged pin');
    console.log('Staged only the Elsewhere pin. Test 3D and commit the pin together with its adapters.');
  } else {
    same(
      committed,
      id,
      'The 3D commit is behind or divergent. Run the pair command with --stage and commit both changes'
    );
    same(index, id, 'Different submodule revision staged');
    same(actual, id, 'The submodule checkout is out of date');
    if (online) {
      const ref = topic ? topicRef(source, game) : 'HEAD';
      remote(source, id, ref);
      remote(game, gameId, ref);
      remote(atlas, id, ref);
    }
    console.log(
      online
        ? 'Both remote ' + (topic ? 'topic' : 'default') + ' branches and the local pin agree.'
        : 'Both local checkouts and the committed pin agree.'
    );
  }
  if (link) {
    // In a repository with worktree-specific config, an experimental
    // pairing must not redirect builds from the primary checkout.
    git(source, 'config', '--worktree', 'elsewhere.game', game);
    git(game, 'config', '--worktree', 'elsewhere.source', realpathSync(source));
    console.log('Saved the local checkout paths in Git config.');
  }
  return { id, gameId };
}
export function partnerPath(source, path) {
  const game = path || git(source, 'config', '--default', '', '--get', 'elsewhere.game');
  if (!game) throw Error('Supply the Elsewhere 3D path once with --link.');
  return resolve(game);
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const args = process.argv.slice(2),
      paths = args.filter(a => !a.startsWith('--'));
    if (paths.length > 1 || args.some(a => a.startsWith('--') && !['--stage', '--remote', '--link', '--topic'].includes(a)))
      throw Error('Usage: node tools/pair.mjs [path-to-3D] [--link] [--stage | --remote [--topic]]');
    pair(here, partnerPath(here, paths[0]), {
      stage: args.includes('--stage'),
      link: args.includes('--link'),
      online: args.includes('--remote'),
      topic: args.includes('--topic')
    });
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
