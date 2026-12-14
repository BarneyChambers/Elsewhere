import { add, clamp, noise, roll } from './math.js';
import { climatePoint } from './relief.js';

// The first material is the usual choice in a district. Alternatives and
// a share of newer buildings keep the town from becoming uniform.
const housePlans = {
  courts: {
    walls: ['plaster', 'brick', 'stone'],
    roofs: ['flat', 'flat', 'flat', 'gabled'],
    cover: ['roof_tiles', 'metal']
  },
  rows: {
    walls: ['brick', 'brick', 'plaster'],
    roofs: ['gabled', 'gabled', 'gabled', 'hipped'],
    cover: ['slate', 'roof_tiles']
  },
  timber: {
    walls: ['wood', 'wood', 'brick'],
    roofs: ['gabled', 'gabled', 'half-hipped', 'hipped'],
    cover: ['metal', 'roof_tiles']
  },
  villas: {
    walls: ['plaster', 'brick', 'stone'],
    roofs: ['hipped', 'hipped', 'gabled', 'pyramidal'],
    cover: ['roof_tiles', 'slate']
  },
  verandas: {
    walls: ['wood', 'plaster', 'brick'],
    roofs: ['hipped', 'hipped', 'gabled', 'half-hipped'],
    cover: ['metal', 'roof_tiles']
  },
  stone: {
    walls: ['stone', 'stone', 'plaster'],
    roofs: ['gabled', 'hipped', 'gabled', 'half-hipped'],
    cover: ['slate', 'roof_tiles']
  }
};

// A basin or coastal region can span several naming areas. Exposure, growing
// conditions and regional building practice vary independently of language.
export function architectureAt(w, x, y) {
  const { wet, heat, height } = climatePoint(w, x, y, {});
  const custom = noise(w.s + 5429, x / 124000, y / 156000) * 0.77 + noise(w.s + 5431, x / 25700, y / 35900) * 0.23;
  const forest = noise(w.s + 5453, x / 222000, y / 169000);
  if (height > 1570 || heat < 0.27) return wet > 0.39 || forest > 0.1 ? 'timber' : 'stone';
  if ((heat > 0.62 && wet < 0.39) || wet < 0.25) return 'courts';
  if (heat > 0.688 && wet > 0.51) return 'verandas';
  if (custom < -0.44) return heat > 0.48 ? 'courts' : 'stone';
  if (custom < -0.065) return 'rows';
  if (custom < 0.31) return forest > 0.37 ? 'timber' : 'stone';
  return heat > 0.61 && wet > 0.48 ? 'verandas' : 'villas';
}
const buildingRegions = new WeakMap();
export function regionalPlans(w, town, block) {
  if (!w) return null;
  let type = buildingRegions.get(town);
  if (!type) {
    type = architectureAt(w, ...town.p);
    buildingRegions.set(town, type);
  }
  // Later development can introduce different house types in the same town.
  const estate = noise(town.s + 9838, block.c[0] / 1241, block.c[1] / 1069);
  if (estate > 0.46 && block.layout === 'garden') type = 'villas';
  if (estate < -0.37 && block.layout === 'terraces') type = 'rows';
  return { type, plan: housePlans[type], estate };
}
export function residentialMaterials(tags, local, seed, wide) {
  const { plan, estate } = local,
    r = roll(seed, 163);
  const modern = tags.building === 'apartments' && Number(tags['building:levels']) >= 4 && r < 0.54;
  const material = roll(seed, 164) < 0.76 ? 0 : 1 + Math.floor(roll(seed, 165) * 2);
  tags['building:material'] = modern ? 'concrete' : plan.walls[material];
  const roof = modern ? 'flat' : plan.roofs[Math.floor(4 * roll(seed, 166))];
  tags['roof:shape'] = roof === 'pyramidal' && !wide ? 'hipped' : roof;
  tags['roof:material'] =
    roof === 'flat' ? 'concrete' : plan.cover[roll(seed, 167) < clamp(0.25 + estate * 0.32) ? 1 : 0];
}
// All variants stay inside the original lot envelope. The door stays at the
// midpoint of the front wall and any business at 36% depth stays indoors.
export function regionalHouse(local, seed, origin, u, v, width, depth, attached, original) {
  if (!local || width < 5.1 || depth < 6.5 || roll(seed, 173) < 0.14) return original;
  const kind = local.type;
  const point = (x, y) => add(add(origin, u, (x - 0.5) * width), v, depth * y);
  const a = roll(seed, 174),
    b = roll(seed, 175);

  if (kind === 'courts' && width >= 9.6 && depth > 8.5) {
    const wing = 0.24 + 0.084 * b,
      rear = 0.44 + 0.13 * a;
    return [
      point(0, 0),
      point(1, 0),
      point(1, 1),
      point(1 - wing, 1),
      point(1 - wing, rear),
      point(wing, rear),
      point(wing, 1),
      point(0, 1)
    ];
  }
  if (kind === 'verandas' && width > 7 && depth >= 8) {
    const edge = Math.min(0.22, (1.5 + 0.7 * b) / depth);
    // A full-width porch face, with a narrower pair of side walls behind it.
    return [
      point(0, 0),
      point(1, 0),
      point(1, edge),
      point(0.91, edge),
      point(0.91, 1),
      point(0.09, 1),
      point(0.09, edge),
      point(0, edge)
    ];
  }
  if (kind === 'stone' && width > 6) {
    // A deep side wing or a compact stone cottage with a short rear lean-to.
    const edge = 0.63 + 0.18 * a,
      cut = 0.27 + 0.14 * b;
    if (depth < 9 || b < 0.25)
      return [point(0, 0), point(1, 0), point(1, 0.8 + 0.18 * a), point(0, 0.8 + 0.18 * a)];
    const side = roll(seed, 176) < 0.5;
    return side
      ? [point(0, 0), point(1, 0), point(1, edge), point(1 - cut, edge), point(1 - cut, 1), point(0, 1)]
      : [point(0, 0), point(1, 0), point(1, 1), point(cut, 1), point(cut, edge), point(0, edge)];
  }
  if (kind === 'rows' || attached) {
    const rear = 0.69 + a * 0.11,
      wing = 0.37 + b * 0.2;
    if (roll(seed, 176) < 0.38 || depth < 9)
      return [point(0, 0), point(1, 0), point(1, 0.86 + 0.14 * b), point(0, 0.86 + 0.14 * b)];
    return [point(0, 0), point(1, 0), point(1, rear), point(wing, rear), point(wing, 1), point(0, 1)];
  }
  const margin = 0.035 + b * 0.052;
  if (kind === 'timber') {
    const e = margin * 0.8,
      d = 0.8 + 0.18 * a;
    return [point(e, 0), point(1 - e, 0), point(1 - e, d), point(e, d)];
  }
  if (kind === 'villas' && width > 8 && depth > 8) {
    const edge = Math.min(2.7 / depth, 0.13 + a * 0.11);
    // An entrance bay projects in front of the main building line.
    return [
      point(0.3, 0),
      point(0.7, 0),
      point(0.7, edge),
      point(1 - margin, edge),
      point(1 - margin, 0.87),
      point(margin, 0.87),
      point(margin, edge),
      point(0.3, edge)
    ];
  }
  return original;
}
