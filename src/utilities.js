// A rural service spine connects ten separate leases. Survey each plot in
// local metres so either bank can face the road without mirroring a plant.
import {
  add,
  sub,
  normal,
  dot,
  dir,
  dist,
  unit,
  centerBox,
  rectangle,
  segDist2,
  nearest,
  polygon,
  bounds,
  hits,
  inside,
  pad,
  eachCell,
  contains,
  mix,
  clamp,
  gridHash,
  roll,
  TAU
} from './math.js';
import { heritagePlan } from './heritage.js';
import { transport, findSites } from './network.js';
import { rivers } from './drainage.js';
import { facilitiesIn } from './facilities.js';
import { damsIn } from './hydropower.js';
import { ghostTownsIn } from './ghost.js';
import { karstIn } from './karst.js';
import { canyonIn } from './canyons.js';
import { climatePoint } from './relief.js';
import { planPowerYard } from './power-yard.js';
import { planWaterYard } from './water-yard.js';
import { planServiceYard } from './service-yard.js';

const utilityRows = [
  ['wind', 'pylons', 'grid', 'solar', 'radio'],
  ['water', 'sewage', 'heat', 'glass', 'waste']
];

export function surveyUtilities(site) {
  const { id, c, u, v, h, seed, junction, lane } = site;
  const at = (x, y) => add(add(c, u, x), v, y);
  const spine = heritagePlan(site, 'yard', { id, h, u, v, centre: c, type: 'road' });
  const axis = [-300, -150, 0, 150, 300];
  site.street = spine.path(
    'spine',
    'road',
    [junction, at(-380, 0), ...axis.map(x => at(x, 0)), at(364, 0)],
    { highway: 'service', name: 'Utilities Way', width: '8', surface: 'asphalt' },
    [lane, h, ...axis.map(() => h), h],
    12
  );
  site.plots = [];
  for (const [row, codes] of utilityRows.entries()) {
    const axis = row ? u.map(x => -x) : u;
    for (const [index, code] of codes.entries()) {
      const centre = at((index - 2) * (row ? -150 : 150), row ? 90 : -90);
      const plot = {
        code,
        id: id + '/' + code,
        c: centre,
        u: axis,
        v: normal(axis),
        h,
        seed: gridHash(seed, index, row)
      };
      const plan = heritagePlan(plot, 'yard', { code, id, u: axis, v: plot.v, h });
      const points = ps => ps.map(([x, y]) => plan.at(x, y));
      function asset(key, type, x, y, w, d, tags, extra = {}) {
        const centre = plan.at(x, y);
        const data = { type, key, centre, w, d, ...extra };
        if (!w && !extra.radius) return plan.pin(key, type, centre, tags, h, 15, data);
        const ring = extra.radius
          ? Array.from({ length: 24 }, (_, i) => add(centre, dir((i * TAU) / 24), extra.radius))
          : plan.shape(x, y, w, d);
        return plan.plot(key, type, ring, tags, h, 14, data);
      }
      function link(key, type, ps, tags, extra = {}) {
        const chain = points(ps);
        const mid = Math.floor(chain.length / 2);
        const centre = chain.length % 2 ? chain[mid] : add(chain[mid], sub(chain[mid - 1], chain[mid]), 0.5);
        return plan.path(key, type, chain, tags, h, 14, { key, type, centre, ...extra });
      }
      function road(key, ps, tags = {}) {
        return link(key, 'road', ps, { highway: 'service', surface: 'asphalt', width: '5', ...tags });
      }
      function finish({ name, tags, description, facts, start, look, pitch = 0 }) {
        const lot = plan.plot(
          'lot',
          'lot',
          plan.shape(0, 0, 144, 156),
          { landuse: 'industrial', ...tags, name },
          h,
          12,
          { type: 'lot', key: 'lot', centre, start: plan.at(...start) }
        );
        Object.assign(plot, {
          lot,
          name,
          facts,
          description,
          start: plan.at(...start),
          look: plan.at(...look),
          pitch
        });
      }
      const build = index === 4 ? planServiceYard : row ? planWaterYard : planPowerYard;
      build({ ...plot, at: plan.at, asset, link, road, finish });
      site.plots.push(plot);
      site.parts.push(plot.lot, ...plot.parts.filter(f => f !== plot.lot));
      site.links.push(...plot.links);
    }
  }
  site.claim = polygon(
    id + '/claim',
    [
      at(-379, -174),
      at(379, -174),
      at(379, 174),
      at(-379, 174),
      at(-379, 9),
      at(-518, 9),
      at(-518, -9),
      at(-379, -9)
    ],
    {}
  );
  site.box = pad(bounds([...site.claim.p, junction]), 64);
  return site;
}

export function utilityDestinations(site) {
  return (
    site?.plots.map(a => ({
      feature: a.lot,
      p: a.start,
      name: a.name,
      description: a.description,
      group: 'Utilities Way',
      z: 16.2,
      icon: 'building'
    })) || []
  );
}

// Reject most cells before searching roads. The anchor halo fits entirely
// inside its cell, even when the road lies at the outer edge of the search.
const utilitySpacing = 42000;
function utilityCell(w, i, j) {
  if (w._utilityCell?.i === i && w._utilityCell.j === j) return w._utilityCell;
  return (w._utilityCell = w.utilities.get(i + '/' + j, () => {
    const seed = gridHash(w.s + 963517, i, j);
    if (roll(seed) > 0.54) return { i, j };
    const p = [i, j].map((k, a) => (k + 0.22 + 0.56 * roll(seed, 711 + a)) * utilitySpacing);
    return { i, j, p, seed, box: centerBox(p, 4150) };
  }));
}

