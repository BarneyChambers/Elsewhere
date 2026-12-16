// A drowned glacial valley on the far ocean shelf. A single signed shore
// drives the sea sheets, the exposed bedrock and the underwater trough.
import {
  add,
  centerBox,
  clamp,
  dir,
  dist2,
  line,
  mix,
  noise,
  normal,
  point,
  polygon,
  random,
  sub,
  unit
} from './math.js';
import { basinField, oceanSection } from './geography.js';

function fjordEase(t) {
  t = clamp(t);
  return t * t * (3 - 2 * t);
}

// The trunk glacier rounded the head and broadened towards open water.
// Keep the centre and half width single-valued along the valley so the
// waterway cannot pinch shut even at the tightest of the bends.
function fjordStation(site, s) {
  const { seed, bend, width } = site;
  const offset =
    bend * Math.sin(s / 363) +
    34 * Math.sin(s / 157) +
    15 * noise(seed, s / 100, 3.1) +
    5 * noise(seed + 1, s / 37, 2.1);
  const half =
    width +
    135 * fjordEase((-s - 1090) / 935) +
    27 * noise(seed + 2, s / 197, 2.2) +
    8 * noise(seed + 3, s / 58, 3.8) -
    43 * Math.exp(-(((s + 520) / 98) ** 2));
  return { offset, half };
}

function fjordShore(site, x, y) {
  const { p, u, v, seed, head } = site;
  const dx = x - p[0],
    dy = y - p[1];
  const s = dx * u[0] + dy * u[1],
    t = dx * v[0] + dy * v[1];
  const { offset, half } = fjordStation(site, Math.min(s, head));
  const b = t - offset;
  const bank = (s > head ? Math.hypot(b, s - head) : Math.abs(b)) - half;
  // The outer coast breaks into headlands and coves. The opening of the
  // trough cuts right across this coast, leaving a seaward sill below it.
  const outer =
    1520 -
    Math.sqrt((s * 0.57) ** 2 + t * t) +
    175 * noise(seed + 4, s / 667, t / 571) +
    77 * noise(seed + 5, s / 157, t / 233) +
    28 * noise(seed + 6, s / 72, t / 62);
  return { s, t, bank, outer, shore: Math.min(bank, outer) };
}

function fjordRise(site, q, x, y) {
  const { seed, lookout } = site,
    { s, t, bank, outer } = q;
  // Vertical fluting appears on steep faces. At the tops of the walls
  // several cirques and branching ridges replace the lower ledges.
  const flank = noise(seed + 7, s / 256, t / 340);
  const slot = Math.abs(noise(seed + 8, s / 77, t / 229));
  const ribs = noise(seed + 9, s / 23, t / 66);
  const face = bank * (1 + 0.27 * flank + 0.12 * ribs - 0.37 * Math.exp(-slot * 6));
  const lip = 85 + 47 * flank + 12 * ribs;
  const ramp = fjordEase((face - 6) / 25);
  const cliff = fjordEase((face - 54) / 142);
  const spur = 1 - Math.abs(noise(seed + 10, s / 337, t / 284));
  const ice = 1 - Math.abs(noise(seed + 11, s / 110, t / 129));
  const ridge = fjordEase((face - 145) / 445) * (119 + 294 * spur + 97 * ice);
  const wall = lip * ramp + cliff * (188 + 71 * flank + 67 * slot + 17 * ribs) + ridge;
  const outside = fjordEase(outer / (809 + flank * 150));
  const scree = noise(seed + 12, s / 8, t / 11);
  const rock = wall * outside + Math.min(q.shore, 24) * 0.15 + ramp * outside * (0.8 + 3 * cliff) * scree;
  // Retain a small level outcrop at the viewpoint, with an unbroken
  // sightline from its edge down into the basin.
  const rr = dist2(lookout, [x, y]);
  if (rr >= 170 ** 2) return rock;
  const along = (x - lookout[0]) * site.view[0] + (y - lookout[1]) * site.view[1];
  const outcrop = 93 + scree * 0.12;
  const apron = fjordEase((rr - 25) / 740);
  const ledge = mix(rock, outcrop, (1 - apron) * fjordEase(q.shore / 15));
  // At an outside bend the next rib can stand in front of the lookout.
  // A broad notch opens the ledge into the trough, even on that bank.
  const radius = Math.sqrt(rr);
  const notch = fjordEase((along - radius * 0.47) / 8) * fjordEase((170 - radius) / 70);
  return mix(ledge, Math.min(ledge, Math.max(3, outcrop - 1.84 * (along - 5))), notch);
}

export function fjordSample(site, x, y) {
  const b = site.box;
  if (x < b[0] || y < b[1] || x > b[2] || y > b[3]) return null;
  const q = fjordShore(site, x, y);
  const { shore, bank, outer, s, t } = q;
  if (outer < -235) return null;
  const wet = shore < 0;
  const height = wet ? 0 : fjordRise(site, q, x, y);
  let depth = 0,
    cover = 'water';
  if (wet) {
    const sill = 1 - 0.72 * Math.exp(-(((s + 1780) / 318) ** 2));
    depth = Math.min(275, -shore * 1.85) * (bank < 0 ? sill : 1);
  } else {
    const patch = noise(site.seed + 13, s / 42, t / 40);
    cover =
      height > 559 + 61 * patch
        ? 'snow'
        : shore < 6
          ? 'gravel'
          : height < 4 || (bank > 34 && bank < 55 && patch > -0.4)
            ? 'grassland'
            : 'bare_rock';
  }
  return { code: 'fjord', height, water: wet ? 'sea' : null, depth, cover, rock: 'granite', shore, bank };
}

