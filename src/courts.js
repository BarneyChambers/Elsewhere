import { add, rectangle, roll } from './math.js';

export const courtCatalog = Object.freeze({
  pavement: 300002088, tile: 300010728, flag: 300011718, arcade: 300002580,
  column: 300001571, capital: 300001662, shaft: 300423474, colonnade: 300002613,
  loggia: 300004137, parterre: 300184573, fountain: 300006179, planter: 300237566
});

// Allocate four usable wings, leaving the original tenant point in the
// front rooms and keeping both side wings wide enough for circulation.
export function courtVoid(c, seed, origin, u, v, w, h, attached, tags) {
  if (!c || attached || c.shoreline || c.slope || w < 12 || h < 12.4 ||
      c.heat < 0.31 || c.wealth < 0.21 || +tags['building:levels'] > 4 ||
      !['house', 'detached', 'semidetached_house'].includes(tags.building)) return;
  const district = ['ar', 'tr', 'hi', 'bn', 'ur', 'zh', 'es', 'pt'].includes(c.lang);
  if (roll(seed, 903) > (district ? 0.68 : c.historic ? 0.42 : 0.14)) return;
  const width = Math.min(w - 7.2, w * (0.4 + 0.07 * roll(seed, 904)));
  const depth = Math.min(h - 8.1, h * (0.35 + 0.03 * roll(seed, 905)));
  return [rectangle(add(origin, v, h * 0.57), u, width, depth).reverse()];
}

export function courtConcepts(d) {
  if (d.plan !== 'ring') return [];
  const c = courtCatalog;
  const garden = d.type === 'riad';
  const ids = [c.pavement, garden ? c.tile : c.flag];
  if (d.type === 'haveli' || garden) ids.push(c.column, c.shaft, c.capital, c.colonnade, c.loggia);
  if (garden) ids.push(c.arcade, c.fountain, c.parterre);
  else ids.push(c.planter);
  return ids.map(String);
}
