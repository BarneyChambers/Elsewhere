import { clamp, roll } from './math.js';
import { fabricFor } from './fabric.js';
import { householdBrief } from './dwellings.js';

export const STAIR_VERSION = 2;
const medical = new Set(['doctors', 'dentist', 'hospital', 'clinic', 'pharmacy', 'optician', 'veterinary', 'laboratory']);
const publicUse = new Set(['commercial', 'retail', 'school', 'college', 'office', 'bank', 'station', 'library',
  'museum', 'hotel', 'townhall', 'university', 'public', 'industrial', 'warehouse', 'church', 'factory', 'workshop']);

// One structural decision for the whole shaft. A household moving in above
// a shop cannot change the staircase below it. Refits can replace a runner,
// handrail or entire flight while retaining the building's original fabric.
export function stairDesign(tags, seed, { levels, rise, business, hall } = {}) {
  const t = tags || {}, d = fabricFor(t), b = householdBrief(t), r = n => roll(seed, n);
  const use = t.building, material = t['building:material'];
  const clinic = [business, t.amenity, t.healthcare, use].some(v => medical.has(v));
  const publicStair = !!hall || clinic || publicUse.has(use) || publicUse.has(business);
  const wet = b?.wet ?? .38, wealth = b?.wealth ?? .25 + r(22) * .56, dense = b?.density ?? .45;
  const year = d?.year ?? b?.year ?? Math.round(1880 + r(6) * 139);
  const renewed = clinic || !!(d?.renovated || b?.renovated);
  const modern = year >= 1945 || renewed;
  const crafted = b?.craft, timber = material === 'wood' || ['timber', 'braced', 'log'].includes(d?.structure);
  const earth = d?.structure === 'earth' || ['cob', 'adobe'].includes(material);
  const masonry = d?.structure === 'masonry' || material === 'stone' || material === 'brick';
  const mill = ['industrial', 'warehouse', 'factory', 'workshop'].includes(use) || d?.structure === 'steel' ||
    hall === 'turbines' || hall === 'pumps' || b?.conversion && r(24) < .79;
  const woven = d?.structure === 'bamboo' || material === 'bamboo' || crafted === 'cane';
  const domestic = !publicStair && levels <= 3;
  const wayfinding = publicStair || levels > 3;
  const glazed = !clinic && (crafted === 'zellij' || d?.type === 'riad' ||
    (earth || masonry) && (b?.heat ?? r(19)) > .59 && r(4) < .57);
  let frame;
  if (clinic) frame = 'precast';
  else if (woven && domestic) frame = 'cane';
  else if (glazed || earth) frame = 'masonry';
  else if (mill && (year > 1879 || renewed)) frame = 'steel';
  else if (masonry && (!modern || r(2) < .28) || !modern && publicStair) frame = 'stone';
  else if (!modern || timber && !publicStair || crafted === 'tatami' || crafted === 'carved') frame = 'timber';
  else if (domestic && wealth > .61 && (year >= 1980 || renewed) && r(11) < .57) frame = 'folded';
  else if (d?.structure === 'concrete' || publicStair || levels > 3) frame = r(12) < .22 ? 'steel' : 'precast';
  else frame = r(9) < .73 ? 'timber' : 'steel';

  const wood = frame === 'timber', solid = frame === 'masonry' || frame === 'stone';
  // A step chest is a specialised piece of carpentry. A tall return over a
  // hallway or a busy public stair must never acquire one by accident.
  const chest = wood && domestic && levels === 2 && rise <= 3.9 && crafted === 'tatami' && (dense > .6 || r(25) < .42);
  const open = !wayfinding && !chest && (frame === 'folded' || frame === 'steel' || frame === 'cane' || wood && modern && r(3) < .32) ||
    frame === 'steel' && !!mill && levels <= 3;
  const runner = wood && !open && !chest && !publicStair && wet < .8 && (b?.heat ?? .4) < .76 && r(7) < .24 + .71 * wealth;
  const rail = frame === 'cane' ? 'cane' : solid && (glazed || earth || r(14) < .32) ? 'parapet' :
    wood && (chest || crafted === 'lattice' || modern && r(18) < .34) ? 'slat' : wood ? 'turned' : 'metal';
  const side = frame === 'folded' || solid || runner && r(16) < .6 ? 'lined' :
    !chest && (clinic || frame === 'precast' || wayfinding && r(21) < .47) ? 'screen' : 'open';
  const wear = clamp((d?.wear ?? b?.wear ?? .5 * r(8)) * (renewed ? .38 : 1) + .07 * wet);
  const trim = b?.coast && wet > .6 ? 'marine' : b?.hillside || wet > .73 ? 'ribbed' :
    year < 1960 && wealth > .41 || runner ? 'brass' : 'plain';
  // A request, never a claim about a finished floor. The spatial solve can
  // reject a shape on any property, including at an internal courtyard.
  let plan = 'return';
  if (chest) plan = 'straight';
  else if (!clinic && levels <= 3 && rise <= 3.9) {
    if (publicStair && levels === 2 && !mill && r(27) < .47) plan = 'fork';
    else if (levels === 2 && r(26) < (mill || chest || open ? .65 : .29)) plan = 'straight';
    else if (domestic && levels === 2 && r(28) < .51) {
      plan = wood && !open && !runner && (year < 1945 || dense > .72 || renewed) && r(51) < .58 ? 'winder' : 'elbow';
    }
    // The spiral turns through 270 degrees. Its exit does not align with
    // the next start, so keep this single-flight construction in duplexes.
    else if (domestic && levels === 2 && !runner && !chest && (wood || frame === 'steel') && r(29) < .41) plan = 'wind';
    else if (domestic && levels === 2 && frame === 'stone' && rail === 'metal' &&
      year < 1910 && !renewed && r(52) < .66) plan = 'wind';
  }
  // Target joinery in metres. The site solver may need the compact return.
  // Keep the grip height relative to the line through the tread nosings.
  const paint = wood && !open && !chest && crafted !== 'tatami' && crafted !== 'lattice' &&
    (renewed && year < 1945 || runner || r(32) < .48);
  const section = {
    rise: wayfinding ? .164 + .008 * r(43) : .169 + .015 * r(43),
    going: wayfinding ? .281 + .016 * r(44) : .249 + .027 * r(44),
    cap: .914 + r(45) * .049, spindle: .031 + r(46) * .007,
    post: .088 + r(47) * .018, board: .029 + .009 * r(48),
    trim: .019 + r(49) * .008, paint,
    cut: wood && (open || !chest && (rail === 'turned' || r(50) < .39))
  };
  return { version: STAIR_VERSION, seed, year, renewed, frame, rail, section, open: !!open, runner, chest, glazed,
    wayfinding, clinic, side, trim, wear, plan, eye: frame === 'folded' || r(30) < .49 };
}

