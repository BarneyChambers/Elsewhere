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
  const ideas = trails.filter(t => t.topic);
  assert.deepEqual(
    ideas.map(t => t.number),
    Array.from({ length: 100 }, (_, i) => i + 1)
  );
  assert.equal(new Set(ideas.map(t => t.topic)).size, 10);
  assert.equal(ideas.filter(t => t.status === 'Visit').length, 100);
  const isles = ideas.filter(t => t.steps.includes('atlas/tests/isles.test.js'));
  assert.equal(isles.length, 64);
  assert.equal(new Set(isles.map(t => t.card)).size, 64);
  for (const route of isles) {
    assert.equal(route.steps.length, 6);
    assert(route.steps.includes('game/tests/isles.test.mjs') || route.steps.includes('game/tests/island-transit.test.mjs'));
  }
  assert.deepEqual(
    ideas.filter(t => t.steps.includes('atlas/src/waterscapes.js')).map(t => t.number),
    [12, 13, 14, 15, 16, 18, 19, 20]
  );
  const utilities = ideas.filter(t => t.steps.includes('atlas/src/utilities.js'));
  assert.deepEqual(utilities.map(t => t.number), [71, 72, 73, 74, 76, 77, 78, 79, 80, 87]);
  for (const route of utilities) {
    assert.equal(route.status, 'Visit');
    assert.ok(route.steps.includes('game/src/utilities.js'));
  }
  assert.equal(ideas[1].card, 'Inside the narrows');
  assert.equal(ideas[2].card, 'Above the Banyu Raya');
  assert.equal(ideas[0].card, 'Granite staircase');
  assert.equal(ideas[91].card, 'Waterbus W1');
  assert.ok(ideas[97].steps.includes('game/src/ghost.js'));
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
