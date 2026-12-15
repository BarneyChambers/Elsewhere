// CODEMAP.md is both the human guide and the manifest. The paired explorer
// reads these same links. A directory can cover evidence and binary assets,
// never executable code, so a new source file needs an explicit home.
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { git } from './pair.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const code = /(?:\.(?:[cm]?[jt]sx?|py|css|html?|sh|ps1|wasm)|(?:^|\/)Dockerfile)$/i;
const kinds = new Set(['Source', 'Tests', 'Tools', 'Docs', 'Assets', 'Vendor', 'Project']);
const links = line =>
  [...line.matchAll(/\[([^\]\n]+)\]\(([^)\n]+)\)/g)].map(([, label, href]) => ({ label, href }));
const slug = heading =>
  heading
    .toLowerCase()
    .replace(/[^a-z0-9 -]/g, '')
    .replaceAll(' ', '-');

// A source archive lacks an index. Omit build output and the nested checkout
// just as git ls-files does. Do not follow symlinks when walking an archive.
function archive(dir, prefix = '') {
  const ignored = new Set([
    '.git',
    'node_modules',
    'dist',
    'coverage',
    '__pycache__',
    '.venv',
    '.cache',
    'Elsewhere.html',
    'captures',
    'qa',
    'samples',
    'exports',
    'artifacts',
    '.DS_Store',
    'Thumbs.db'
  ]);
  const paths = [];
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (ignored.has(e.name) || /\.(log|pyc)$/.test(e.name)) continue;
    const p = prefix + e.name;
    if (e.isFile() || p === 'Elsewhere') paths.push(p);
    else if (e.isDirectory()) paths.push(...archive(join(dir, e.name), p + '/'));
  }
  return paths;
}

export function scanMap(dir = root) {
  const tracked = existsSync(join(dir, '.git'))
    ? git(dir, 'ls-files', '--cached', '-z').split('\0').filter(Boolean)
    : archive(dir);
  let md = readFileSync(join(dir, 'CODEMAP.md'), 'utf8');
  // Resolve the geography guide's parent links from the atlas root.
  if (tracked.includes('docs/Feature-map.md')) {
    const ideas = readFileSync(join(dir, 'docs/Feature-map.md'), 'utf8');
    md += '\n' + ideas.replaceAll('](../', '](');
  }
  return parseMap(md, tracked);
}

export function parseMap(md, paths) {
  const all = new Set(paths),
    groups = [],
    roles = new Map(),
    folders = [],
    trails = [],
    external = [];
  const anchors = new Set([...md.matchAll(/^#{1,6} (.+)$/gm)].map(m => slug(m[1].trim())));
  const errors = [];
  let part = '',
    topic = '',
    current;
  const game = all.has('Elsewhere'),
    repo = game ? 'game' : 'atlas';
  function target(href) {
    if (href.startsWith('#')) {
      if (!anchors.has(href.slice(1))) errors.push('Unknown section ' + href);
      return;
    }
    const partner = 'https://github.com/BarneyChambers/' + (game ? 'Elsewhere' : 'Elsewhere-3D') + '/blob/main/';
    if (href.startsWith(partner) && href.length > partner.length) {
      const path = href.slice(partner.length);
      external.push(path);
      return (game ? 'atlas/' : 'game/') + path;
    }
    if (href.endsWith('/')) {
      if (!paths.some(p => p.startsWith(href))) errors.push('Empty directory ' + href);
    } else if (!all.has(href)) errors.push('Missing link ' + href);
    return repo + '/' + href;
  }
  for (const raw of md.split(/\r?\n/)) {
    const line = raw.trim();
    const refs = links(line).map(({ label, href }) => ({ label, href, id: target(href) }));
    if (line.startsWith('# ')) {
      part = '';
      current = null;
    } else if (line.startsWith('## ')) {
      part = line.slice(3);
      current = null;
    } else if (part === 'Routes' && line.startsWith('|') && refs.length) {
      const name = line.split('|')[1].trim();
      trails.push({ name, steps: refs.map(r => r.id) });
    } else if (part === 'Geography index') {
      if (line.startsWith('### ')) topic = line.slice(4);
      if (/^\|\s*\d/.test(line)) {
        const [, number, title, status, , , , description] = line.split('|').map(cell => cell.trim());
        const name = number + ' · ' + title;
        const card = description?.match(/^\*\*(.+?)\*\*\. /)?.[1];
        const note = description?.replace(/^\*\*.+?\*\*\. /, '');
        if (!topic || !title || !note || !['Plan', 'Visit'].includes(status) || !!card !== (status === 'Visit'))
          errors.push('Incomplete geography entry ' + name);
        const steps = refs.map(r => r.id);
        for (const prefix of ['atlas/src/', 'game/src/', 'atlas/tests/', 'game/tests/']) {
          if (!steps.some(id => id?.startsWith(prefix))) errors.push('Missing ' + prefix + ' link in ' + name);
        }
        trails.push({ name, topic, number: +number, status, note, card, steps });
      }
    } else if (part === 'File guide') {
      if (line.startsWith('### ')) {
        current = { title: line.slice(4), about: '' };
        if (groups.some(g => g.title === current.title)) errors.push('Repeated group ' + current.title);
        groups.push(current);
      } else if (current && line.startsWith('- ')) {
        const kind = line.match(/^- \*\*(\w+)\*\*/)?.[1];
        if (!kinds.has(kind) || !refs.length) errors.push('Expected a file category and links in ' + line);
        for (const { href, id } of refs) {
          const role = { kind, group: groups.length - 1 };
          if (!id?.startsWith(repo + '/')) errors.push('Only local files belong in the file guide: ' + href);
          if (href.endsWith('/')) {
            if (folders.some(f => f.prefix === href)) errors.push('Directory listed twice: ' + href);
            folders.push({ prefix: href, ...role });
          } else if (roles.has(href)) errors.push('File listed twice: ' + href);
          else roles.set(href, role);
        }
      } else if (current && line && !current.about) current.about = line;
    }
  }
  folders.sort((a, b) => b.prefix.length - a.prefix.length);
  const files = [...all].sort().map(path => {
    const role = roles.get(path) || (!code.test(path) ? folders.find(d => path.startsWith(d.prefix)) : null);
    if (!role) errors.push('Unmapped file ' + path);
    return { path, kind: role?.kind, group: role?.group };
  });
  for (const [i, g] of groups.entries()) {
    if (!g.about || !files.some(f => f.group === i)) errors.push('Incomplete group ' + g.title);
  }
  if (errors.length) throw Error('Update ' + repo + ' CODEMAP.md\n' + [...new Set(errors)].join('\n'));
  return { repo, files, groups, trails, external: [...new Set(external)] };
}

export function checkMaps(atlas, game) {
  for (const [here, other] of [
    [atlas, game],
    [game, atlas]
  ]) {
    const index = new Set(other.files.map(f => f.path));
    const broken = here.external.filter(p => !index.has(p));
    if (broken.length) throw Error('Broken ' + here.repo + ' links to ' + other.repo + ': ' + broken.join(', '));
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const map = scanMap();
  console.log(`${map.files.length} tracked paths in ${map.groups.length} systems. Internal links verified.`);
}
