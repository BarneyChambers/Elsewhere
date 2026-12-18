// Site observations for planning and play. All distances are in metres.
// A resource is a relative potential in [0,1], not an inventory to spend.
import { add, clamp, dir } from './math.js';
import { coastNear, coastalWater, continentalField } from './geography.js';
import { terrainAt, valleyWater, drainageBasin } from './drainage.js';
import { habitatAt } from './habitat.js';

function shoreExposure(w, p) {
  const shore = coastNear(w, p, 4100);
  if (!shore || coastalWater(w, ...add(shore.shore, shore.u, 80)) !== 'ocean') return null;
  // A sheltered bay and an exposed headland can be the same distance
  // from the shoreline. Sample the open fetch over the seaward half-circle.
  const bearing = Math.atan2(shore.u[1], shore.u[0]);
  let fetch = 0;
  for (let i = -4; i <= 4; i++) {
    const ray = dir(bearing + i * 0.34);
    for (const step of [90, 250, 550, 1100, 2300, 5000, 9800]) {
      if (continentalField(w, ...add(shore.shore, ray, step)) >= 0) break;
      fetch++;
    }
  }
  return { metres: shore.d, exposure: fetch / 63 };
}

import { parentMaterial, permeability } from './material.js';

// Unoccupied urban parcels use the same rainfall and soil clearance as
// fields. Dry banks can still support managed grass if irrigation is viable.
export function supportsMeadow(w, x, y) {
  const env = habitatAt(w, x, y);
  if (env.heat < 0.207 || env.height > 2460) return false;
  if (env.fertile >= 0.08 || (env.wet >= 0.3 && env.biome !== 'desert')) return true;
  const channel = valleyWater(w, x, y);
  if (!channel || channel.bankDistance <= 0 || channel.bankDistance >= 1150) return false;
  const site = contextAt(w, x, y);
  return site.irrigable >= 0.25 && site.resources.crops >= 0.1;
}

function landSystem(rock, env, height, slope, coast, channel) {
  const { wet, heat } = env;
  const water = channel ? Math.max(0, channel.bankDistance) : Infinity;
  const rise = channel ? Math.max(0, height - channel.elevation) : Infinity;
  const runoff = (channel?.water === 'stream' ? 0.46 : 1) * (channel?.intermittent ? 0.38 : 1);
  const marine = coast ? clamp(1 - coast.metres / 4100) : 0;
  // Flood susceptibility scales with horizontal AND vertical clearance.
  // A cliff immediately beside a river is different from a low bank.
  const fluvial = runoff * clamp(1 - water / (280 + 560 * runoff)) * clamp(1 - rise / (4 + 9 * runoff));
  const storm = marine * clamp(1 - height / 9) * (0.35 + 0.65 * (coast?.exposure || 0));
  const marsh = wet > 0.74 ? clamp((wet - 0.74) * 3) * clamp(1 - height / 178) * clamp(1 - slope / 0.055) : 0;
  const floodRisk = Math.max(fluvial, storm, marsh);
  const alluvium = clamp(1 - water / 1380) * clamp(1 - rise / 24) * clamp(1 - slope / 0.09);
  const depth = clamp(1.08 - slope * 3.7 - clamp((height - 1100) / 2400) * 0.58);
  const drainage = clamp(permeability(rock) + 1.34 * slope - 0.34 * floodRisk - 0.18 * alluvium);
  const soil =
    heat < 0.14
      ? 'frozen'
      : depth < 0.28
        ? 'thin'
        : alluvium > 0.21
          ? 'alluvial'
          : wet > 0.68 && drainage < 0.28
            ? 'peat'
            : wet < 0.24 || (rock === 'sandstone' && wet < 0.46)
              ? 'sandy'
              : drainage < 0.38
                ? 'clay'
                : 'loam';
  const supply = channel?.tidal ? 0 : runoff;
  const freshWater = Math.max(clamp(1 - water / 1450) * supply, clamp((wet - 0.16) / 0.67) * 0.62);
  const growing = clamp((heat - 0.178) / 0.25) * clamp((2530 - height) / 1250) * depth;
  const irrigable = clamp(1 - water / 1150) * clamp(1 - rise / 18) * supply;
  const moisture = clamp((wet + 0.24 * irrigable - 0.18) / 0.4);
  const crops =
    growing *
    moisture *
    clamp(1.42 - 0.69 * floodRisk) *
    clamp((1.06 - wet) * 5) *
    clamp(0.78 + alluvium * 0.39 + (rock === 'basalt' ? 0.19 : 0) - Math.abs(drainage - 0.53) * 0.33);
  const pasture = growing * clamp((wet - 0.144) * 4.5) * clamp(1.18 - floodRisk * 0.52);
  const timber =
    clamp((wet - 0.24) * 2.16) *
    clamp((heat - 0.14) * 7) *
    clamp((2610 - height) / 813) *
    (env.natural === 'wood' ? 1 : 0.38);
  const stone = clamp(
    (rock === 'granite' || rock === 'basalt' ? 0.66 : rock === 'limestone' ? 0.5 : 0.24) +
      slope * 1.7 -
      alluvium * 0.48
  );
  const clay = clamp((rock === 'shale' ? 0.8 : 0.16) + 0.47 * alluvium) * depth;
  const access = clamp(1 - slope * 2.9) * clamp(1.25 - height / 4430) * (1 - 0.58 * floodRisk);
  return {
    rock,
    soil,
    drainage,
    floodRisk,
    irrigable,
    access,
    resources: { freshWater, crops, pasture, timber, stone, clay, marine }
  };
}

