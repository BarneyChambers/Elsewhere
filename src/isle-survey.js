import {
  add, bounds, centerBox, clamp, contains, dist, eachCell, feature, hash, inside, mix, nearest,
  normal, pad, random, rectangle, segDist2, TAU, unit, sub
} from './math.js';

// Island plans use east, south and altitude in metres. Horizontal geometry
// remains in the local frame until insertion, including all survey breaks.
// Objects sent to workers are plain feature records. Samplers never travel.
export function isleEase(t) {
  t = clamp(t);
  return t * t * (3 - 2 * t);
}
export function isleOval(x, z, w, d, n = 48, ripple = 0, phase = 0) {
  return Array.from({ length: n }, (_, i) => {
    const t = TAU * i / n, r = 1 + ripple * (Math.sin(t * 3 + phase) + 0.43 * Math.cos(t * 7));
    return [x + w * Math.cos(t) * r, z + d * Math.sin(t) * r];
  });
}
export function isleRect(x, z, w, d) {
  return rectangle([x, z], [1, 0], w, d);
}
export function isleRibbon(ps, widths) {
  const banks = [-1, 1].map(sign => ps.map((p, i) => {
    const a = ps[Math.max(0, i - 1)], b = ps[Math.min(ps.length - 1, i + 1)];
    return add(p, normal(unit(sub(b, a))), sign * widths[i] / 2);
  }));
  return banks[0].concat(banks[1].reverse());
}
export class IsleSurvey {
  constructor(seed, origin, key, name, rx, rz, biome, cover) {
    this.id = 'isles/' + key;
    this.name = name;
    this.o = origin;
    this.r = random(hash(this.id, seed));
    this.phase = this.r(0, TAU);
    this.rx = rx;
    this.rz = rz;
    this.box = centerBox(origin, rx * 1.24 + 84, rz * 1.24 + 84);
    this.biome = biome;
    this.cover = cover;
    this.features = [];
    this.stops = [];
    this.cells = new Map();
    this.lift = 1;
    this.point('name', 'island', [0, 0], { place: 'island', name }, {}, 8);
  }
  at([x, z]) {
    return [this.o[0] + x, this.o[1] + z];
  }
  // Leeward coves are repeated at several wavelengths. A planted terrace
  // can be level even though the shore below it changes for every seed.
  coast(x, z) {
    const u = x / this.rx, v = z / this.rz, t = Math.atan2(v, u), a = this.phase;
    return (1 - Math.hypot(u, v) + .09 * Math.sin(3 * t + a) + .053 * Math.cos(7 * t - a)
      + .022 * Math.sin(15 * t + a) + .009 * Math.cos(31 * t)) * Math.min(this.rx, this.rz);
  }
  relief(x, z, margin) {
    return { h: 4 + Math.min(24, margin * .08) };
  }
  // Index cuts and fills in local 32 m cells. The same record determines
  // the plan boundary, habitat, profile, splash mask and playable surface.
  modify(box, change) {
    eachCell(box, 32, (i, j) => {
      const key = i + j * 1024;
      if (!this.cells.has(key)) this.cells.set(key, []);
      this.cells.get(key).push(change);
    });
  }
  sample(x, z) {
    const margin = this.coast(x, z);
    const t = this.relief(x, z, margin);
    t.margin = margin;
    t.biome ??= this.biome;
    t.cover ??= this.cover;
    if (margin <= 0) {
      t.h = 0;
      t.biome = 'ocean';
      t.cover = 'water';
      t.water = 'sea';
      t.depth = Math.min(95, .35 - margin * .24);
    } else {
      const beach = this.beach ?? 40;
      if (margin < beach) {
        t.h *= isleEase(margin / beach);
        if (margin < beach * .22 && !t.water && t.cover === 'grassland') t.cover = 'sand';
      }
    }
    const edits = this.cells.get(Math.floor(x / 32) + Math.floor(z / 32) * 1024);
    if (edits) for (const edit of edits) edit(x, z, t);
    t.island = this.name;
    return t;
  }
  add(id, kind, role, ps, tags, data = {}, detail = 14) {
    const { y, ...options } = data;
    const points = ps.map(p => this.at(p));
    const f = feature(this.id + '/' + id, kind, points, tags, {
      isle: { site: this.id, number: this.number, role, ...options }, detail
    });
    if (y != null) {
      if (Array.isArray(y)) {
        if (y.length !== ps.length || !y.every(Number.isFinite)) throw Error('Invalid profile ' + id);
        f.structure = { path: points, heights: y, start: y[0], end: y.at(-1) };
      } else f.structure = { start: y };
      if (tags.highway && kind === 'line') {
        // Distinct layers can share a plan vertex. The actual altitude at
        // a junction is used by levelAt, including the ends of stairs.
        f.stratum = { level: Number(tags.layer || 0) };
      }
    }
    this.features.push(f);
    return f;
  }
  point(id, role, p, tags, data, detail) {
    return this.add(id, 'point', role, [p], tags, data, detail);
  }
  area(id, role, ps, tags, data, detail) {
    return this.add(id, 'area', role, ps, tags, data, detail);
  }
  line(id, role, ps, tags, data, detail) {
    return this.add(id, 'line', role, ps, tags, data, detail);
  }
  visit(number, slug, title, p, target, description, hint, z = 17, options = {}) {
    this.number = number;
    const focus = this.at(target);
    const f = this.point('visit/' + slug, 'visit', p, { tourism: 'viewpoint', name: title },
      { slug, focus, description, hint, ...options }, 12);
    this.stops.push({ feature: f, p: f.p[0], z, name: title, description, group: this.name, icon: 'terrain' });
    return f;
  }
  zone(id, role, ps, tags, values, data = {}, detail = 12) {
    const box = bounds(ps);
    this.modify(box, (x, z, t) => {
      if (inside([x, z], box) && contains([x, z], ps)) {
        Object.assign(t, values);
        if (values.water) t.cover = 'water';
      }
    });
    return this.area(id, role, ps, tags, data, detail);
  }
  // Blend the apron outside a platform. Do not flatten the ground under
  // suspended floors, open bridges or the roof of an underground street.
  pad(x, z, w, d, y, feather = 5, cover) {
    this.modify(centerBox([x, z], w / 2 + feather, d / 2 + feather), (a, b, t) => {
      const r = Math.max(Math.abs(a - x) - w / 2, Math.abs(b - z) - d / 2);
      if (r > feather) return;
      t.h = mix(y, t.h, isleEase(r / feather));
      if (r <= 0 && cover) t.cover = cover;
    });
  }
  cut(ps, y, radius, feather = 3, material) {
    // Grade once using the closest segment. Sequential cuts would let
    // the feather of the next bend raise the middle of the previous one.
    const reach = radius + feather;
    this.modify(pad(bounds(ps), reach), (x, z, t) => {
      let best = reach * reach, index = 0;
      const p = [x, z];
      for (let i = 1; i < ps.length; i++) {
        const d = segDist2(p, ps[i - 1], ps[i]);
        if (d < best) { index = i; best = d; }
      }
      if (!index) return;
      const r = Math.sqrt(best), a = ps[index - 1], b = ps[index];
      const h = Array.isArray(y) ? mix(y[index - 1], y[index],
        dist(a, nearest(p, a, b)) / (dist(a, b) || 1)) : y;
      t.h = mix(h, t.h, isleEase((r - radius) / feather));
      if (r <= radius && material) {
        Object.assign(t, material);
        if (material.channel) t.bankDistance = r - radius;
      }
    });
  }
  route(id, name, ps, y, width = 3, opts = {}) {
    const { highway = 'footway', layer = 0, cut = false, role = 'path', tags, ...rest } = opts;
    if (cut) this.cut(ps, y, width / 2 + .5, cut === true ? 4 : cut);
    return this.line(id, role, ps, {
      highway, width: String(width), name, ...(layer && { layer: String(layer) }),
      ...(layer > 0 && { bridge: 'yes' }), ...(layer < 0 && { tunnel: 'yes' }), ...tags
    }, { y, width, ...rest }, highway === 'footway' || highway === 'steps' ? 15 : 12);
  }
  street(id, name, ps, y, width = 7, opts = {}) {
    return this.route(id, name, ps, y, width, { highway: 'residential', role: 'road', ...opts });
  }
  stair(id, name, ps, y, width = 3, opts = {}) {
    return this.route(id, name, ps, y, width, { highway: 'steps', role: 'stairs', rail: true, ...opts });
  }
  channel(id, name, ps, y, width, extra = {}) {
    if (!extra.covered) this.cut(ps, y, width / 2, extra.bank ?? 1.6,
      { cover: 'water', water: 'stream', depth: extra.depth || .85, channel: this.id + '/' + id });
    return this.line(id, 'channel', ps, { waterway: extra.waterway || 'stream', width: String(width), name,
      ...(extra.covered && { tunnel: 'culvert', layer: '-1' }) }, { width, y, ...extra }, 13);
  }
  deck(id, name, x, z, w, d, y, extra = {}) {
    if (extra.lid) {
      const box = centerBox([x, z], w / 2, d / 2);
      this.modify(box, (a, b, t) => {
        if (!inside([a, b], box)) return;
        t.excavation ??= t.h;
        t.h = y;
        t.cover = 'paving';
      });
    }
    return this.area(id, 'deck', isleRect(x, z, w, d), { 'area:highway': 'pedestrian', name,
      surface: extra.timber ? 'wood' : 'paving_stones', ...(extra.layer && { layer: String(extra.layer) }) },
    { y, ...extra }, 14);
  }
  wall(id, ps, y, height, extra = {}) {
    return this.line(id, 'wall', ps, { barrier: extra.barrier || 'retaining_wall', height: String(height) },
      { y, height, ...extra }, 15);
  }
  // A hall has an explicit open threshold in an edge, never a decorative
  // door on a solid extrusion. Edge order is north, east, south, west.
  hall(id, name, x, z, w, d, y, h, options = {}) {
    const { building = 'house', doors = [2], tags = {}, ...rest } = options;
    const ps = isleRect(x, z, w, d);
    const f = this.area(id, 'hall', ps, { building, name, height: String(h), ...tags },
      { y, height: h, doors, ...rest }, 14);
    for (const edge of doors) {
      const a = ps[edge], b = ps[(edge + 1) % 4];
      const p = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const e = this.point(id + '/door' + edge, 'door', p, { entrance: 'yes', name },
        { y, building: f.id, edge }, 17);
      e.entranceFor = f.id;
    }
    return f;
  }
  // An apron with a surveyed approach. The driver can pull out into the
  // carriageway without having to cross a barrier or start in a lane.
  parking(id, x, z, y, u, trail = false) {
    this.pad(x, z, u[0] ? 12 : 7, u[0] ? 7 : 12, y, 4, 'gravel');
    this.prop('parking/' + id, 'parking', [x, z], y, { u, trail },
      { amenity: 'parking', parking: 'layby', capacity: '1', name: 'Lay-by' });
  }
  prop(id, role, p, y, data = {}, tags = {}) {
    return this.point(id, role, p, tags, { y, ...data }, 16);
  }
}
