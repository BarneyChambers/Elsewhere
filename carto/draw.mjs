// Usage: node carto/draw.mjs <export directory> <output directory> [16 17 18]
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { resolve, join } from 'node:path';
import { existsSync, mkdirSync } from 'node:fs';
const [input = 'sample', output = 'rendered', ...args] = process.argv.slice(2);
const zooms = args.filter(a => a !== '--check-trees');
if (zooms.some(z => !/^([0-9]|1[0-9]|2[012])$/.test(z))) throw new Error('Use integer zoom levels from 0 to 22');
const scripts = fileURLToPath(new URL('.', import.meta.url));
const style = process.env.CARTO_STYLE || resolve(scripts, '../../Upstream/openstreetmap-carto');
for (const f of [join(style, 'project.mml'), join(input, 'region.osm'), join(input, 'manifest.json')])
  if (!existsSync(f)) throw Error('Missing ' + f);
mkdirSync(output, { recursive: true });
function docker(args) {
  const r = spawnSync('docker', args, { stdio: 'inherit', windowsHide: true });
  if (r.error) throw r.error;
  if (r.status) process.exit(r.status);
}
docker(['build', '--tag', 'elsewhere-carto:local', scripts]);
docker([
  'run',
  '--network',
  'none',
  '--rm',
  '--shm-size',
  '512m',
  '-v',
  resolve(input) + ':/data:ro',
  '-v',
  resolve(output) + ':/out',
  '-v',
  scripts + ':/render:ro',
  '-v',
  style + ':/style:ro',
  ...(args.includes('--check-trees') ? ['-e', 'ELSEWHERE_CHECK_TREES=1'] : []),
  'elsewhere-carto:local',
  ...zooms
]);
