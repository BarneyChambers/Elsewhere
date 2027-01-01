import test from 'node:test';
import assert from 'node:assert/strict';
import { World, roadGraph, pathfind, extract, toOSM } from '../src/index.js';
import {
  area,
  bounds,
  centerBox,
  contains,
  dist,
  hits,
  intersection,
  lerp,
  rectangle,
  ringsIntersect,
  segDist2,
  sub,
  unit
} from '../src/math.js';

for (const [seed, p, span, minimum, ids] of [
  [
    'Survey-c454e2df',
    [-7928965, -14271027],
    400,
    5,
    ['p2/-1897/-3414/b1y1xu6n~aa/lot6-0', 'p2/-1897/-3414/b1y1xu6n~aa/lot9-0']
  ],
  // Village employers now share a labour budget. Exercise three catchments
  // to retain coverage of at least fourteen rural loading areas.
  ['Hearth', [-296800, 4415042], 460, 7, ['p2/-71/1056/b1r920gz~bb/lot1-1', 'p2/-71/1056/b1r920gz~bb/lot1-2']],
  ['Survey-6fa401aa', [3247315, -1513959], 460, 4, ['p2/777/-362/b1f6e6b~ab/lot6-0']],
  ['Survey-b3a127f4', [67393, -17177], 370, 25, ['p1/4/-1/b1of6frf~aaab/lot0-2']],
  ['Survey-e49fe6ab', [-47376, 273417], 105, 1, ['bay/ward/2f~ababababbbb/lot1-0']]
]) {
  test('industrial lots join dry vehicle roads on a private, four-metre apron in ' + seed, () => {
    const w = new World(seed),
      b = centerBox(p, span);
    const fs = w.query(centerBox(p, span + 120), 18),
      by = new Map(fs.map(f => [f.id, f]));
    const plots = new Map(w.parcelsIn(b).map(plot => [plot.buildingId, plot]));
    const buildings = fs.filter(f => ['industrial', 'warehouse'].includes(f.tags.building) && hits(f.box, b));
    // A scrap dealer's workshop and a quarry office also use building=industrial.
    // Keep the original loading-lot quota exclusive to the parcel survey.
    assert.ok(buildings.filter(f => !f.fringe).length >= minimum);
    const obstacles = fs.filter(
      f => f.tags.building || f.tags.railway === 'rail' || f.tags.waterway || f.tags.natural === 'water'
    );
    function checkDrive(access, street, width, building) {
      assert.equal(access.tags.highway, 'service');
      assert.equal(access.tags.service, 'driveway');
      assert.equal(access.tags.width, String(width));
      assert.ok(street.tags.highway && !street.tags.bridge && !street.tags.tunnel);
      assert.equal(access.p.length, 2);
      const [a, q] = access.p;
      assert.ok(street.p.some((p, i) => i && segDist2(a, p, street.p[i - 1]) < 1e-6));
      const strip = rectangle(lerp(a, q, 0.5), unit(sub(q, a)), dist(a, q), width),
        box = bounds(strip);
      for (const f of obstacles) {
        if (f === building || !hits(box, f.box)) continue;
        const crosses =
          f.kind === 'line'
            ? f.p.some(
                (p, i) =>
                  i &&
                  (contains(p, strip) || strip.some((v, j) => intersection(f.p[i - 1], p, strip.at(j - 1), v)))
              )
            : ringsIntersect(f.p, strip) && !f.holes?.some(h => contains(strip[0], h));
        assert.ok(!crosses, access.id + ' intersects ' + f.id);
      }
    }
    for (const building of buildings) {
      if (building.fringe) {
        const { id, kind, road } = building.fringe;
        const yard = by.get(id),
          door = by.get(building.id + '/door');
        assert.ok(yard && door, building.id);
        assert.ok(building.p.every(p => contains(p, yard.p)));
        assert.ok(segDist2(door.p[0], building.p[0], building.p[1]) < 1e-8);
        // Isolated quarries have no kerb. Roadside yards connect at the
        // gate, including on roads split into separate speed-limit ways.
        if (!road) {
          assert.equal(kind, 'quarry');
          assert.ok(!by.has(id + '/lane'));
          continue;
        }
        const lane = by.get(id + '/lane');
        assert.equal(lane.tags.access, 'destination');
        assert.deepEqual(lane.p.at(-1), yard.focus);
        const street = fs.find(
          f => (f.parent ?? f.source ?? f.id) === road &&
            f.p.some((p, i) => i && segDist2(lane.p[0], p, f.p[i - 1]) < 1e-6)
        );
        assert.ok(street, id);
        checkDrive(lane, street, kind === 'depot' ? 5.6 : 4.6);
        assert.ok(pathfind(roadGraph([street, lane]), lane.p[0], lane.p[1], { maxSnap: 0.1 }));
        continue;
      }
      const site = plots.get(building.id);
      assert.ok(site, building.id);
      const door = by.get(site.entranceId),
        access = by.get(site.accessId),
        street = by.get(site.streetId);
      assert.equal(access.id, building.id + '/access');
      assert.equal(access.tags.access, 'private');
      assert.deepEqual(door.p[0], access.p[1]);
      checkDrive(access, street, 4, building);
    }
    for (const id of ids) {
      const site = plots.get(id),
        drive = by.get(site.accessId),
        road = by.get(site.streetId);
      assert.ok(Math.abs(area(by.get(id).p)) > 900);
      assert.deepEqual(
        w.query(centerBox(drive.p.at(-1), 3), 16).find(f => f.id === drive.id),
        drive
      );
      assert.equal(pathfind(roadGraph([road, drive]), drive.p[0], drive.p[1], { maxSnap: 0.1 }), null);
      assert.ok(
        toOSM(extract(w, centerBox(drive.p[0], 35), { zoom: 18 }))
          .split('\n')
          .some(
            row =>
              row.includes('k="service" v="driveway"') &&
              row.includes('k="width" v="4"') &&
              row.includes('k="access" v="private"')
          )
      );
    }
  });
}