function landShape(elevation, slope, relief, coast, channel, system) {
  if (slope > 0.56) return 'escarpment';
  if (coast && coast.metres < 450) return slope > 0.22 ? 'cliff' : 'coast';
  if (channel && system.floodRisk > 0.24) return 'floodplain';
  if (relief < -42 && channel) return 'valley';
  if (relief > 62) return 'ridge';
  if (slope > 0.135) return 'hillside';
  if (elevation > 1080 && slope < 0.045) return 'plateau';
  return elevation > 680 ? 'upland' : 'plain';
}

export function contextAt(w, x, y) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || Math.max(Math.abs(x), Math.abs(y)) > 2 ** 40)
    throw new RangeError('Expected finite coordinates in world bounds');
  const ground = terrainAt(w, x, y);
  const water = ground.water || (ground.ocean || ground.biome === 'pond' ? ground.biome : null);
  const channel = ground.closedBasin || ground.ocean || ground.biome === 'pond' || ground.biome === 'lake'
    ? null : valleyWater(w, x, y);
  const location = [x, y];
  const basin = ground.closedBasin ?? (
    ground.ocean || ground.biome === 'pond' || ground.biome === 'lake'
      ? null
      : drainageBasin(w, location, channel));
  const common = { p: location, ...ground, water, channel, basin };
  if (water)
    return {
      ...common,
      landform: water,
      soil: 'submerged',
      rock: null,
      cover: 'water',
      slope: 0,
      aspect: null,
      coast: null,
      drainage: 0,
      irrigable: 0,
      floodRisk: 1,
      access: 0,
      isolation: 0,
      resources: {
        freshWater: water === 'ocean' || ground.tidal || ground.closedBasin?.loss === 'evaporation' ? 0 : channel?.intermittent ? 0.38 : 1,
        marine: water === 'ocean' || ground.tidal ? 1 : 0,
        crops: 0,
        pasture: 0,
        timber: 0,
        stone: 0,
        clay: 0
      }
    };
  const coast = shoreExposure(w, location);
  const h = (u, v) => terrainAt(w, x + u, y + v).elevation;
  const gx = (h(60, 0) - h(-60, 0)) / 120,
    gy = (h(0, 60) - h(0, -60)) / 120;
  const slope = Math.hypot(gx, gy);
  const aspect = slope ? ((Math.atan2(-gx, gy) * 180) / Math.PI + 360) % 360 : null;
  const env = habitatAt(w, x, y);
  const rock = ground.bedrock || (ground.karst ? 'limestone' : parentMaterial(w, x, y, ground.elevation));
  const system = landSystem(rock, env, ground.elevation, slope, coast, channel);
  if (ground.closedBasin && ground.bedElevation < ground.closedBasin.spill) {
    system.irrigable = 0;
    Object.assign(system.resources, { crops: 0, pasture: 0 });
  }
  if (ground.canyon) {
    system.irrigable = 0;
    Object.assign(system.resources, { crops: 0, pasture: 0 });
  }
  if (ground.delta) {
    const sandy = ground.landform === 'barrier island';
    system.soil = sandy ? 'sandy' : 'alluvial';
    system.drainage = sandy ? 0.92 : 0.16;
    system.irrigable = 0;
    Object.assign(system.resources, { crops: 0, timber: 0, stone: 0, pasture: 0 });
  }
  const relative = ground.elevation - (h(-510, 0) + h(510, 0) + h(0, -510) + h(0, 510)) / 4;
  const landform =
    ground.landform || ground.karst || landShape(ground.elevation, slope, relative, coast, channel, system);
  return {
    ...common,
    landform,
    cover: ground.cover || (ground.exposed ? 'bare_rock' : env.natural || 'open'),
    slope,
    aspect,
    coast,
    isolation: env.isolation,
    ...system
  };
}
