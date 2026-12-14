import assert from 'node:assert/strict';
import test from 'node:test';
import { World, roadGraph } from '../src/index.js';
import { centerBox, dot, inside, sub, unit } from '../src/math.js';

function junctionsFor(seed) {
  const w = new World(seed),
    box = centerBox([0, -165], 800);
  const roads = w
    .query(centerBox([0, -165], 1100), 14, { roadsOnly: true })
    .filter(f =>
      /^(motorway|primary|secondary|trunk|tertiary)(_link)?$|^(unclassified|residential|living_street)$/.test(
        f.tags.highway
      )
    );
  const byId = new Map(roads.map(f => [f.id, f]));
  const { edges, nodes } = roadGraph(roads),
    arms = nodes.map(() => new Map());
  for (const { a, b, way } of edges) {
    arms[a].set(b, way);
    arms[b].set(a, way);
  }
  let ends = 0,
    junctions = 0,
    crossings = 0,
    joined = 0;
  for (const { id, p } of nodes) {
    if (!inside(p, box)) continue;
    const a = arms[id];
    if (a.size === 1) ends++;
    if (a.size < 3) continue;
    junctions++;
    if (a.size < 4) continue;
    crossings++;
    // An aligned cut joins a pair of named side streets on one parent.
    // Exclude incidental crossings of two existing arterials.
    const ways = new Set(a.values());
    if (a.size !== 4 || ways.size !== 3 || ![...ways].every(k => byId.get(k).layout === 'historic')) continue;
    joined++;
    const directions = Array.from(a.keys(), k => unit(sub(nodes[k].p, p)));
    for (const [i, u] of directions.entries())
      for (const v of directions.slice(i + 1)) assert.ok(dot(u, v) < 0.85, 'overlapping arms at ' + p);
  }
  return { ends, junctions, crossings, joined };
}
test('historic wards gain genuine cross streets while keeping staggered lanes and dead ends', () => {
  for (const [seed, priorEnds] of [
    ['Survey-efc5be6e', 32],
    ['Caldera', 13]
  ]) {
    const { ends, junctions, crossings, joined } = junctionsFor(seed);
    assert.ok(crossings / junctions > 0.075 && crossings / junctions < 0.19);
    assert.ok(joined >= 8 && ends <= priorEnds && ends > 0);
  }
});
test('an aligned lattice keeps its own street pattern', () => {
  assert.deepEqual(junctionsFor('Wintersea'), { ends: 0, junctions: 129, crossings: 61, joined: 0 });
});
