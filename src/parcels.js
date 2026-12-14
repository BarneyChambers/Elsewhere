import { add, area, bounds, dist, hits, lerp, normal, pad, ringsIntersect, Grid } from './math.js';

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

// A survey is optional. It uses the accepted sites and the completed block,
// so a crop cannot claim a neighbour's land. Starting from an envelope
// already tested for the building, grow into the available setback, side
// yards and rear in descending order of frontage priority.
function plotBoundary(site, taken, used, clear) {
  const { test, origin, vergePoint, u, interval } = site;
  const v = normal(u),
    back = lerp(test[2], test[3], 0.5);
  const half = dist(test[0], test[1]) * 0.5;
  const gap = Math.min(5, Math.max(0, (interval * 0.5 - half) * 0.94));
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
          ((hits(e.box, box) && ringsIntersect(e.test, p)) ||
            (e.reach && hits(e.reach, box) && ringsIntersect(gateStrip(e), p)))
      )
    )
      continue;
    if (used.test(box, e => e.serves !== site.id && hits(e.box, box) && ringsIntersect(e.p, p)) || !clear(p, box))
      continue;
    return p;
  }
  return test;
}

export function surveyPlots(block, town, sites, taken, features, clear, survey) {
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
    const { id, streetId, setback } = site;
    const p = plotBoundary(site, taken, used, clear),
      box = bounds(p);
    used.add(box, { box, p });
    if (!hits(box, survey.bounds)) continue;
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
      block.kind !== 'residential' ? 'business' : t.building === 'apartments' ? 'shared' : 'household';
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
      accessId: access?.id ?? null,
      tenantIds: tenant ? [tenant.id] : [],
      landuse: block.kind,
      ownership,
      holdingId: titleId + '/holding',
      frontage: dist(p[0], p[1]),
      depth: dist(p[1], p[2]),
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
