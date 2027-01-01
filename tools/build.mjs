// Dependency-free single-file packer. The engine also runs unbundled as native ESM.
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { Script } from 'node:vm';
import { syncIdentity } from './identity.mjs';
import { atlasDetails, recordArtifact } from './artifact.mjs';
import { atlasNotices, noticeMarkup } from './notices.mjs';
syncIdentity();
const publicAPI = await import('../src/index.js');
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
const coreFiles = [
  'revision',
  'math',
  'isle-survey',
  'isle-rail',
  'windward',
  'fire-and-ice',
  'catchments',
  'vine',
  'meridian',
  'foundry',
  'isles',
  'geometry',
  'languages',
  'names',
  'geography',
  'tectonics',
  'bathymetry',
  'boat-water',
  'boat-sites',
  'landform-math',
  'aeolian',
  'cavities',
  'rock-volume',
  'outcrops',
  'structures',
  'runout',
  'mass-movement',
  'closed-water',
  'landforms',
  'form-survey',
  'relief',
  'habitat',
  'material',
  'falls',
  'headwaters',
  'drainage',
  'karst',
  'canyons',
  'floodplain',
  'tidelands',
  'fjord',
  'waterscapes',
  'water-current',
  'heritage',
  'abbey',
  'ghost',
  'water-yard',
  'service-yard',
  'power-yard',
  'utilities',
  'sediment',
  'hydropower',
  'lowlands',
  'canals',
  'landscape',
  'terrain',
  'growth',
  'fringe',
  'coast',
  'climbs',
  'alignment',
  'express',
  'shires',
  'shire-junctions',
  'shire-approaches',
  'shire-paths',
  'network',
  'countryside',
  'weathering',
  'foothills',
  'grade',
  'pass-grade',
  'road-verge',
  'country-names',
  'politics',
  'topology',
  'landmarks',
  'circle-layout',
  'circle-streets',
  'town-circles',
  'harbour-blocks',
  'harbour-access',
  'city',
  'addresses',
  'commerce',
  'architecture',
  'roof-details',
  'roof-life',
  'masonry',
  'courts',
  'entrance',
  'rain',
  'fabric',
  'districts',
  'dwellings',
  'installation',
  'stair-concepts',
  'hillside-home',
  'shire-church',
  'shire-gardens',
  'parcels',
  'blocks',
  'display',
  'country',
  'holding-trails',
  'outskirts',
  'university',
  'port',
  'metro',
  'railway-survey',
  'underworld',
  'interchange',
  'active-streets',
  'detail',
  'rail-platforms',
  'shire-survey',
  'search',
  'boarding',
  'aviation',
  'airstrips',
  'terminal-roundabout',
  'commercial',
  'facilities',
  'wilderness',
  'world-depth/seed',
  'world',
  'saves',
  'export',
  'traffic-rules',
  'street-parking',
  'traffic-network',
  'street-demand',
  'street-archive',
  'street-clearance',
  'street-life',
  'travel-modes',
  'roadbook',
  'path',
  'indoor',
  'journey',
  'cycle-parking',
  'passenger-services',
  'routing'
];
// A native import can work in tests while its module is absent from both
// offline clients. Check dependencies before stripping the import lines.
for (const name of [...coreFiles, 'render']) {
  const js = read('src/' + name + '.js');
  for (const [, file] of js.matchAll(/^import\s+(?:[^;'"]*?from\s+)?['"]\.\/([^'"]+)\.js['"]/gm)) {
    if (!coreFiles.includes(file) && !(name === 'render' && file === 'style'))
      throw new Error('Missing offline dependency ' + file + '.js imported by ' + name + '.js');
  }
}
const core = coreFiles
  .map(n => code('src/' + n + '.js'))
  .concat(code('app/frame-data.js'))
  .join('\n');
const engine = vendor + '\n;\n' + core;
const render = code('src/style.js') + '\nconst C=colors;\n' + code('src/render.js');
const workerApp = read('app/worker.js');
const viewerApp = code('app/view-link.js') + '\n' + code('app/soundings.js') + '\n' + code('app/field-survey.js') + '\n' + code('app/trail-pack.js') + '\n' + [
  'architecture',
  'shire-panel',
  'section',
  'interchange-panel',
  'geomorphology',
  'karst-panel',
  'waterfall-panel',
  'canyon-panel',
  'waterscape-panel',
  'delta-panel',
  'infrastructure-panel',
  'utility-panel',
  'heritage-panel',
  'isle-panel',
  'river',
  'survey',
  'aviation-panel',
  'street-panel',
  'recovery',
  'navigation',
  'embedded',
  'world-files',
  'viewer'
]
  .map(n => read('app/' + n + '.js'))
  .join('\n');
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
const viewerTemplate = read('app/shell.html').replace(
  '<!--NOTICES-->',
  () => noticeMarkup(atlasNotices(base))
);
// The viewer and its workers use the same engine. Keep one copy in the
// document script so a saved HTML world remains fully self-contained.
const engineMark = '/* Elsewhere shared engine */';
const workerSource = 'viewerScript.split(' + JSON.stringify(engineMark) + ', 2)[1]+' +
  JSON.stringify('\n' + workerApp);
const bundle =
  '(()=>{\n' +
  'const viewerTemplate=' +
  JSON.stringify(viewerTemplate).replaceAll('<', '\\u003c') +
  ';\n' +
  'const viewerScript=document.currentScript.textContent, viewerStyle=document.querySelector("style").textContent;\n' +
  engineMark + engine + engineMark +
  '\n' +
  render +
  '\nglobalThis.Elsewhere={' +
  api +
  '};\n' +
  'const workerSource=' +
  workerSource +
  ';\n' +
  viewerApp +
  '\n})();';
const script = bundle.replaceAll('</script>', '<\\/script>');
new Script(script);
new Script(worker);
// Fail the build on a delimiter collision or escaping change before it can
// silently produce a different worker in a reopened file or embedded atlas.
if (new Script(workerSource).runInNewContext({ viewerScript: script }) !== worker)
  throw Error('The standalone page could not reconstruct its exact worker source.');
let css = read('app/theme.css');
for (const name of ['noto-sans', 'noto-ext', 'noto-cyr', 'noto-ar', 'noto-hi', 'noto-bn', 'noto-jp', 'noto-sc'])
  css = css.replace(
    '@' + name + '@',
    'data:font/woff2;base64,' + readFileSync(join(base, 'vendor/' + name + '.woff2')).toString('base64')
  );
const page = viewerTemplate
  .replace('/*CSS*/', () => css)
  .replace('/*APP*/', () => script);
writeFileSync(join(base, 'Elsewhere.html'), page);
const details = atlasDetails(base, publicAPI.GENERATOR_ID, publicAPI.SAVE_SCHEMA);
recordArtifact(base, 'atlas-manifest.json', details, page);
console.log('Elsewhere.html ·', Math.ceil(Buffer.byteLength(page) / 1024), 'KiB · no network dependencies');
