import { add, area, bounds, dist, hits, lerp, normal, pad, ringsIntersect, segDist2, Grid } from './math.js';
import { hillsideHome } from './hillside-home.js';
import { joinFabric } from './fabric.js';

// Model the access as a strip even when a low-detail view skips drawing
// the walk. Create vertices only when another candidate actually gets close.
function gateStrip(site) {
  const { vergePoint, origin, u, gateHalf } = site;
  return (site.strip ??= [
    add(vergePoint, u, -gateHalf),
    add(vergePoint, u, gateHalf),
    add(origin, u, gateHalf),
    add(origin, u, -gateHalf)
  ]);
}

export function reserveLot(taken, edge, u, origin, vergePoint, test, box, gateHalf = 0.86) {
  const reach = pad(bounds([vergePoint, origin]), gateHalf);
  const extent = [
    Math.min(box[0], reach[0]),
    Math.min(box[1], reach[1]),
    Math.max(box[2], reach[2]),
    Math.max(box[3], reach[3])
  ];
  const site = { box, test, edge, reach, origin, u, vergePoint, gateHalf };
  // Lots on a straight edge use disjoint frontage intervals. At corners,
  // reject either orientation of a house across the other one's path.
  if (
    taken.test(
      extent,
      e =>
        e.edge !== edge &&
        ((hits(reach, e.box) && ringsIntersect(e.test, gateStrip(site))) ||
          (hits(box, e.reach) && ringsIntersect(test, gateStrip(e))) ||
          (hits(reach, e.reach) && ringsIntersect(gateStrip(e), gateStrip(site))))
    )
  )
    return;
  taken.add(extent, site);
  return site;
}

// Resolve a row after the block is occupied. Only the small construction
// joint between adjacent full-width lots can close. Missing houses, clipped
// corners and short veranda edges split the row.
export function joinTerraces(edges, taken, clear) {
  for (const edge of edges) {
    if (!edge || edge.length < 3) continue;
    let run = [];
    function finish() {
      if (run.length >= 3) {
        // The row index is only needed when the caller also requested
        // a parcel survey. A display-only query can discard it.
        const row = run[0].site.id ? run.map(member => member.site) : null;
        for (let i = 1; i < run.length; i++) {
          const a = run[i - 1].home.p,
            b = run[i].home.p;
          const front = lerp(a[1], b[0], 0.5),
            v = normal(run[i].site.u);
          const left = dist(a[1], a[2]),
            right = dist(b[0], b.at(-1));
          const rear = add(front, v, Math.min(left, right));
          if (row) row[i - 1].rightWall = row[i].leftWall = [front, rear];
          // Insert the two common vertices in both rings so XML exposes
          // an actual party wall even when one wing extends farther back.
          a[1] = b[0] = front;
          if (left > right + 0.01) {
            a[2] = add(front, v, left);
            a.splice(2, 0, rear);
          } else a[2] = rear;
          if (right > left + 0.01) {
            b[b.length - 1] = add(front, v, right);
            b.push(rear);
          } else b[b.length - 1] = rear;
        }
        for (const { site, home, test, box } of run) {
          if (row) site.row = row;
          site.test = test;
          // Update the index only if the widened reservation reaches a
          // new cell. The existing entries reference this same site.
          if (box.some((x, k) => Math.floor(x / taken.step) !== Math.floor(site.box[k] / taken.step)))
            taken.add(box, site);
          site.box = box;
          home.box = bounds(home.p);
          // The inn can be the end of the row. Preserve its use while
          // carrying the same shared-gable constraint into the roof.
          if (home.tags.building === 'retail' && home.tags['elsewhere:village'] === 'english')
            home.tags.house = 'terraced';
          if (home.tags.building === 'detached') {
            home.tags.building = 'house';
            home.tags.house = 'terraced';
            joinFabric(home.tags);
          }
        }
      }
      run = [];
    }
    for (let i = 0; i < edge.length; i++) {
      const part = edge[i];
      if (!part) {
        if (run.length) finish();
        continue;
      }
      const { site, home, interval } = part,
        previous = run.at(-1)?.home.p;
      if (
        previous &&
        (dist(previous[1], home.p[0]) > 0.25 ||
          dist(previous[1], previous[2]) < 3 ||
          dist(home.p[0], home.p.at(-1)) < 3)
      )
        finish();
      if (!run.length && (!edge[i + 1] || !edge[i + 2])) continue;
      const margin = (interval - dist(site.test[0], site.test[1])) / 2;
      const test = site.test.map((p, i) => add(p, site.u, i === 0 || i === 3 ? -margin : margin)),
        box = bounds(test);
      if (
        margin > 0.125 ||
        !clear(test, box) ||
        taken.test(
          box,
          e =>
            e.edge !== site.edge &&
            ((hits(box, e.box) && ringsIntersect(test, e.test)) ||
              (e.reach && hits(box, e.reach) && ringsIntersect(test, gateStrip(e))))
        )
      ) {
        if (run.length) finish();
        continue;
      }
      run.push({ site, home, test, box });
    }
    if (run.length) finish();
  }
}