function utilitySurvey(w, cell) {
  if (cell.site !== undefined) return cell.site;
  const { p, seed, i, j } = cell;
  if (!p || climatePoint(w, ...p, {}).height < 35) return (cell.site = null);
  const ways = transport(w, centerBox(p, 4250));
  const choices = [];
  for (const road of ways) {
    if (!['secondary', 'primary', 'tertiary', 'unclassified'].includes(road.tags.highway)) continue;
    if (road.tags.bridge || road.tags.tunnel || road.works) continue;
    for (let k = 1; k < road.p.length; k++) {
      const a = road.p[k - 1],
        b = road.p[k],
        len = dist(a, b);
      if (len < 40) continue;
      const dir = unit(sub(b, a)),
        junction = add(a, dir, clamp(dist(a, nearest(p, a, b)), 15, len - 15));
      const d = dist(junction, p);
      if (d < 2900) choices.push({ road, junction, dir, d });
    }
  }
  if (!choices.length) return (cell.site = null);
  const towns = [...findSites(w, centerBox(p, 10600)), ...findSites(w, centerBox(p, 48000), 0)];
  choices.sort((a, b) => a.d - b.d);
  for (const { road, junction, dir } of choices.slice(0, 24)) {
    if (ways.some(f => f !== road && f.p.some((q, k) => k && segDist2(junction, q, f.p[k - 1]) < 90 ** 2)))
      continue;
    for (const sign of [1, -1]) {
      const u = normal(dir).map(a => a * sign),
        v = normal(u),
        c = add(junction, u, 518);
      if (towns.some(t => dist(c, t.p) < (t.extent ?? t.r) + 1500)) continue;
      if (ways.some(f => f.p.some((q, k) => k && segDist2(c, q, f.p[k - 1]) < 452 ** 2))) continue;
      const box = centerBox(c, 550);
      const base = climatePoint(w, ...c, {}).height;
      if (base < 28 || base > 1750 || Math.abs(climatePoint(w, ...junction, {}).height - base) > 12) continue;
      if (
        karstIn(w, box).length ||
        w.formationsIn?.(box).length ||
        canyonIn(w, box).length ||
        damsIn(w, box).length ||
        ghostTownsIn(w, box).length ||
        facilitiesIn(w, box).length
      )
        continue;
      if (
        rivers(w, box, 16).some(
          f =>
            (f.kind === 'area' && contains(c, f.p)) ||
            f.p.some((q, k) => k && segDist2(c, q, f.p[k - 1]) < (544 + (f.width || 14) / 2) ** 2)
        )
      )
        continue;
      const h = w.grade.sitingHeight(...c),
        lane = w.grade.sitingHeight(...junction);
      if (Math.abs(h - lane) > 8) continue;
      function dry(x, y) {
        const t = w.terrainAt(...add(add(c, u, x), v, y));
        return (
          !t.ocean && !t.tidal && !t.delta && !t.water && t.biome !== 'pond' && Math.abs(t.elevation - h) < 14
        );
      }
      let ok = dry(-455, 0) && dry(-518, 0);
      for (let x = -380; ok && x <= 380; x += 38) for (let y = -180; ok && y <= 180; y += 45) ok = dry(x, y);
      if (ok)
        return (cell.site = surveyUtilities({
          id: 'utilities/' + i + '/' + j,
          seed,
          c,
          u,
          v,
          h,
          lane,
          junction,
          road: road.id,
          roadName: road.tags.name || road.tags.ref || 'County road'
        }));
    }
  }
  return (cell.site = null);
}

export function utilitiesIn(w, box) {
  const out = [];
  if (!w.utilities) return out;
  eachCell(box, utilitySpacing, (i, j) => {
    const cell = utilityCell(w, i, j);
    if (!cell.box || !hits(cell.box, box)) return;
    const s = utilitySurvey(w, cell);
    if (s && hits(s.box, box)) out.push(s);
  });
  return out;
}

export function utilityAt(w, x, y) {
  if (!w.utilities) return null;
  const cell = utilityCell(w, Math.floor(x / utilitySpacing), Math.floor(y / utilitySpacing));
  if (!cell.box || !inside([x, y], cell.box)) return null;
  const s = utilitySurvey(w, cell);
  return s && inside([x, y], s.box) ? s : null;
}

export function primaryUtilities(w) {
  for (let n = 1; n <= 20; n++)
    for (let i = -n; i < n; i++)
      for (let j = -n; j < n; j++) {
        if (i !== -n && j !== -n && i !== n - 1 && j !== n - 1) continue;
        const s = utilitySurvey(w, utilityCell(w, i, j));
        if (s) return s;
      }
  return null;
}

// The plateau and ramp meet the native roadside at the existing junction.
// Preserve natural elevations outside the lease and its shoulder.
export function utilityGrade(site, x, y, base) {
  const p = [x - site.c[0], y - site.c[1]],
    a = dot(p, site.u),
    b = Math.abs(dot(p, site.v));
  const fade = d => {
    const t = clamp(d);
    return t * t * (3 - 2 * t);
  };
  let ground = mix(site.h, base, fade(Math.max(Math.abs(a) - 380, b - 176) / 54));
  if (a < -380 && b < 24) {
    const ramp = mix(site.h, site.lane, clamp((-380 - a) / 138));
    ground = mix(ground, ramp, (1 - fade((b - 6) / 18)) * (1 - fade((-503 - a) / 15)));
  }
  return ground;
}
