// A tour is an index into the generated world. It never reserves or clears
// land. Screen a large area cheaply, then consult the real settlement and
// transport plans, including plans originating outside the frame.
import { bounds, centerBox, dist2, gridHash, hits, pad, roll } from './math.js';
import { climatePoint, summits } from './relief.js';
import { habitatAt, highlandIsolation } from './habitat.js';
import { continentalField } from './geography.js';
import { findSites, transport } from './network.js';
import { facilitiesIn } from './facilities.js';

function mountainSamples(w, p, dx, dy) {
  let wood = 0,
    rock = 0,
    snow = 0,
    water = 0,
    isolation = 0,
    lo = Infinity,
    hi = 0;
  for (let j = -2; j <= 2; j++)
    for (let i = -4; i <= 4; i++) {
      const x = p[0] + (dx * i) / 4,
        y = p[1] + (dy * j) / 2;
      if (continentalField(w, x, y) < 0) {
        water++;
        continue;
      }
      const a = habitatAt(w, x, y);
      if (a.natural === 'wood') wood++;
      if (a.natural === 'bare_rock' || a.natural === 'scree') rock++;
      if (a.natural === 'glacier') snow++;
      lo = Math.min(lo, a.height);
      hi = Math.max(hi, a.height);
      isolation += a.isolation;
    }
  return { wood, rock, snow, water, relief: Math.round(hi - lo), isolation };
}
function wildernessCandidates(w, pass) {
  const candidates = [];
  const count = 34400;
  for (let n = pass * count; n < (pass + 1) * count; n++) {
    const s = gridHash(w.s + 21742, n, 77);
    const p = [Math.round((roll(s, 4) - 0.5) * 46000000), Math.round((roll(s, 19) - 0.5) * 46000000)];
    const a = climatePoint(w, ...p, {});
    if (a.heat < 0.068 || highlandIsolation(w, ...p, a) < 0.73 || continentalField(w, ...p) < 0.06) continue;
    const { wood, rock, snow, water, relief, isolation } = mountainSamples(w, p, 24400, 12800);
    if (water > 3 || wood < 5 || relief < 420) continue;
    const score =
      isolation + Math.min(wood, 26) * 0.42 + Math.min(rock + snow, 13) * 0.61 + Math.min(2000, relief) / 220;
    candidates.push({ p, score });
  }
  return candidates.sort((a, b) => b.score - a.score);
}

// Screen a halo of the same towns and regional routes used at street zoom.
// A city can extend much farther into the frame than a village. Check the
// individual segments of long roads, since many arc around a valley.
function crossesView(ways, screen) {
  return ways.some(f => hits(f.box, screen) && f.p.some((q, i) => i && hits(bounds([f.p[i - 1], q]), screen)));
}
const frames = [
  [39000, 17000],
  [25200, 12800],
  [16400, 9000],
  [10700, 6500]
];
export function wildernessDestinations(w) {
  // Some seeds have a high share of coast, ice or inhabited valleys.
  // Extend the search only after a whole draw fails. Keep earlier picks.
  for (let pass = 0; pass < 4; pass++) {
    const tours = forestSurvey(w, pass);
    if (tours.length) return tours;
  }
  return [];
}
function forestSurvey(w, pass) {
  const tours = [];
  // A bounded global sample with no dependence on the current camera. Try
  // the widest frame first. Never fabricate a clearing when the sample is busy.
  let surveys = 0;
  for (const { p } of wildernessCandidates(w, pass).slice(0, 120)) {
    if (tours.some(t => dist2(p, t.p) < 160000 ** 2)) continue;
    const inner = centerBox(p, 11700, 7400);
    const cities = findSites(w, centerBox(p, 75000, 53000), 0);
    if (cities.some(f => dist2(f.p, p) < (f.metro ? 51000 : 36000) ** 2)) continue;
    if (findSites(w, inner, 1).length || findSites(w, inner).length) continue;

    const fringe = [...cities, ...findSites(w, centerBox(p, 43200, 21200)).filter(t => t.t > 0)].map(t =>
      centerBox(t.p, t.extent || t.r * 1.6)
    );
    if (fringe.some(box => hits(box, inner))) continue;
    const [peak] = summits(w, centerBox(p, 9500, 5600), 12)
      .filter(f => f.tags.name)
      .sort((a, b) => Number(b.tags.ele) - Number(a.tags.ele));
    if (!peak || tours.some(t => t.name === peak.tags.name)) continue;
    let roads;
    for (const [dx, dy] of frames) {
      const b = centerBox(p, dx, dy),
        screen = pad(b, 850);
      if (fringe.some(box => hits(box, screen))) continue;
      const { wood, rock, snow, relief, water } = mountainSamples(w, p, dx, dy);
      if (wood < 5 || relief < 400 || water > 4 || facilitiesIn(w, screen).length) continue;
      if (!roads) {
        surveys++;
        roads = transport(w, screen);
      }
      if (crossesView(roads, screen)) continue;
      const landscape = snow > 5 ? 'Ice and forest' : rock > 4 ? 'Rock and forest' : 'Upland forest';
      tours.push({
        p,
        bounds: b,
        name: peak.tags.name,
        peakId: peak.id,
        peak: peak.p[0].slice(),
        elevation: Number(peak.tags.ele),
        landscape
      });
      break;
    }
    if (tours.length >= 3 || surveys >= (tours.length ? 6 : 12)) break;
  }
  return tours.sort((a, b) => b.bounds[2] - b.bounds[0] - (a.bounds[2] - a.bounds[0]));
}
