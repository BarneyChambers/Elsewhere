import { add, dist, lerp, mix, normal, sub, unit } from './math.js';

// Survey the floor of the car. Track, overhead cable, platform paving,
// schedules and boarding fixtures all use the same chainage in metres.
export function isleRail(s, ref, name, service, stations, options = {}) {
  const cable = service === 'Cable car', tram = service === 'Tram', incline = service === 'Funicular';
  const ps = [], heights = [], distances = [], stops = [], towers = [];
  let metres = 0;
  const push = (p, y) => {
    if (ps.length) metres += dist(p, ps.at(-1));
    ps.push(p);
    heights.push(y);
    distances.push(metres);
  };
  const u = unit(sub(stations[1][0], stations[0][0])), v = normal(u);
  const id = 'rail/' + ref;
  for (const [i, [p, y, title, ground]] of stations.entries()) {
    if (i && cable) {
      const [a, base] = stations[i - 1];
      // Bearings are at the towers. Fit a separate parabolic sag between
      // each pair. A high intervening hill can raise the intermediate shoes.
      const count = Math.ceil(dist(a, p) / 79);
      const shoes = Array.from({ length: count + 1 }, (_, k) => {
        const q = lerp(a, p, k / count);
        return k === 0 ? base : k === count ? y : Math.max(mix(base, y, k / count), s.sample(...q).h + 16);
      });
      for (let k = 0; k < count; k++) {
        if (k) towers.push(ps.length - 1);
        for (let j = 1; j <= 12; j++) {
          const t = j / 12;
          push(lerp(a, p, (k + t) / count), mix(shoes[k], shoes[k + 1], t) - 9 * t * (1 - t));
        }
      }
    } else push(p, y);
    const platform = add(p, v, 4.7), entry = add(platform, u, -11);
    const stop = s.point(id + '/station/' + i, 'station', platform, { railway: 'station', name: title,
      ref, station: service.toLowerCase().replace(' ', '_') },
    { y, u, service, route: s.id + '/' + id, at: metres, entry: s.at(entry), ground }, 12);
    stops.push({ p: stop.p[0], id: stop.id, name: title, at: metres, y });
    s.deck(id + '/platform/' + i, title, ...platform, u[0] ? 28 : 6, u[0] ? 6 : 28, y,
      { platform: true, layer: y - ground > 1 ? 1 : 0 });
    const foot = add(entry, u, -Math.max(6, 2.45 * (y - ground)));
    const access = { layer: y - ground > 1 ? 1 : 0 };
    if (incline) {
      s.pad(...foot, 9, 9, ground, 6);
      s.pad(...platform, 6.2, 29, ground, 7);
    }
    if (y - ground > 1) s.stair(id + '/access/' + i, title + ' stair', [foot, entry], [ground, y], 3, access);
    else s.route(id + '/access/' + i, title + ' ramp', [foot, entry], [ground, y], 3, access);
    s.route(id + '/walk/' + i, title + ' platform', [entry, platform, add(platform, u, 11)], y, 3, access);
  }
  const tags = { ref, name, ...(cable ? { aerialway: 'cable_car' } :
    { railway: tram ? 'tram' : incline ? 'funicular' : service === 'Monorail' ? 'monorail' : 'light_rail' }),
    ...(!tram && !incline && { layer: '1' }) };
  if (incline) s.cut(ps, heights.map(h => h - .95), 2, 2);
  return s.line(id, 'service', ps, tags, { y: heights, stops, distances, service, towers, metres, ...options }, 11);
}
