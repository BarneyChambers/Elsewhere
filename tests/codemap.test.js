import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMap, scanMap, checkMaps } from '../tools/codemap.mjs';

test('every atlas source, test, tool and supporting path has a home in the code map', () => {
  const { repo, groups, files, trails, external } = scanMap();
  assert.equal(repo, 'atlas');
  assert.equal(groups[files.find(f => f.path === 'src/world.js').group].title, 'World and geometry');
  assert.equal(files.find(f => f.path === 'docs/reviews/catalog.js').kind, 'Tools');
  assert.ok(trails.some(t => t.steps.includes('atlas/src/world.js') && t.steps.includes('game/src/ground.js')));
  assert.ok(external.includes('CODEMAP.md'));
});

test('a folder covers evidence but cannot hide unlisted code, a duplicate or a broken link', () => {
  const doc =
    '## File guide\n\n### Art\n\nView the charts.\n\n- **Assets** [images](art/)\n- **Tools** [draw](art/draw.js)';
  const paths = ['art/draw.js', 'art/fig.png'];
  assert.deepEqual(
    parseMap(doc, paths).files.map(f => f.kind),
    ['Tools', 'Assets']
  );
  assert.throws(() => parseMap(doc, [...paths, 'art/extra.js']), /Unmapped file art\/extra.js/);
  assert.throws(() => parseMap(doc + ' [again](art/draw.js)', paths), /listed twice/);
  assert.throws(() => parseMap(doc, [paths[1]]), /Missing link art\/draw.js/);
  assert.throws(() => parseMap('[lost](#changed)\n' + doc, paths), /Unknown section/);
  const atlas = parseMap(doc, paths);
  assert.throws(
    () => checkMaps(atlas, { repo: 'game', external: ['art/lost.js'], files: [] }),
    /Broken game links/
  );
});
