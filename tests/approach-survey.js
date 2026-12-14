import assert from 'node:assert/strict';
import { pathfind, roadGraph } from '../src/index.js';
import { centerBox, dist, segDist2 } from '../src/math.js';
import { transport } from '../src/network.js';

// Keep the pre-existing digest of the survey lines. Physical roads now
// stop short of their original junction and reach it by a slower link.
export function surveyEnds(w, f) {
  return [0, f.p.length - 1].map(i => {
    const anchor = f.terminal?.[i],
      end = f.p[i];
    if (!anchor) return end;
    const q = f.p[i ? i - 1 : 1];
    assert.ok(dist(anchor, end) <= 230 && segDist2(end, anchor, q) < 1e-6, f.id);
    const links = transport(w, centerBox(anchor, 350), 0, false).filter(
      g => g.tags.highway && Object.values(g.terminal || {}).some(p => dist(p, anchor) < 0.01)
    );
    assert.ok(
      links.some(g => g.tags.highway === 'primary'),
      f.id
    );
    assert.ok(
      links.some(g => g.tags.highway === 'motorway'),
      f.id
    );
    const g = roadGraph(transport(w, centerBox(anchor, 350), 0, false));
    for (const other of links) {
      if (other.id === f.id) continue;
      const p = other.p[Object.keys(other.terminal).find(i => dist(other.terminal[i], anchor) < 0.01)];
      for (const [a, b] of [
        [p, end],
        [end, p]
      ]) {
        const trip = pathfind(g, a, b, { maxSnap: 0.05 });
        assert.ok(trip && trip.metres < 750, f.id);
      }
    }
    return anchor;
  });
}
