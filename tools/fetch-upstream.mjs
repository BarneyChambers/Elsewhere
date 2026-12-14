// The engine runs offline. These checkouts are optional for studying the stack,
// rebuilding the style inventory or rendering a local extract with Mapnik.
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, renameSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join, resolve } from 'node:path';

const projects = [
  ['openstreetmap/openstreetmap-website', '92ae8d656fd7139d029500095b7b78967b7e984b', 'config/layers.yml'],
  ['openstreetmap-carto/openstreetmap-carto', '104dc51f8a98517010e3954109675559904db179', 'project.mml'],
  ['osm2pgsql-dev/osm2pgsql', '6dbccb61cdfa2ebff29840022dd745afad41d0b5', 'README.md'],
  ['mapnik/mapnik', '23e1cfb79abc09133d65f9f034c89bbb057849c2', 'README.md'],
  ['openstreetmap/mod_tile', 'd77dca71c6c3cf34c54b18d0af00cacd8e42c96f', 'README.md']
];

const args = process.argv.slice(2);
if (args.includes('--help')) {
  console.log('Usage: node tools/fetch-upstream.mjs [--verify] [--carto-only] [destination]');
  process.exit(0);
}
const paths = args.filter(a => !a.startsWith('-'));
if (paths.length > 1 || args.some(a => a.startsWith('-') && !['--verify', '--carto-only'].includes(a)))
  throw Error('Unknown argument. See --help');
const root = resolve(paths[0] || fileURLToPath(new URL('../../Upstream/', import.meta.url)));
const verify = args.includes('--verify');
function git(cwd, ...command) {
  return execFileSync('git', command, {
    cwd,
    windowsHide: true,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
    env: { ...process.env, GIT_TERMINAL_PROMPT: '0' }
  }).trim();
}
function check(dir, expected, file) {
  if (!existsSync(join(dir, '.git')) || git(dir, 'rev-parse', 'HEAD') !== expected || !existsSync(join(dir, file)))
    throw Error('Expected an intact checkout of ' + expected + ' in ' + dir + '. Existing files were left alone.');
  if (git(dir, 'status', '--porcelain', '--untracked-files=no'))
    throw Error('Tracked files have changes in ' + dir + '. Existing files were left alone.');
}
for (const [repo, sha, file] of projects) {
  if (args.includes('--carto-only') && !repo.endsWith('/openstreetmap-carto')) continue;
  const name = repo.split('/')[1],
    folder = join(root, name);
  if (!existsSync(folder)) {
    if (verify) throw Error('Missing ' + folder);
    mkdirSync(root, { recursive: true });
    const tmp = mkdtempSync(join(root, '.fetch-' + name + '-'));
    git(tmp, 'init', '-q');
    git(tmp, 'remote', 'add', 'origin', 'https://github.com/' + repo + '.git');
    git(tmp, 'fetch', '--quiet', '--depth=1', '--no-tags', 'origin', sha);
    git(tmp, 'checkout', '--quiet', '--detach', sha);
    check(tmp, sha, file);
    if (existsSync(folder)) throw Error('Destination appeared while fetching. Kept both directories.');
    renameSync(tmp, folder);
  }
  check(folder, sha, file);
  console.log(sha, repo);
}