// A request can be rejected at the door, in a garage or by the circulation
// solve. Only report installed features of the route that actually fitted.
export const stairCatalog = Object.freeze({
  carriage: 300003290, turret: 300003339, quarterTurn: 300003240,
  threeQuarter: 300003259, niche: 300002704, voussoir: 300001177, spandrelWall: 300002665,
  pilaster: 300002737, impost: 300001158,
  bullnose: 300003316, commode: 300003315, faceString: 300003343, wallString: 300003355, hanging: 300003320,
  stairs: 300003228, halfTurn: 300003232, halfpace: 300003233, dogleg: 300003235,
  flight: 300003291, step: 300003312, riser: 300003325, tread: 300003326, string: 300003340,
  landing: 300069164, stairwell: 300004324, handrail: 300002022, bracket: 300033605,
  baluster: 300003287, cap: 300003293, collar: 300003294, newel: 300003296, landingNewel: 300003299,
  staircase: 300451352, stairway: 300451353, railing: 300002018, nosing: 300003324, flier: 300003328,
  openString: 300003349, apron: 300003285, newelStairs: 300003273, drop: 300003295,
  openNewel: 300073855, stone: 300445245, spandrel: 300003321, carpet: 300186855, runner: 300186906,
  rods: 300033606, railBolt: 300051489, newelBolt: 300389660, wallLamp: 300037646, sconce: 300037589,
  flying: 300081551, geometrical: 300003271, straight: 300003256, quarterpace: 300003242,
  doubleReturn: 300073907, spiral: 300003243, solidNewel: 300003279, winder: 300003330, wreath: 300073952
});

