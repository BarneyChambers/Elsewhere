// Portable, data-only tours and workshop instructions. This code also runs
// in the offline game. Keep the format independent of browser storage.
export const trailFormat = 'elsewhere-trail/1';
export const trailLimit = 32768;
export const trailGoods = 'clay gravel sand rush unfired crock brick pane braid linen wood cloth thread wire scrap tape soap empty seed herbs compost parts rag batterycase'.split(' ');

export function checkTrail(pack, seed, generator) {
  const fields = (o, names) => o && typeof o === 'object' && !Array.isArray(o) &&
    Object.keys(o).length === names.length && names.every(k => Object.hasOwn(o, k));
  const label = value => typeof value === 'string' && value.length <= 72 && !!value.trim() && !/[\u0000-\u001f]/u.test(value);
  const qty = n => Number.isInteger(n) && n > 0 && n <= 8;
  if (!fields(pack, ['format', 'title', 'seed', 'generator', 'stops', 'recipes']) ||
      pack.format !== trailFormat || !label(pack.title)) throw Error('Choose an Elsewhere trail pack with a title.');
  if (pack.generator !== generator) throw Error('This trail uses a different atlas build.');
  if (pack.seed !== seed) throw Error('Open the matching world seed before loading this pack.');
  if (!Array.isArray(pack.stops) || pack.stops.length > 16 || !Array.isArray(pack.recipes) ||
      pack.recipes.length > 12 || !(pack.stops.length + pack.recipes.length)) throw Error('Use 1–16 stops or 1–12 recipes.');
  for (const stop of pack.stops) {
    if (!fields(stop, ['title', 'p']) || !label(stop.title) || !Array.isArray(stop.p) ||
        stop.p.length !== 2 || !stop.p.every(n => Number.isFinite(n) && Math.abs(n) <= 2 ** 39))
      throw Error('Each stop needs a name and two map coordinates.');
  }
  for (const r of pack.recipes) {
    if (!fields(r, ['title', 'cost', 'product', 'count', 'station']) || !label(r.title) ||
        !trailGoods.includes(r.product) || !qty(r.count) || !['hand', 'heat', 'bench'].includes(r.station) ||
        !r.cost || typeof r.cost !== 'object' || Array.isArray(r.cost) ||
        Object.keys(r.cost).length < 1 || Object.keys(r.cost).length > 5 ||
        !Object.entries(r.cost).every(([key, n]) => key !== r.product && trailGoods.includes(key) && qty(n)))
      throw Error('Invalid workshop recipe. Check supplies, station and whole quantities from 1 to 8.');
  }
  return pack;
}

export function readTrail(text, seed, generator) {
  if (typeof text !== 'string' || text.length > trailLimit) throw Error('Choose a trail pack up to 32 KiB.');
  let pack;
  try { pack = JSON.parse(text); } catch { throw Error('The trail file must contain valid JSON.'); }
  return checkTrail(pack, seed, generator);
}
