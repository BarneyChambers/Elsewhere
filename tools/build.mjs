// Dependency-free single-file packer. The engine also runs unbundled as native ESM.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { Script } from 'node:vm';
import * as publicAPI from '../src/index.js';
const base = fileURLToPath(new URL('../', import.meta.url));
// Git may check out text files with different line endings on Windows.
// Normalise before embedding scripts and notices so review hashes agree.
const read = p => readFileSync(join(base, p), 'utf8').replace(/\r\n/g, '\n');
const code = p =>
  read(p)
    .replace(/^import\s+(?:[^;'"]*?from\s+)?['"][^'"]+['"];?$/gm, '')
    .replace(/^export /gm, '');
const vendor = ['delaunator.min', 'clipper']
  .map(n => read('vendor/' + n + '.js').replace(/^\/\/# sourceMappingURL=.*$/gm, ''))
  .join('\n;\n');
const core = [
  'math',
  'geometry',
  'languages',
  'names',
  'geography',
  'relief',
  'habitat',
  'drainage',
  'terrain',
  'growth',
  'fringe',
  'coast',
  'alignment',
  'express',
  'network',
  'country-names',
  'politics',
  'topology',
  'landmarks',
  'city',
  'addresses',
  'commerce',
  'architecture',
  'blocks',
  'display',
  'country',
  'metro',
  'detail',
  'search',
  'facilities',
  'world',
  'export',
  'path'
]
  .map(n => code('src/' + n + '.js'))
  .join('\n');
const engine = vendor + '\n;\n' + core;
const render = code('src/style.js') + '\nconst C=colors;\n' + code('src/render.js');
const workerApp = read('app/worker.js');
const viewerApp = ['architecture', 'river', 'viewer'].map(n => read('app/' + n + '.js')).join('\n');
const worker = engine + '\n' + workerApp;
// Concatenated scripts allow two function declarations to silently replace
// one another. Compile each application in a strict block before shipping,
// where duplicate top-level functions are a syntax error. The vendor scripts
// have their own wrappers and the original runtime bundle remains unchanged.
for (const [filename, source] of [
  ['viewer', render + '\n' + viewerApp],
  ['worker', workerApp]
])
  new Script('"use strict"; {\n' + core + '\n' + source + '\n}', { filename: filename + '-declarations.js' });
const api = Object.keys(publicAPI).join(',');
const bundle =
  '(()=>{\n' +
  engine +
  '\n' +
  render +
  '\nglobalThis.Elsewhere={' +
  api +
  '};\n' +
  'const workerSource=' +
  JSON.stringify(worker) +
  ';\n' +
  viewerApp +
  '\n})();';
new Script(bundle);
new Script(worker);
let css = read('app/theme.css');
for (const name of ['noto-sans', 'noto-ext', 'noto-cyr', 'noto-ar', 'noto-hi', 'noto-bn', 'noto-jp', 'noto-sc'])
  css = css.replace(
    '@' + name + '@',
    'data:font/woff2;base64,' + readFileSync(join(base, 'vendor/' + name + '.woff2')).toString('base64')
  );
const credits = [
  'delaunator.LICENSE',
  'Clipper.BSL.txt',
  'jsbn.LICENSE',
  'noto-sans.OFL.txt',
  'noto-script-fonts.OFL.txt',
  'Carto.LICENSE.txt'
]
  .map(name => read('vendor/' + name))
  .join('\n');
const page = read('app/shell.html')
  .replace('/*CSS*/', () => css)
  .replace('/*APP*/', () => bundle.replaceAll('</script>', '<\\/script>'))
  .replace('<!--NOTICES-->', () => '<!--\n' + credits.replaceAll('--', '–') + '\n-->');
writeFileSync(join(base, 'Elsewhere.html'), page);
console.log('Elsewhere.html ·', Math.ceil(Buffer.byteLength(page) / 1024), 'KiB · no network dependencies');
