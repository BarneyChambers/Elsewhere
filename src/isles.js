import { centerBox, hits, inside, random } from './math.js';
import { IsleSurvey } from './isle-survey.js';
import { surveyWindward } from './windward.js';
import { surveyCinder, surveyRime } from './fire-and-ice.js';
import { surveyOchre, surveyReed } from './catchments.js';
import { surveyVine } from './vine.js';
import { surveyMeridian } from './meridian.js';
import { surveyFoundry } from './foundry.js';

// Frames lie within the permanently submerged reach of the ocean spine.
// Keep them outside the continental drainage and mainland road solvers.
// All coordinates, including the islands themselves, are seed-dependent.
const islandPlans = [
  ['windward', 'Windward Sound', 0, 0, 523, 479, 'grass', 'grassland', surveyWindward],
  ['cinder', 'Cinder Island', 2280, -1070, 724, 685, 'alpine', 'bare_rock', surveyCinder],
  ['rime', 'Rime Massif', 27, -2460, 798, 755, 'alpine', 'bare_rock', surveyRime],
  ['ochre', 'Ochre Sands', 2310, 1350, 736, 646, 'desert', 'sand', surveyOchre],
  ['vine', 'High Vine', -2475, -2020, 679, 508, 'upland', 'grassland', surveyVine],
  ['meridian', 'Meridian', -2200, 43, 822, 781, 'grass', 'grassland', surveyMeridian],
  ['foundry', 'Foundry Reach', 353, 1890, 812, 700, 'grass', 'grassland', surveyFoundry],
  ['reed', 'Reed Vale', -1810, 2230, 724, 645, 'grass', 'grassland', surveyReed]
];

export function islandChain(s, ocean) {
  const r = random(s + 91817);
  const o = ocean.at(r(384000, 516000), r(-461000, -282000)).map(x => Math.round(x / 128) * 128);
  const sites = islandPlans.map(([key, name, x, z, rx, rz, biome, cover, populate]) => {
    const p = [o[0] + x + r.int(-46, 46), o[1] + z + r.int(-46, 46)];
    const site = new IsleSurvey(s, p, key, name, rx * r(.98, 1.07), rz * r(.98, 1.07), biome, cover);
    site.populate = populate;
    return site;
  });
  return { p: o, sites, box: centerBox(o, 4100), shelf: centerBox(o, 40000) };
}
function inhabited(site) {
  if (site.populate) {
    site.populate(site);
    site.populate = null;
  }
  return site;
}
export function islandAt(w, x, z) {
  const a = w.earth?.isles;
  if (!a || Math.abs(x - a.p[0]) > 4100 || Math.abs(z - a.p[1]) > 4100) return;
  for (const s of a.sites) {
    if (x >= s.box[0] && z >= s.box[1] && x <= s.box[2] && z <= s.box[3]) {
      if (Math.hypot((x - s.o[0]) / s.rx, (z - s.o[1]) / s.rz) > 1.24) continue;
      return inhabited(s);
    }
  }
}
export function islandsIn(w, box) {
  const a = w.earth?.isles;
  if (!a || !hits(a.box, box)) return [];
  return a.sites.filter(s => hits(s.box, box)).map(inhabited);
}
export function islandSample(w, x, z) {
  const site = islandAt(w, x, z);
  if (site) return site.sample(x - site.o[0], z - site.o[1]);
}
export function islandTerrain(w, x, z) {
  const t = islandSample(w, x, z);
  if (!t) return;
  const ocean = t.water === 'sea';
  return { moisture: ocean ? 1 : .48, temperature: .56, ...t, ocean, elevation: t.h,
    name: t.landform || t.island, color: ocean ? '#95cfe0' : '#cce9c7' };
}
export function islandDestinations(w) {
  return islandsIn(w, w.earth.isles.box).flatMap(s => s.stops);
}
export function onIslandShelf(w, b) {
  const shelf = w.earth?.isles?.shelf;
  return !!shelf && inside(b, shelf) && b[2] <= shelf[2] && b[3] <= shelf[3];
}