function fjordSurvey(site) {
  const { p, u, v, head, id, name } = site;
  const at = (s, side = 0, d = 0) => {
    const { offset, half } = fjordStation(site, s);
    return add(add(p, u, s), v, offset + side * (half + d));
  };
  const centre = at(0),
    start = -1940;
  const steps = Array.from({ length: 201 }, (_, k) => mix(start, head, k / 200));
  const axis = (site.axis = steps.map(s => at(s)));
  const lookout = (site.lookout = at(-520, -1, 38));
  site.view = unit(sub(at(90), lookout));
  const features = (site.features = []);
  const info = part => ({ waterscape: { id, code: 'fjord', part, centre } });
  // Survey the full throat and both lower breaks of slope. The bay is
  // an annotation on the ocean, not a second inland water surface.
  const bank = side => steps.map(s => at(s, side, -1));
  const cap = [],
    h = at(head),
    radius = fjordStation(site, head).half - 1;
  for (let k = 1; k < 24; k++) {
    const a = (k * Math.PI) / 24;
    cap.push(add(add(h, u, radius * Math.sin(a)), v, -radius * Math.cos(a)));
  }
  features.push(
    polygon(
      id + '/inlet',
      bank(-1).concat(cap, bank(1).reverse()),
      { natural: 'bay', bay: 'fjord', name, tidal: 'yes' },
      { ...info('inlet'), tidal: true }
    )
  );
  const peaks = [];
  for (const side of [-1, 1]) {
    const edge = steps.slice(8).map(s => at(s, side, 36));
    features.push(line(id + '/cliff/' + side, edge, { natural: 'cliff', geological: 'granite' }, info('cliff')));
    let summit = null,
      top = 0;
    for (let s = -1400; s < head; s += 80)
      for (let d = 380; d < 920; d += 60) {
        const q = at(s, side, d);
        const elevation = fjordSample(site, ...q)?.height;
        if (elevation > top) {
          summit = q;
          top = elevation;
        }
      }
    peaks.push(top);
    features.push(
      point(
        id + '/peak/' + side,
        summit,
        { natural: 'peak', ele: top.toFixed(1), name: name + (side < 0 ? ' Horn' : ' Crown') },
        info('peak')
      )
    );
  }
  const depth = Math.round(Math.max(...axis.map(a => fjordSample(site, ...a).depth)));
  const facts = [
    ['Landform', 'Drowned glacial valley'],
    ['Inlet', ((head + radius - start) / 1000).toFixed(1) + ' km'],
    ['Narrowest reach', Math.round(Math.min(...steps.map(s => fjordStation(site, s).half)) * 2) + ' m'],
    ['Basin depth', depth + ' m'],
    ['High point', Math.round(Math.max(...peaks)) + ' m']
  ];
  const feature = point(
    id + '/lookout',
    lookout,
    {
      tourism: 'viewpoint',
      landform: 'fjord',
      name,
      ele: fjordSample(site, ...lookout).height.toFixed(1)
    },
    info('lookout')
  );
  feature.waterscape.facts = facts;
  features.push(feature);
  site.stops = [
    {
      group: 'Fjords',
      name,
      feature,
      p: lookout,
      look: at(90),
      pitch: -0.065,
      z: 13.4,
      icon: 'terrain',
      description:
        'Look inland along a flooded glacial trough between granite walls. The basin reaches ' +
        depth +
        ' m below the sea.'
    }
  ];
  return site;
}

function fjordFrame(w) {
  if (w._fjord !== undefined) return w._fjord;
  if (!w.earth?.ocean) return null;
  const seed = w.s + 64217,
    r = random(seed);
  const ocean = w.earth.ocean;
  // Use the opposite continental shelf from the alluvial deposits. Stay
  // well outside the open shipping channel and clear of the original land.
  const y = -r(0.1, 0.26) * ocean.h;
  const { centre, width } = oceanSection(w, y);
  const p = ocean.at(centre - width + r(219000, 302000), y);
  if (basinField(w, ...p) > -0.08) return (w._fjord = null);
  const u = dir(ocean.angle + r(-0.95, 0.95)),
    v = normal(u);
  const name = r.pick(['Varden', 'Skeld', 'Hest', 'Rime', 'Kaldvik', 'Eyr', 'Brand', 'Tarn']) + ' Fjord';
  return (w._fjord = {
    id: 'fjord',
    name,
    seed,
    p,
    u,
    v,
    box: centerBox(p, 3700),
    head: r(1030, 1320),
    width: r(149, 184),
    bend: r(99, 137)
  });
}

export function fjordCoast(w) {
  const site = fjordFrame(w);
  return site && !site.features ? fjordSurvey(site) : site;
}

export function fjordMargin(w, x, y, raw, height = false) {
  if (raw >= 0 || x > -1500000) return raw;
  const site = fjordFrame(w);
  if (!site || Math.abs(x - site.p[0]) > 3700 || Math.abs(y - site.p[1]) > 3700) return raw;
  const q = fjordShore(site, x, y),
    d = q.shore;
  if (d < -210) return raw;
  if (height && d > 0) return fjordRise(fjordCoast(w), q, x, y);
  // Stay below settlement thresholds. Match the unmodified ocean away
  // from shore while keeping a linear field for coastline interpolation.
  const margin = Math.max(raw, Math.min(0.009, d / 21800));
  return d < -145 ? mix(raw, margin, (d + 210) / 65) : margin;
}
