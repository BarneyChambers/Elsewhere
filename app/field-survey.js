// A strip of riverbank and a garden a few steps inland share one resource
// budget. Snap to the same 128 m centres as the 3D terrain worker, including
// west and north of zero. The caller still checks for dry ground or water.
export function fieldSurvey(world, p) {
  const centre = p.map(n => Math.floor((n + 64) / 128) * 128);
  const site = world.contextAt(...centre);
  const { crops, pasture, timber, freshWater, marine, clay, stone } = site.resources;
  const shelter = Math.max(timber, pasture);
  const nursery = Math.max(marine, freshWater);
  return {
    centre,
    greens: 2 + Math.round(2 * crops),
    growHours: 22 - Math.round(8 * crops),
    regrowHours: 72 - Math.round(36 * shelter + 12 * freshWater),
    stock: 2 + Math.round(3 * nursery),
    fishHours: 6 - Math.round(4 * nursery),
    materials: {
      clay: 1 + Math.round(3 * clay),
      gravel: 1 + Math.round(3 * stone),
      sand: 1 + Math.round(3 * Math.max(nursery, site.soil === 'sand' ? 1 : 0)),
      rush: 1 + Math.round(3 * Math.min(pasture, freshWater))
    }
  };
}

// Both inspectors describe potential. Harvests and recovery belong to a
// particular survivor, never to the saved atlas or its generator identity.
export function fieldRows(field) {
  return [
    ['Garden bed', field.greens + ' greens in ' + field.growHours + ' h'],
    ['Wild regrowth', field.regrowHours + ' h after picking'],
    ['Fishing stock', field.stock + ' fish at capacity'],
    ['Fish return', '1 every ' + field.fishHours + ' h'],
    ['Gather per day', field.materials.clay + ' clay · ' + field.materials.gravel + ' gravel'],
    ['Gather per day', field.materials.sand + ' sand · ' + field.materials.rush + ' rushes']
  ];
}