// A survey is optional. It uses the accepted sites and the completed block,
// so a crop cannot claim a neighbour's land. Starting from an envelope
// already tested for the building, grow into the available setback, side
// yards and rear in descending order of frontage priority.
function plotBoundary(site, taken, used, clear) {
  const { test, origin, vergePoint, u, interval } = site;
  const v = normal(u),
    back = lerp(test[2], test[3], 0.5);
  const half = dist(test[0], test[1]) * 0.5;
  const gap = site.row ? 0 : Math.min(5, Math.max(0, (interval * 0.5 - half) * 0.94));
  const depth = Math.min(12, half * 1.45);
  const front = Math.max(0, dist(origin, vergePoint) - 0.06);
  for (const [width, extension, yard] of [
    [gap, front, depth],
    [gap, front, depth * 0.42],
    [gap, front, 0],
    [0, front, 0],
    [0, front * 0.48, 0]
  ]) {
    const a = add(origin, v, -extension),
      b = add(back, v, yard),
      h = half + width;
    const p = [add(a, u, -h), add(a, u, h), add(b, u, h), add(b, u, -h)];
    const box = bounds(p);
    if (
      taken.test(
        box,
        e =>
          e !== site &&
          (!site.row || site.row !== e.row) &&
          ((hits(e.box, box) && ringsIntersect(e.test, p)) ||
            (e.reach && hits(e.reach, box) && ringsIntersect(gateStrip(e), p)))
      )
    )
      continue;
    if (
      used.test(
        box,
        e =>
          e.serves !== site.id && (!site.row || e.row !== site.row) && hits(e.box, box) && ringsIntersect(e.p, p)
      ) ||
      !clear(p, box)
    )
      continue;
    return p;
  }
  return test;
}

// The neighbouring garden can end partway along a boundary. Include its
// corners and the masonry endpoints in both titles. Otherwise rounding two
// long slanted lines independently can invent a thin overlap at export.
function terraceBoundary(site) {
  const { row, plot: p } = site,
    i = row.indexOf(site);
  const ring = [];
  function side(a, b, wall, neighbor, start, end) {
    ring.push(a);
    if (!wall) return;
    const points = [...wall, neighbor[start], neighbor[end]].sort((x, y) => dist(a, x) - dist(a, y));
    for (const point of points)
      if (segDist2(point, a, b) < 1e-12 && dist(point, ring.at(-1)) > 0.00001 && dist(point, b) > 0.00001)
        ring.push(point);
  }
  ring.push(p[0]);
  side(p[1], p[2], site.rightWall, row[i + 1]?.plot, 0, 3);
  ring.push(p[2]);
  side(p[3], p[0], site.leftWall, row[i - 1]?.plot, 1, 2);
  return ring;
}

export function surveyPlots(block, town, sites, taken, features, clear, survey, hillsideWorld) {
  const used = new Grid(40);
  const index = new Map();
  for (const f of features) {
    index.set(f.id, f);
    // Where a raised road blocks a whole frontage, the shared dry route
    // to a side street is an easement. Do not sell it as another lot's garden.
    if (f.kind === 'line' && f.p.length > 2 && f.id.endsWith('/access')) {
      for (let i = 1; i < f.p.length; i++) {
        const p = [f.p[i - 1], f.p[i]],
          box = bounds(p);
        used.add(box, { p, box, serves: f.id.slice(0, -7) });
      }
    }
    if (f.tags.leisure === 'garden' || f.tags.amenity === 'parking' || f.tags.building === 'shed' || f.court)
      used.add(f.box, f);
  }
  for (const site of sites) {
    const p = plotBoundary(site, taken, used, clear),
      box = bounds(p);
    site.plot = p;
    site.plotBox = box;
    used.add(box, { box, p, row: site.row });
  }
  for (const site of sites) {
    const { id, streetId, setback, plotBox: box } = site;
    if (hillsideWorld) hillsideHome(hillsideWorld, site, index, features);
    if (!survey || !hits(box, survey.bounds)) continue;
    const p = site.row ? terraceBoundary(site) : site.plot;
    const building = index.get(id),
      t = building.tags;
    const levels = Number(t['building:levels']) || 1;
    const footprint =
      Math.abs(area(building.p)) - (building.holes || []).reduce((sum, h) => sum + Math.abs(area(h)), 0);
    const parcelArea = Math.abs(area(p));
    const door = index.get(id + '/door'),
      access = index.get(id + '/access'),
      tenant = index.get(id + '/business');
    const ownership =
      block.kind !== 'residential' || (t['elsewhere:village'] === 'english' && t.building === 'retail') ?
        'business' : t.building === 'apartments' ? 'shared' : 'household';
    const titleId = ownership === 'business' && block.kind === 'industrial' ? block.id : id;
    survey.records.push({
      id: id + '/plot',
      p,
      box,
      blockId: block.id,
      settlementId: town.id,
      buildingId: id,
      streetId: access ? streetId : null,
      entranceId: door?.id ?? null,
      ...(building.split && {
        rearEntranceId: building.split.rearEntranceId,
        gardenId: building.split.gardenId,
        split: building.split
      }),
      accessId: access?.id ?? null,
      tenantIds: tenant ? [tenant.id] : [],
      landuse: block.kind,
      ownership,
      holdingId: titleId + '/holding',
      frontage: dist(site.plot[0], site.plot[1]),
      depth: dist(site.plot[1], site.plot[2]),
      setback,
      area: parcelArea,
      footprint,
      levels,
      floorArea: footprint * levels,
      coverage: footprint / parcelArea,
      address: t['addr:street']
        ? {
            street: t['addr:street'],
            number: t['addr:housenumber'],
            city: t['addr:city']
          }
        : null
    });
  }
}
