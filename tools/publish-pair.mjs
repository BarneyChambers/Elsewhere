// Publish only reviewed commits. The default invocation is a rehearsal.
// Independent Git origins cannot participate in one atomic ref update.
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { clean, git, pair, partnerPath, topicRef } from './pair.mjs';
import { checkMaps, scanMap } from './codemap.mjs';

function repository(url) {
  if (!url || /[\r\n]/.test(url)) throw Error('Expected a single origin URL.');
  return url
    .replaceAll('\\', '/')
    .replace(/^git@github\.com:/, 'https://github.com/')
    .replace(/(?:\.git)?\/?$/, '');
}
function destination(dir, id, branch) {
  const repo = repository(git(dir, 'remote', 'get-url', '--all', 'origin'));
  const push = repository(git(dir, 'remote', 'get-url', '--push', '--all', 'origin'));
  if (
    repo !== push ||
    git(dir, 'config', '--bool', '--default', 'false', '--get', 'remote.origin.mirror') === 'true'
  )
    throw Error('An explicit matching, non-mirror push destination is required in ' + dir);
  const head = git(dir, 'ls-remote', '--exit-code', '--symref', 'origin', 'HEAD');
  const main = head.match(/^ref: (refs\/heads\/\S+)\s+HEAD$/m)?.[1];
  const before = head.match(/^([a-f0-9]{40,64})\s+HEAD$/m)?.[1];
  if (!main || !before) throw Error('Cannot determine the default branch of ' + dir);
  if (before !== id) {
    try {
      git(dir, 'merge-base', '--is-ancestor', before, id);
    } catch {
      throw Error('The remote default branch is not an ancestor. Fetch and integrate it in ' + dir);
    }
  }
  if (branch) {
    if (branch === main) throw Error('--topic cannot publish the default branch in ' + dir);
    const prior = git(dir, 'ls-remote', '--refs', 'origin', branch);
    if (prior) {
      const [commit, name] = prior.split(/\s+/);
      if (name !== branch) throw Error('Unexpected remote topic ' + name);
      git(dir, 'merge-base', '--is-ancestor', commit, id);
    }
  }
  return { dir, repo, id, ref: branch || main, before };
}

function send({ dir, id, ref }, dry) {
  const args = ['push', '--porcelain', '--no-follow-tags', '--recurse-submodules=no'];
  if (dry) args.push('--dry-run');
  // Explicit object IDs keep a moved local branch out of the release.
  // A concurrent change on either remote must still pass Git's normal
  // fast-forward check. Never rewrite history to repair a partial push.
  console.log(git(dir, ...args, 'origin', id + ':' + ref));
}

export function publishPair(source, game, { push = false, topic = false } = {}) {
  const ids = pair(source, game);
  clean(game);
  // Check both manifests against the two clean indexes before contacting
  // either origin. A renamed adapter can also invalidate an atlas route.
  checkMaps(scanMap(source), scanMap(game));
  const branch = topic ? topicRef(source, game) : null;
  const atlas = destination(source, ids.id, branch),
    client = destination(game, ids.gameId, branch);
  const submodule = join(game, 'Elsewhere');
  const pinnedURL = git(game, 'config', '--file', '.gitmodules', '--get', 'submodule.Elsewhere.url');
  if (
    repository(pinnedURL) !== atlas.repo ||
    repository(git(submodule, 'remote', 'get-url', 'origin')) !== atlas.repo
  )
    throw Error('The committed Elsewhere URL and its checkout must point to the source origin.');
  if (atlas.repo === client.repo) throw Error('The atlas and 3D game must use distinct origins.');
  // In particular a rejected game update must stop the source push.
  send(atlas, true);
  send(client, true);
  if (!push) {
    console.log('Both pushes passed the rehearsal. No remote branch was changed.');
    return ids;
  }
  for (const item of [atlas, client]) {
    clean(item.dir);
    if (git(item.dir, 'rev-parse', 'HEAD') !== item.id)
      throw Error('Checkout moved during rehearsal. Review again.');
  }
  if (topic && topicRef(source, game) !== branch) throw Error('Topic changed during rehearsal.');
  send(atlas, false);
  try {
    send(client, false);
    return pair(source, game, { online: true, topic });
  } catch (e) {
    throw Error(
      'Elsewhere push completed. The published pair is unverified. Check both origins, integrate changes and retry. ' +
        e.message
    );
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  try {
    const here = fileURLToPath(new URL('../', import.meta.url)),
      args = process.argv.slice(2);
    const paths = args.filter(a => !a.startsWith('--'));
    if (paths.length > 1 || args.some(a => a.startsWith('--') && !['--topic', '--push'].includes(a)))
      throw Error('Usage: node tools/publish-pair.mjs [path-to-3D] [--topic] [--push]');
    publishPair(here, partnerPath(here, paths[0]), { push: args.includes('--push'), topic: args.includes('--topic') });
  } catch (e) {
    console.error(e.message);
    process.exitCode = 1;
  }
}