// The reveal sits in the support under each return. Require enough
// thickness for the recess behind the supporting beam and side piers.
export function stairNiche(s) {
  if (s?.kind !== 'fork' || !(s.bay > 1.06 && s.run - s.bay > .48 && s.half - s.split > 1.23)) return false;
  const d = s.design;
  return !!d && !d.clinic && (d.frame === 'stone' && d.year < 1935 || d.frame === 'masonry' && d.glazed);
}

// Open timber flights show the actual bearer and bracket assembly. The
// width test applies to the individual flight, never to the whole shaft.
export function stairCarriage(s) {
  const d = s?.design;
  if (d?.frame !== 'timber' || !d.open || s.kind === 'wind' || s.kind === 'fork') return false;
  const width = s.kind === 'straight' ? 2 * s.half : s.kind === 'elbow' ? s.turn : s.half - (s.gap || 0);
  return width >= 1.2;
}

export function stairConcepts(s) {
  const d = s?.design;
  if (!s?.kind || d?.version !== STAIR_VERSION || !(s.levels >= 2 && s.steps > 0 && s.run > 0)) return [];
  const c = stairCatalog, turn = s.kind !== 'straight', wind = s.kind === 'wind';
  const ids = [c.stairs, c.staircase, c.stairway, c.flight, c.step, c.tread, c.landing, c.stairwell, c.handrail];
  if (wind) {
    ids.push(c.threeQuarter, c.spiral, c.solidNewel, c.winder, c.wreath);
    if (d.frame === 'stone') ids.push(c.turret, c.stone, c.riser);
  } else {
    ids.push(c.flier, c.nosing);
    if (!turn) ids.push(c.straight);
    else if (s.kind === 'elbow' && s.winders) ids.push(c.quarterTurn, c.winder);
    else if (s.kind === 'elbow') ids.push(c.quarterpace);
    else {
      ids.push(c.halfTurn, c.halfpace);
      if (s.kind === 'fork') ids.push(c.doubleReturn);
      else ids.push(s.kind === 'well' ? c.openNewel : c.dogleg);
    }
    if (!d.open) ids.push(c.riser);
    if (d.frame === 'timber') {
      ids.push(c.string, c.faceString);
      if (stairCarriage(s)) ids.push(c.carriage);
      if (s.roundStart) ids.push(c.commode, c.bullnose);
      if (s.wallLow || s.wallHigh) ids.push(c.wallString);
      if (d.section?.cut) ids.push(c.openString);
      if (d.side === 'lined' && !d.open) ids.push(c.apron);
      if (turn) ids.push(c.newelStairs);
    }
    if (d.side === 'lined' || s.wallLow || s.wallHigh) ids.push(c.bracket);
    if (d.frame === 'stone') ids.push(c.stone, c.spandrel);
    if (stairNiche(s)) ids.push(c.niche, c.voussoir, c.spandrelWall, c.pilaster, c.impost);
    if (d.runner) ids.push(c.carpet, c.runner, c.rods);
    if (turn) ids.push(c.wallLamp, c.sconce);
  }
  if (d.frame === 'folded') {
    ids.push(c.flying, c.hanging);
    if (turn) ids.push(c.geometrical);
  } else {
    ids.push(c.newel, c.landingNewel);
    if (d.rail === 'turned') {
      ids.push(c.cap, c.collar);
      if (turn && !wind && !s.winders) ids.push(c.drop);
    }
    if (d.rail === 'metal' && !wind) ids.push(c.railBolt, c.newelBolt);
  }
  if (d.rail !== 'parapet') ids.push(c.railing);
  if (d.rail !== 'parapet' && d.frame !== 'folded') ids.push(c.baluster);
  return ids.map(String);
}
