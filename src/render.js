import { isShire } from './shires.js';
import { fallNames } from './falls.js';
import { karstContours } from './karst.js';
import { cargoStacks, cargoPalette } from './port.js';
// A fast, client-side interpretation of selected Carto layers. For the complete
// stylesheets and the production renderer use the separate carto/ export path.
import {
  add,
  rectangle,
  pad,
  hits,
  inside,
  contains,
  area,
  centroid,
  dist,
  clamp,
  mix,
  lerp,
  length,
  along,
  Grid,
  hash,
  key,
  centerBox,
  segDist2
} from './math.js';
import { metersPerPixel } from './world.js';
import { nationalLand } from './politics.js';
import { colors as C, widths, icons, shopIcons } from './style.js';

const landmarkGlyphs = {
  palace:
    'M2 21H22M4 21V8H2V4h2v1h2V4h2v4H7v3h3V6l2-3 2 3v5h3V8h-1V4h2v1h2V4h2v4h-2v13M10 21v-4a2 2 0 0 1 4 0v4M7 14v2m10-2v2',
  observation_tower: 'M12 2v3M10 5h4c.3 5 1.8 10.7 6 16h-4a4 4 0 0 0-8 0H4c4.2-5.3 5.7-11 6-16ZM6 15h12M8 10h8',
  residence: 'M2 21h20M3 21V10h18v11M6 10l6-5 6 5M12 5V2h4M6 14v3m12-3v3m-8 4v-7h4v7',
  museum: 'M2 21h20M3 18h18M3 8l9-5 9 5ZM6 11v7m4-7v7m4-7v7m4-7v7',
  opera_house: 'M2 21h20M4 21V10h16v11M6 10a6 6 0 0 1 12 0m-6-6V2M8 21v-4a4 4 0 0 1 8 0v4',
  monument: 'M3 21h18M6 21v-4h12v4M9 17l1-12 2-3 2 3 1 12M9 13h6'
};
const roadOrder = [
  'track',
  'footway',
  'cycleway',
  'path',
  'service',
  'living_street',
  'residential',
  'unclassified',
  'tertiary',
  'secondary',
  'primary',
  'trunk',
  'motorway_link',
  'motorway'
];
const major = ['motorway', 'trunk', 'primary', 'secondary'];
const palette = {
  scree: ['#ede6dd', '#baa995'],
  glacier: ['#f9fcff', '#cbdfe5'],
  sand: ['#f6e5c2', '#ebd9b6'],
  bare_rock: ['#dedbd6', '#cbc4bc'],
  scrub: ['#d2dfb1', '#aab58e'],
  heath: ['#dedec9', '#b0bca4'],
  wetland: ['#badbc9', '#90b4aa'],
  grassland: ['#d7e7bf', '#bacda8'],
  aerodrome: [C['transportation-area'], '#858b99'],
  heliport: [C['transportation-area'], '#858b99'],
  helipad: ['#8997ac', '#61738c'],
  formerAirfield: ['#d3dabe80', '#979c88'],
  unpavedApron: ['#ddcdb3', '#bca98c'],
  grassApron: ['#bfdaa5', '#9bbe83'],
  infield: ['#d6e5be', '#bdcfa7'],
  dryInfield: ['#f4e5c7', '#dbceb1'],
  apron: [C.apron, '#b9b9c8'],
  military: ['#f3dfd8', '#dd6969'],
  districtWood: [C.forest, '#9abd8b'],
  field: [C.farmland, C['farmland-line']],
  farmland: [C.farmland, C['farmland-line']],
  farmyard: [C.farmyard, C['farmyard-line']],
  meadow: [C.grass, '#acc98f'],
  park: [C.park, '#8abe92'],
  allotments: [C.allotments, '#b4c7a6'],
  pitch: [C.pitch, '#65b796'],
  recreation_ground: ['#d4fed8', '#a3c597'],
  playground: ['#ccfff1', '#93c5b8'],
  garden: [C.grass, '#b1cf93'],
  grass: [C.grass, '#b0ce8b'],
  vineyard: [C.orchard, '#9dc493'],
  orchard: [C.orchard, '#9dc493'],
  wood: [C.forest, '#9abd8b'],
  forest: [C.forest, '#9abd8b'],
  residential: [C.residential, C['residential-line']],
  retail: [C.retail, C['retail-line']],
  commercial: [C.commercial, C['commercial-line']],
  industrial: [C.industrial, C['industrial-line']],
  religious: ['#d0d0d0', '#aaa'],
  village: ['#e4e8d3', '#bdc7af'],
  pasture: ['#c4dda2', '#9ebd85'],
  school: [C.societal_amenities, '#c9b875'],
  university: ['#e2eace', '#8d9870'],
  hospital: [C.societal_amenities, '#c9b875'],
  parking: [C.parking, '#bbb'],
  water: [C['water-color'], '#8db8ca'],
  estate: ['#d1efbf', '#a8c79c'],
  paving: ['#efe9df', '#cec7bf'],
  flowers: ['#e6c4c2', '#c89193'],
  lawn: ['#b6e3a2', '#8ebb87'],
  stone: ['#c5b3a6', '#806e64'],
  monument: ['#cfad94', '#967863'],
  building: [C['building-fill'], '#b9a99c'],
  landmark: ['#c9bdb1', '#a99888']
};
// At street scale let neighbouring roofs share muted local materials. Zooms
// 14–15 share one compact fill, so large towns still read as a single mass.
const roofColors = {
  slate: '#c5c8cd',
  metal: '#c9d0cf',
  roof_tiles: '#dfc4b4',
  concrete: '#d8d3cb'
};
const order = [
  'sand',
  'bare_rock',
  'scree',
  'glacier',
  'scrub',
  'heath',
  'wetland',
  'grassland',
  'farmland',
  'meadow',
  'pasture',
  'farmyard',
  'orchard',
  'vineyard',
  'wood',
  'forest',
  'residential',
  'village',
  'retail',
  'commercial',
  'industrial',
  'districtWood',
  'aerodrome',
  'heliport',
  'formerAirfield',
  'infield',
  'dryInfield',
  'military',
  'apron',
  'unpavedApron',
  'grassApron',
  'helipad',
  'allotments',
  'university',
  'recreation_ground',
  'park',
  'pitch',
  'school',
  'hospital',
  'religious',
  'parking',
  'playground',
  'grass',
  'garden',
  'estate',
  'paving',
  'lawn',
  'flowers',
  'water',
  'building',
  'landmark',
  'stone',
  'monument'
];
// The same surface controls the apron and its connecting taxiways.
// Water lanes carry chart lines only. Former runways keep their physical
// fragments without centre lines or a live airport symbol.
const fieldSurfaces = {
  grass: ['#a4c583', '#87ad70'],
  gravel: ['#c6bbaa', '#a69b88'],
  compacted: ['#d2bc9c', '#ae9575'],
  dirt: ['#d6b18d', '#b59679'],
  earth: ['#d6b18d', '#b59679'],
  sand: ['#edcf98', '#c8aa77'],
  snow: ['#f9fdff', '#a6bdc6'],
  ice: ['#d7f0f6', '#89b2c0']
};
function paintAirLink(f, kind, px, z, stroke) {
  if (f.tags['disused:aeroway'] === 'runway') {
    if (kind === 'runway' && z >= 12) {
      const width = Math.max(1, px * Number(f.tags.width || 18));
      stroke([f], '#b7b8a3', width);
      if (z >= 15) stroke([f], '#c5c6b2', width * 0.83);
    }
    return true;
  }
  if (f.tags.aeroway !== kind) return true;
  const surface = f.tags.surface;
  const turf = fieldSurfaces[surface];
  if (!turf || kind === 'parking_position') return false;
  const width = Math.max(1.3, px * Number(f.tags.width || 9));
  if (z >= 13) stroke([f], turf[1], width + 1.2);
  stroke([f], turf[0], width);
  return true;
}
function paintLandingPads(ctx, pads, project, px) {
  if (!pads?.length) return;
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const f of pads) {
    const c = centroid(f.p),
      [x, y] = project(c);
    const r = px * Math.min(...f.p.map((q, i) => Math.sqrt(segDist2(c, q, f.p.at(i - 1)))));
    if (r < 3.5) continue;
    ctx.beginPath();
    ctx.arc(x, y, r * 0.82, 0, 2 * Math.PI);
    ctx.lineWidth = clamp(r * 0.08, 0.8, 4);
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.fillStyle = '#fff';
    ctx.font = 'bold ' + Math.round(r * 1.26) + 'px sans-serif';
    ctx.fillText('H', x, y + r * 0.06);
  }
  ctx.restore();
}
function fillType(f) {
  if (f.aviation?.status === 'disused') return 'formerAirfield';
  if (f.tags.aeroway === 'apron' && fieldSurfaces[f.tags.surface])
    return f.tags.surface === 'grass' ? 'grassApron' : 'unpavedApron';
  if (f.surface === 'infield') return f.tags.natural === 'sand' ? 'dryInfield' : 'infield';
  if (f.landmark) return 'monument';
  if (f.site && palette[f.surface]) return f.surface;
  if (f.surface === 'districtGreen' && f.tags.natural === 'wood') return 'districtWood';
  const t = f.tags;
  if (isShire(f)) {
    if (t.landuse === 'religious') return 'lawn';
    if (t.landuse === 'flowerbed') return 'flowers';
    if (t.landuse === 'residential') return 'village';
    if (t.meadow === 'pasture') return 'pasture';
  }
  return t.building
    ? t.building === 'church'
      ? 'landmark'
      : 'building'
    : t.natural || t.landuse || t.leisure || t.amenity || t.aeroway;
}
const symbolCache = new Map();
// Select by the place's explicit tags. The shape of the building and local
// language alone cannot tell the renderer how a site is used.
const worshipMarkers = new Map([
  ['christian', 'christian'],
  ['muslim', 'muslim'],
  ['hindu', 'hinduist'],
  ['buddhist', 'buddhist'],
  ['shinto', 'shintoist']
]);
export function poiSymbol(t) {
  if (t.man_made === 'water_well' && t.pump === 'manual') return ['water_well', C['amenity-brown']];
  if (t.amenity === 'place_of_worship') {
    return [worshipMarkers.get(t.religion) || 'place_of_worship', C['religious-icon']];
  }
  if (t.railway === 'subway_entrance') return ['entrance', C['transportation-icon']];
  const ico = t.shop || t.tourism || t.amenity || (t.highway === 'bus_stop' ? 'bus_stop' : t.railway);
  const col = t.shop
    ? C['shop-icon']
    : t.railway || ['aerodrome', 'parking', 'bus_stop', 'hotel'].includes(ico)
      ? C['transportation-icon']
      : ['bar', 'restaurant', 'ice_cream', 'fast_food', 'cafe', 'pub'].includes(ico)
        ? C['gastronomy-icon']
        : ['dentist', 'doctors', 'pharmacy', 'hospital'].includes(ico)
          ? C['health-color']
          : C['amenity-brown'];
  return [ico, col];
}
function iconImage([name, col]) {
  const id = name + col;
  if (!icons[name]) return null;
  if (!symbolCache.has(id)) {
    const data = icons[name].replace('<svg ', '<svg fill="' + col + '" ').replace(/#000000/g, col);
    const image = new Image();
    image.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(data);
    symbolCache.set(id, image);
  }
  return symbolCache.get(id);
}
export async function loadSymbols() {
  const arr = [];
  function preload(tags) {
    const im = iconImage(poiSymbol(tags));
    if (im) arr.push(im.decode().catch(() => {}));
  }
  const special = new Set(['entrance', 'place_of_worship', ...worshipMarkers.values()]);
  for (const n of Object.keys(icons)) {
    if (special.has(n)) continue;
    // Each upstream symbol has exactly one role and one palette.
    preload(shopIcons.includes(n) ? { shop: n } : { amenity: n });
  }
  preload({ railway: 'subway_entrance' });
  preload({ amenity: 'place_of_worship' });
  for (const religion of worshipMarkers.keys()) preload({ amenity: 'place_of_worship', religion });
  return Promise.all(arr);
}
function atZoom(data, z) {
  if (!data) return 0;
  for (let i = Math.floor(z); i >= 0; i--) if (data[i] != null) return data[i];
  return 0;
}
function roadPaint(cls, z, deck) {
  const data = widths[cls] || widths.residential;
  const whole = atZoom(data.line_width, z);
  if (!whole) return null;
  let w = whole * 2 ** ((z - Math.floor(z)) * 0.58),
    edge = atZoom(data[deck ? 'bridge_casing_width' : 'casing_width'], z);
  if (z > 19) w = whole * 2 ** ((z - 19) * 0.7);
  if (cls === 'motorway_link') cls = 'motorway';
  const important = major.includes(cls),
    low = z < 12;
  let color = important
    ? C[cls + (low ? '-low-zoom' : '-fill')]
    : cls === 'living_street'
      ? C['living-street-fill']
      : '#fff';
  let stroke = deck
    ? '#424040'
    : important
      ? C[cls + (low ? '-low-zoom-casing' : '-casing')]
      : cls === 'tertiary'
        ? '#8f8f8f'
        : '#b9b9b9';
  if (low && important && z >= 9) edge = 0.2;
  if (low && cls === 'tertiary' && z >= 11) {
    // Ease collectors into the street-scale stroke. The narrower grey
    // connections stay visible beneath this white network.
    w = mix(whole * 2 ** 0.58, atZoom(data.line_width, 12), z - 11);
    edge = mix(0.08, atZoom(data[deck ? 'bridge_casing_width' : 'casing_width'], 12), z - 11);
  } else if (low && !important) color = '#b6b6b6';
  if (z < 13 && z >= 12 && ['residential', 'unclassified'].includes(cls)) {
    color = '#aaa';
    edge = 0;
  }
  return { w, edge, stroke, color };
}
const textures = new Map();
function texture(ctx, cls, sx, sy) {
  const tree = cls === 'wood' || cls === 'forest',
    restricted = cls === 'military';
  if (!textures.has(cls)) {
    const el = document.createElement('canvas'),
      size = tree ? 63 : ['wetland', 'scrub', 'scree', 'bare_rock', 'heath', 'grassland'].includes(cls) ? 89 : 20;
    el.width = el.height = size;
    const c = el.getContext('2d');
    c.strokeStyle = 'rgba(68,130,59,.44)';
    c.fillStyle = 'rgba(74,130,64,.48)';
    c.lineWidth = 0.85;
    if (restricted) {
      c.lineWidth = 2;
      c.strokeStyle = '#dc565679';
      c.beginPath();
      for (let i = -10; i <= 20; i += 10) {
        c.moveTo(i, 0);
        c.lineTo(i + 20, 20);
      }
      c.moveTo(-20, 0);
      c.lineTo(0, 20);
      c.stroke();
    } else if (tree)
      for (const [x, y] of [
        [9, 9],
        [38, 43],
        [57, 19],
        [14, 53],
        [30, 23]
      ]) {
        c.beginPath();
        c.moveTo(x, y + 4);
        c.lineTo(x, y + 2);
        c.stroke();
        c.beginPath();
        c.arc(x, y, 2.35, 0, Math.PI * 2);
        c.stroke();
      }
    else if (size === 89) {
      const clumps = [
        [11, 12],
        [36, 19],
        [69, 7],
        [24, 49],
        [13, 75],
        [62, 39],
        [44, 68],
        [78, 77],
        [78, 57]
      ];
      c.strokeStyle =
        cls === 'wetland' ? '#388f967d' : cls === 'scree' || cls === 'bare_rock' ? '#8b827460' : '#67915883';
      for (const [x, y] of clumps) {
        c.beginPath();
        if (cls === 'wetland') {
          c.moveTo(x - 5, y + 2);
          c.lineTo(x + 5, y + 2);
          c.moveTo(x - 2, y + 4);
          c.lineTo(x + 3, y + 4);
          c.moveTo(x, y + 1);
          c.lineTo(x - 2.5, y - 2);
          c.moveTo(x, y + 1);
          c.lineTo(x + 0.6, y - 4);
          c.moveTo(x, y + 1);
          c.lineTo(x + 3, y - 1);
        } else if (cls === 'scrub' || cls === 'heath' || cls === 'grassland') {
          const h = cls === 'scrub' ? 3 : 1.75;
          c.moveTo(x - h, y);
          c.lineTo(x, y + h);
          c.lineTo(x + h, y);
          c.moveTo(x, y + h);
          c.lineTo(x - 0.5, y - 0.75);
        } else if (cls === 'scree') {
          c.moveTo(x - 2, y + 1);
          c.lineTo(x - 1, y - 2);
          c.lineTo(x + 2, y + 1);
          c.closePath();
          c.moveTo(x + 5, y - 3);
          c.lineTo(x + 6, y - 3);
        } else {
          c.moveTo(x - 2, y + 0.8);
          c.lineTo(x, y - 1);
          c.lineTo(x + 2, y + 1);
          c.lineTo(x + 4, y - 2);
        }
        c.stroke();
      }
    } else if (cls === 'vineyard') {
      c.beginPath();
      c.moveTo(0, 20);
      c.lineTo(20, 0);
      c.moveTo(-10, 20);
      c.lineTo(10, 0);
      c.moveTo(10, 20);
      c.lineTo(30, 0);
      c.stroke();
    } else
      for (const [x, y] of [
        [5, 5],
        [15, 5],
        [5, 15],
        [15, 15]
      ]) {
        c.beginPath();
        c.arc(x, y, 1.35, 0, Math.PI * 2);
        c.fill();
      }
    textures.set(cls, el);
  }
  const el = textures.get(cls),
    pat = ctx.createPattern(el, 'repeat');
  pat.setTransform(new DOMMatrix().translate(sx % el.width, sy % el.height));
  return pat;
}
// The canvas and feature inspector must agree when a layer is hidden.
// Separate a rail line from its station, a bus stop from its street and
// a business marker from the building that contains it.
function enabledOnMap(f, layers) {
  const t = f.tags;
  if(f.formation) return f.kind==='point' ? layers.pois!==false :
    t.water ? layers.waterways!==false : layers.land!==false && layers.terrain!==false;
  if (f.isle) {
    if (t.place) return layers.labels !== false;
    if (t.highway || t.railway || t.aerialway || t['area:highway']) return layers.roads !== false;
    if (t.building || t.entrance) return layers.buildings !== false;
    if (t.water || t.waterway || t.natural === 'water') return layers.waterways !== false;
    return f.kind === 'point' ? layers.pois !== false : layers.land !== false;
  }
  if (f.waterscape) {
    if (f.kind === 'point') return layers.pois !== false;
    if (t.waterway || t.natural === 'water' || t.natural === 'bay') return layers.waterways !== false;
    return layers.land !== false;
  }
  if (f.canyon) {
    const { part } = f.canyon;
    if (f.kind === 'point' && layers.pois === false) return false;
    if (part === 'wash' || part === 'bank') return layers.waterways !== false;
    if (part === 'trail') return layers.roads !== false;
    return layers.land !== false && layers.terrain !== false;
  }
  if (f.yard) {
    if (f.tags.highway) return layers.roads !== false;
    if (f.yard.type === 'lot' || f.kind === 'line') return layers.land !== false;
    return layers.buildings !== false;
  }
  if (f.abbey || f.ghost) {
    if (t.building) return layers.buildings !== false;
    if (f.kind === 'area') return layers.land !== false;
  }
  if (f.polder) {
    if (t.waterway || ['boat', 'pipe', 'outfall'].includes(f.polder.kind)) return layers.waterways !== false;
    if (t.building) return layers.buildings !== false;
    if (f.kind === 'area') return layers.land !== false;
  }
  if (f.hydro && (t.water || t.waterway || t.man_made)) return layers.waterways !== false;
  if (f.hydro && t.power && !t.building) return layers.land !== false;
  if (f.port && f.kind === 'area')
    return t.building || f.port.kind === 'shed' ? layers.buildings !== false : layers.land !== false;
  if (f.delta) return f.kind === 'area' ? layers.land !== false : layers.waterways !== false;
  if (f.karst)
    return f.karst.stream || t.waterway
      ? layers.waterways !== false
      : layers.land !== false && layers.terrain !== false;
  if (f.transit) return layers.roads !== false;
  if (layers.waterways === false && (t.waterway || t.water === 'river' || t.water === 'plunge_pool')) return false;
  if (f.kind === 'line') {
    if (t.highway || t.railway || t.aeroway || t['disused:aeroway'] || t.route === 'ferry')
      return layers.roads !== false;
    if (t.barrier) return layers.land !== false;
    return true;
  }
  if (f.kind === 'area' && !t.building && (t.aeroway || t['disused:aeroway'])) return layers.land !== false;
  if (f.kind !== 'point') return true;
  if (t.place || t.waterway === 'waterfall') return true;
  if (t.natural === 'tree') return layers.land !== false;
  if (t.natural === 'peak') return layers.land !== false && layers.terrain !== false;
  if (
    (t.highway && t.highway !== 'bus_stop') ||
    t.railway === 'buffer_stop' ||
    (t.barrier === 'gate' && f.posts) ||
    t.entrance
  )
    return layers.roads !== false;
  return layers.pois !== false;
}
// Transparent bays retain the coastal relief. A dashed blue line marks
// the high-water limits even when the low-water view is selected.
function drawWaterscapes(ctx, features, project, px, stage = null) {
  const colours = {
    bar: '#ded2b5', bank: '#88c3dd', oxbow: '#74b6cb', levee: '#c9d59b',
    meadow: '#cee2ae', backswamp: '#91c2aa', reeds: '#90b399', mudflat: '#c6b59a',
    saltmarsh: '#a6c7a3', marsh_edge: '#9eb59c', spit: '#f3dfae', tombolo: '#efd999',
    tied_island: '#bcb7ae', lagoon: '#53c7bb80', inlet: '#2c83a76b', estuary: '#57b3bb85'
  };
  ctx.save();
  ctx.lineJoin = 'round';
  const order = f => f.tags.natural === 'bay' ? 0 : f.kind === 'area' ? 1 : 2;
  for (const f of features.slice().sort((a, b) => order(a) - order(b))) {
    const { part, inundation } = f.waterscape;
    if (stage !== null && !(inundation <= stage)) continue;
    ctx.beginPath();
    if (f.kind === 'point') {
      ctx.arc(...project(f.p[0]), part === 'peak' ? 3.3 : 5, 0, Math.PI * 2);
      ctx.fillStyle = part === 'peak' ? '#846c5b' : '#155c75';
      ctx.strokeStyle = 'white';
      ctx.lineWidth = 2;
      ctx.fill();
    } else {
      for (const p of f.p) ctx.lineTo(...project(p));
      if (f.kind === 'area') {
        ctx.closePath();
        ctx.fillStyle = stage !== null ? '#489fbed9' : colours[part] || '#afc9aa';
        ctx.fill();
        ctx.strokeStyle = inundation ? '#427e91' : '#31565451';
        ctx.lineWidth = inundation ? 1 : 0.7;
        if (inundation) ctx.setLineDash([4, 3]);
      } else {
        const cliff = part === 'cliff';
        ctx.lineWidth = cliff ? 2.2 : Math.max(1.3, (f.width || 2) * px * 0.48);
        ctx.strokeStyle = cliff ? '#806f63' : part === 'thread' ? '#82bdda' : '#498eae80';
      }
    }
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.restore();
}
export function renderMap(ctx, features, camera, opts = {}) {
  const { x, y, z, w, h } = camera,
    px = 1 / metersPerPixel(z),
    zoom = Math.floor(z),
    layers = opts.layers || {};
  const keep = pad([x - (w / px) * 0.5, y - (h / px) * 0.5, x + (w / px) * 0.5, y + (h / px) * 0.5], 135 / px);
  const X = v => (v - x) * px + w / 2,
    Y = v => (v - y) * px + h / 2,
    project = p => [X(p[0]), Y(p[1])];
  const areas = {},
    roads = {},
    rivers = [],
    rail = [],
    platformEdges = [],
    buffers = [],
    trees = [],
    furniture = [],
    roadMarkings = [],
    marineAreas = [],
    marine = [],
    quayRoads = [],
    hydroWorks = [],
    reclaimed = [],
    yardSites = [],
    historicSites = [],
    dockCargo = [],
    cranes = [],
    subways = [],
    places = [],
    pois = [],
    boundaries = [],
    sea = [],
    hedges = [],
    gates = [],
    labels = [],
    addresses = [],
    summitLabels = [],
    fallLabels = [],
    reserves = [],
    airways = [],
    waterLanes = [],
    facilities = [],
    turns = [],
    junctions = [],
    ferries = [],
    landmarks = [];
  const group = (list, k, f) => (list[k] ??= []).push(f);
  ctx.save();
  // Pixel-aligned pans may reuse the previous unlabelled map. Keep labels
  // independent so collision decisions always see the whole new viewport.
  const previous = opts.reuse;
  let interior = null;
  if (previous) {
    const { dx, dy, width, height, canvas } = previous;
    ctx.drawImage(canvas, dx, dy, width, height);
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, w, h);
    ctx.rect(dx, dy, width, height);
    ctx.clip('evenodd');
    const margin = 24;
    interior = [
      x + (dx - w / 2 + margin) / px,
      y + (dy - h / 2 + margin) / px,
      x + (dx + width - w / 2 - margin) / px,
      y + (dy + height - h / 2 - margin) / px
    ];
  }
  const covered = b =>
    interior && b[0] >= interior[0] && b[1] >= interior[1] && b[2] <= interior[2] && b[3] <= interior[3];
  ctx.fillStyle = C['land-color'];
  ctx.fillRect(0, 0, w, h);
  const relief = opts.relief || (opts.world ? opts.world.terrainRaster(keep, z) : null);
  if (relief && layers.land !== false && layers.terrain !== false) {
    const a = relief,
      c = document.createElement('canvas');
    c.width = a.width;
    c.height = a.height;
    c.getContext('2d').putImageData(new ImageData(a.data, a.width, a.height), 0, 0);
    ctx.save();
    ctx.globalAlpha = clamp((14.55 - z) * 0.24, 0.74, 1);
    ctx.drawImage(c, X(a.x), Y(a.y), a.step * a.width * px, a.step * a.height * px);
    ctx.restore();
  }
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const islandRecords = [], sediment = [], landformCharts = [],
    surveys = [],
    canyons = [],
    karst = [],
    terraces = [],
    transit = [];
  for (const f of features) {
    if (!hits(keep, f.box) || !enabledOnMap(f, layers)) continue;
    const t = f.tags;
    if (f.formation) {
      landformCharts.push(f);
      continue;
    }
    if (f.isle) {
      islandRecords.push(f);
      continue;
    }
    if (f.waterscape) {
      surveys.push(f);
      continue;
    }
    if (f.canyon) {
      canyons.push(f);
      continue;
    }
    if (f.yard && !t.highway) {
      yardSites.push(f);
      continue;
    }
    if (f.abbey) {
      historicSites.push(f);
      if (f.kind === 'area' && !t.building) continue;
    }
    if (f.ghost) {
      historicSites.push(f);
      if (f.kind === 'area' || t.railway === 'abandoned') continue;
    }
    if (f.polder) {
      reclaimed.push(f);
      if (
        [
          'boat',
          'pipe',
          'ditch',
          'drain',
          'canal',
          'waterbus',
          'isle',
          'mill',
          'landing',
          'town',
          'quay'
        ].includes(f.polder.kind)
      )
        continue;
    }
    if (f.hydro) {
      hydroWorks.push(f);
      if (['grid', 'intake', 'dam', 'penstock', 'spillway', 'outlet'].includes(f.hydro.kind)) continue;
    }
    if (f.delta) {
      sediment.push(f);
      continue;
    }
    if (f.karst && t.natural !== 'peak') {
      karst.push(f);
      continue;
    }
    if (f.transit) {
      transit.push(f);
      continue;
    }
    if (f.port && !['deck', 'crane', 'access', 'door'].includes(f.port.kind)) {
      dockCargo.push(f);
      continue;
    }
    if (f.propertyId && f.kind === 'line') continue;
    if (f.split && z >= 16 && layers.buildings !== false) terraces.push(f);
    if ((t.aeroway || t['disused:aeroway']) && f.kind === 'line') {
      if (layers.roads !== false) (t.surface === 'water' ? waterLanes : airways).push(f);
      continue;
    }
    if (t.aeroway === 'gate') {
      facilities.push(f);
      continue;
    }
    if (
      (f.aviation || t.aeroway === 'aerodrome' || t.aeroway === 'heliport' || t.landuse === 'military') &&
      layers.land !== false
    )
      facilities.push(f);
    if (f.aviation?.surface === 'water') continue;
    if (f.landmark) {
      if (layers.pois !== false) landmarks.push(f);
      if (f.kind === 'point' || layers.buildings === false) continue;
    }
    if (f.surface === 'stone' && layers.buildings === false) continue;
    if (t.man_made === 'crane') {
      if (z >= 14) cranes.push(f);
      continue;
    }
    if (t.tidal === 'yes' && f.kind === 'area') {
      if (layers.land !== false && z >= 12) marineAreas.push(f);
      continue;
    }
    if (
      t.man_made === 'pier' ||
      t.man_made === 'breakwater' ||
      t.man_made === 'lighthouse' ||
      t.natural === 'beach' ||
      t.leisure === 'marina' ||
      t.amenity === 'ferry_terminal'
    ) {
      if (f.kind === 'area') marineAreas.push(f);
      else marine.push(f);
      continue;
    }
    if (f.kind === 'area') {
      if (t.boundary === 'protected_area') {
        if (layers.land !== false && layers.boundaries !== false && !layers.languages) reserves.push(f);
        continue;
      }
      const cls = fillType(f);
      if (t.building) {
        if (layers.buildings === false || z < (t.aeroway || f.landmark ? 12 : f.campus ? 13 : 14)) continue;
        if (f.campus && z >= 15.5) labels.push(f);
        if (z >= 17 && t['addr:housenumber']) addresses.push(f);
      }
      if (f.surface === 'sea') sea.push(f);
      else if (t.natural === 'water' || t.building || f.landmark || layers.land !== false) group(areas, cls, f);
      if ((['park', 'hospital', 'school', 'university'].includes(cls) || (cls === 'grass' && isShire(f))) && t.name) labels.push(f);
      if (t.amenity === 'place_of_worship' || (t.amenity === 'parking' && z >= 16)) pois.push(f);
      if (t.water === 'lake' && t.name && z >= 14) labels.push(f);
    } else if (f.kind === 'line') {
      if (f.quay) quayRoads.push(f);
      else if (t.highway) {
        // Keep the tier-zero network joined at the scale where its trunks
        // appear. The short motorway approaches share that network, while
        // town links wait for z7 and local primary streets for z8.
        if (
          z >= 6 &&
          z < 8 &&
          t.highway === 'primary' &&
          f.tier <= 1 &&
          (z >= 7 || f.tier === 0 || f.id.endsWith('/access'))
        ) {
          group(roads, 'regional', f);
          continue;
        }
        if (z >= 7 && z < 9 && (f.atlasConnector || (t.highway === 'secondary' && f.tier === 1 && f.from))) {
          group(roads, 'townLinks', f);
          continue;
        }
        const support = z < 12 && (f.overviewLink || f.bank) && t.highway !== 'tertiary';
        group(roads, support ? 'overview' : (t.bridge ? 'b' : 'g') + t.highway, f);
      } else if (t.railway === 'subway') subways.push(f);
      else if (t.railway === 'platform_edge') platformEdges.push(f);
      else if (t.railway) rail.push(f);
      else if (t.waterway) rivers.push(f);
      else if (t.route === 'ferry') ferries.push(f);
      else if (t.boundary) boundaries.push(f);
      else if (t.barrier) hedges.push(f);
    } else if (t.natural === 'tree') trees.push(f);
    else if (t.natural === 'peak') {
      if (layers.land !== false && layers.terrain !== false) summitLabels.push(f);
    } else if (t.waterway === 'waterfall') fallLabels.push(f);
    else if (t.barrier === 'gate' && f.posts) gates.push(f);
    else if (t.railway === 'buffer_stop') buffers.push(f);
    else if (t.highway === 'turning_circle') turns.push(f);
    else if (t.highway === 'motorway_junction') junctions.push(f);
    else if (t.place) places.push(f);
    else if (
      f.ramp || f.cycleSign || t.entrance ||
      t.highway === 'street_lamp' ||
      t.highway === 'crossing' ||
      t.highway === 'traffic_signals'
    )
      furniture.push(f);
    else pois.push(f);
  }
  // Chrome can rescan every earlier contour when closing one more polygon
  // on a long canvas path. Build short pieces, then append them in order.
  // Paint once per original batch so adjoining edges still share the same
  // antialiasing, winding rule, outline and pattern.
  function contours(large) {
    const split = large && typeof globalThis.Path2D?.prototype?.addPath === 'function';
    let batch,
      part,
      count = 0;
    return {
      next() {
        if (!split) return ctx;
        if (count === 24) {
          batch ??= new Path2D();
          batch.addPath(part);
          part = null;
          count = 0;
        }
        count++;
        return (part ??= new Path2D());
      },
      finish() {
        if (batch) batch.addPath(part);
        const path = batch || part;
        batch = part = null;
        count = 0;
        return path;
      }
    };
  }
  function trace(ps, closed = false, path = ctx) {
    const p = ps[0];
    path.moveTo(X(p[0]), Y(p[1]));
    for (let i = 1; i < ps.length; i++) path.lineTo(X(ps[i][0]), Y(ps[i][1]));
    if (closed) path.closePath();
  }
  function stroke(list, color, width, dash = null) {
    if (!list?.length || width < 0.025) return;
    ctx.beginPath();
    for (const f of list) if (!f.box || !covered(f.box)) trace(f.p);
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    if (dash) ctx.setLineDash(dash);
    ctx.stroke();
    if (dash) ctx.setLineDash([]);
  }
  function paint(list, cls) {
    if (!list?.length) return;
    let [color, border] = palette[cls],
      outline = z >= 15 ? 0.45 : 0;
    if (cls === 'water' && z < 10) color = z < 7 ? '#95cfe0' : z < 8 ? '#9ad0df' : '#a0d1df';
    if (cls === 'residential' && z < 13) color = z < 12 ? '#e0ddda' : '#e3e1df';
    if (cls === 'commercial' && z < 13) color = '#ead4d6';
    if (cls === 'industrial' && z < 13) color = '#ded2e0';
    if (cls === 'monument' || cls === 'stone') outline = z >= 17 ? 1.1 : 0.7;
    if (cls === 'building' || cls === 'landmark') {
      outline = z < 15 ? 0 : 0.72;
      if (z < 15) color = '#cfc4bb';
    }
    if (
      [
        'residential',
        'water',
        'forest',
        'wood',
        'sand',
        'bare_rock',
        'scree',
        'glacier',
        'scrub',
        'heath',
        'wetland',
        'grassland'
      ].includes(cls)
    )
      outline = 0;
    if (['park', 'school', 'hospital', 'university', 'pitch', 'parking'].includes(cls) && z >= 13) outline = 0.62;
    if (cls === 'military') outline = z >= 11 ? 1.35 : 0.73;
    if (['aerodrome', 'heliport', 'formerAirfield', 'helipad'].includes(cls)) outline = 0.65;
    const textured =
      cls === 'military' ||
      (z >= 14 &&
        [
          'wood',
          'forest',
          'orchard',
          'vineyard',
          'wetland',
          'scrub',
          'scree',
          'bare_rock',
          'heath',
          'grassland'
        ].includes(cls));
    const fade =
      relief &&
      layers.terrain !== false &&
      z >= 10 &&
      ['sand', 'glacier', 'bare_rock', 'scree', 'wetland', 'grassland', 'scrub', 'heath', 'wood'].includes(cls);
    const pattern = textured ? texture(ctx, cls, X(0), Y(0)) : null;
    const roofDetail = z >= 17 && cls === 'building';
    const paths = contours(!roofDetail && list.length > 32);
    function flush(holes = false) {
      const path = paths.finish(),
        rule = holes ? 'evenodd' : 'nonzero';
      ctx.fillStyle = color;
      if (fade) ctx.globalAlpha = cls === 'wood' ? 0.81 : cls === 'glacier' ? 0.36 : 0.55;
      if (path) ctx.fill(path, rule);
      else ctx.fill(rule);
      if (fade) ctx.globalAlpha = 1;
      if (outline) {
        ctx.strokeStyle = border;
        ctx.lineWidth = outline;
        if (path) ctx.stroke(path);
        else ctx.stroke();
      }
      if (pattern) {
        ctx.fillStyle = pattern;
        if (path) ctx.fill(path, rule);
        else ctx.fill(rule);
      }
      ctx.beginPath();
    }
    let count = 0;
    ctx.beginPath();
    if (list === sea) {
      // The sea sheets partition the world without overlapping. Antialias the
      // coast and islands in one fill so a shared edge never shows land below.
      for (const f of list) {
        if (covered(f.box)) continue;
        trace(f.p, true, paths.next());
        if (f.holes) for (const ring of f.holes) trace(ring, true, paths.next());
      }
      flush(true);
      return;
    }
    for (const f of list) {
      if (covered(f.box)) continue;
      if (roofDetail) {
        const tint = roofColors[f.tags['roof:material']] || palette.building[0];
        if (color !== tint) {
          if (count) flush();
          count = 0;
          color = tint;
        }
      }
      if (f.holes?.length) {
        if (count) flush();
        count = 0;
        trace(f.p, true, paths.next());
        for (const ring of f.holes) trace(ring, true, paths.next());
        flush(true);
      } else {
        trace(f.p, true, paths.next());
        if (++count >= 1200) {
          flush();
          count = 0;
        }
      }
    }
    if (count) flush();
  }
  function paintHomes({ data: d }) {
    ctx.fillStyle = z < 15 ? '#cfc4bb' : palette.building[0];
    ctx.strokeStyle = palette.building[1];
    ctx.lineWidth = 0.72;
    const paths = contours(z >= 15);
    const flush = () => {
      const path = paths.finish();
      if (path) ctx.fill(path);
      else ctx.fill();
      if (z >= 15) {
        if (path) ctx.stroke(path);
        else ctx.stroke();
      }
      ctx.beginPath();
    };
    ctx.beginPath();
    let count = 0;
    for (let i = 0; i < d.length; i += d[i]) {
      if (d[i + 3] < keep[0] || d[i + 4] < keep[1] || d[i + 1] > keep[2] || d[i + 2] > keep[3]) continue;
      if (
        interior &&
        d[i + 1] >= interior[0] &&
        d[i + 2] >= interior[1] &&
        d[i + 3] <= interior[2] &&
        d[i + 4] <= interior[3]
      )
        continue;
      const path = paths.next();
      path.moveTo(X(d[i + 5]), Y(d[i + 6]));
      for (let j = i + 7; j < i + d[i]; j += 2) path.lineTo(X(d[j]), Y(d[j + 1]));
      // Fill closes each subpath implicitly. An outline also needs a shared join.
      if (z >= 15) path.closePath();
      if (++count === 1200) {
        flush();
        count = 0;
      }
    }
    if (count) flush();
  }
  for (const cls of order) {
    if (cls === 'water' && canyons.length) drawCanyonWalls(ctx, canyons, project, px);
    if (cls === 'water' && reserves.length) {
      ctx.save();
      ctx.setLineDash([5, 3]);
      ctx.strokeStyle = '#408657bf';
      ctx.lineWidth = z < 10 ? 1.1 : 1.5;
      ctx.fillStyle = z < 12 ? '#49a86c26' : '#49a86c12';
      for (const f of reserves) {
        if (covered(f.box)) continue;
        ctx.beginPath();
        trace(f.p, true);
        if (z < 15) ctx.fill();
        ctx.stroke();
      }
      ctx.restore();
    }
    if (cls === 'building' && yardSites.length) drawUtilityYards(ctx, yardSites, project, px);
    if (cls === 'building' && historicSites.length) {
      if (karst.length) drawKarst(ctx, karst, project, px, z);
      drawHistoricSites(ctx, historicSites, project, px, z);
    }
    if (cls === 'building' && airways.length) {
      ctx.save();
      ctx.lineCap = 'butt';
      for (const kind of ['taxiway', 'runway', 'parking_position', 'jet_bridge'])
        for (const f of airways) {
          if (paintAirLink(f, kind, px, z, stroke)) continue;
          const width = Math.max(kind === 'runway' ? 1.48 : 0.72, px * Number(f.tags.width || 1.2));
          if (kind === 'jet_bridge') {
            stroke([f], '#526b75', width + 1.4);
            stroke([f], '#ebf4f6', width);
            const [x, y] = project(f.p.at(-1));
            ctx.beginPath();
            ctx.arc(x, y, Math.max(1.5, px * 2.3), 0, 2 * Math.PI);
            ctx.fillStyle = '#526b75';
            ctx.fill();
            continue;
          }
          if (kind === 'parking_position') {
            stroke([f], '#af9362', Math.max(0.7, px * 0.54));
            continue;
          }
          if (kind === 'runway' && z >= 13) stroke([f], '#a7a8b7', width + 1.2);
          stroke([f], kind === 'runway' ? '#a9aab9' : C['aeroway-fill'], width);
          if (kind === 'taxiway' && z >= 16) stroke([f], '#f8e4a5', clamp(px * 0.5, 0.7, 2));
          if (kind === 'runway' && z >= 13) {
            stroke([f], '#fffffff2', clamp(px * 0.86, 0.77, 3), [26 * px, 19 * px]);
            if (z >= 15)
              for (const [i, dir] of [
                [0, 1],
                [f.p.length - 1, -1]
              ]) {
                const a = project(f.p[i]),
                  b = project(f.p[i + dir]);
                ctx.save();
                ctx.translate(...a);
                ctx.rotate(Math.atan2(b[1] - a[1], b[0] - a[0]));
                ctx.fillStyle = '#fff';
                for (let k = -4; k < 4; k++)
                  ctx.fillRect(px * 6, ((k + 0.14) * width) / 10, px * 28, width * 0.057);
                if (z >= 16 && f.tags.ref?.includes('/')) {
                  ctx.translate(px * 67, 0);
                  ctx.rotate(-Math.PI / 2);
                  ctx.font = 'bold ' + Math.round(width * 0.33) + 'px sans-serif';
                  ctx.textAlign = 'center';
                  ctx.fillText(f.tags.ref.split('/')[dir === 1 ? 0 : 1], 0, 0);
                }
                ctx.restore();
              }
          }
        }
      ctx.restore();
    }
    if (cls === 'building' && opts.houses && layers.buildings !== false) paintHomes(opts.houses);
    paint(areas[cls], cls);
    if (z >= 15.5 && (cls === 'building' || cls === 'landmark') && areas[cls]) {
      for (const f of areas[cls]) if (isShire(f) && !covered(f.box) && !f.split)
        drawShireRoofPlan(ctx, f, project, px, z);
    }
    if (cls === 'helipad') paintLandingPads(ctx, areas[cls], project, px);
  }
  const regionalLabels = [];
  if (layers.languages && opts.world) {
    const regions = opts.world.languageRegions(keep, z);
    ctx.save();
    for (const a of regions) {
      ctx.beginPath();
      trace(a.p, true);
      ctx.fillStyle = a.color;
      ctx.globalAlpha = z >= 11 ? 0.07 : 0.27;
      ctx.fill();
      ctx.globalAlpha = 0.87;
      stroke(a.edges, '#6b5d78', z >= 7 ? 1.7 : 0.83, [5, 3]);
      if (
        z <= 10 &&
        inside(a.anchor, keep) &&
        !opts.world.terrainAt(...a.anchor).ocean &&
        !regionalLabels.some(f => f.tags.name === a.lang.name && dist(a.anchor, f.p[0]) * px < 335)
      ) {
        regionalLabels.push({ p: [a.anchor], tags: { name: a.lang.name, place: 'language' } });
      }
    }
    ctx.restore();
    places.push(...regionalLabels);
  }
  for (const type of ['river', 'stream']) {
    const ws =
      type === 'river'
        ? [0, 0, 0, 0, 0.25, 0.32, 0.35, 0.55, 0.7, 1.2, 1.5, 1.8, 2.3, 3, 4.5, 6, 8, 10, 12, 13, 14]
        : [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.4, 0.8, 1.4, 2, 2.5, 3, 3.5, 4, 4.5, 5];
    const regional = z < 12;
    const group = rivers.filter(f => f.tags.waterway === type);
    const small = type === 'stream' && z < 13;
    const color = small ? '#60adcf' : regional ? '#84bed7' : C['water-color'];
    for (const scale of regional ? [0.8, 1.32, 1.91] : [1]) {
      const fs = group.filter(
        f => !f.tags.intermittent && (!regional || (f.width < 18 ? 0.8 : f.width < 51 ? 1.32 : 1.91) === scale)
      );
      stroke(fs, color, small ? Math.max(z < 12 ? 0.82 : 1, ws[zoom] * scale) : ws[zoom] * scale);
    }
    stroke(
      group.filter(f => f.tags.intermittent),
      color,
      Math.min(ws[zoom], 2.4),
      [5, 3]
    );
  }
  if (z >= 16) {
    for (const f of fallLabels) if (f.fall) drawWaterfall(ctx, f, project, px);
  }
  if (canyons.length) {
    const washes = canyons.filter(f => f.canyon.part === 'wash'),
      trails = canyons.filter(f => f.kind === 'line' && f.canyon.part === 'trail');
    stroke(washes, '#137a9e', clamp(px * 0.78, 1.7, 3.3), [5, 4]);
    stroke(trails, '#fff1db', 3.5);
    stroke(trails, '#8c4b2e', 1.9, [3, 3]);
    for (const f of canyons) {
      if (f.kind !== 'point') continue;
      ctx.beginPath();
      ctx.arc(...project(f.p[0]), z < 14 ? 3.4 : 4.6, 0, Math.PI * 2);
      ctx.fillStyle = f.canyon.part === 'bank' ? '#166382' : '#7a3b1d';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.strokeStyle = '#fff9f0';
      ctx.stroke();
    }
  }
  if (sediment.length) drawSediment(ctx, sediment, project, px, z, false);
  if (karst.length && !historicSites.length) drawKarst(ctx, karst, project, px, z);
  if (reclaimed.length) drawLowlands(ctx, reclaimed, project, px, z);
  if (hydroWorks.length) drawPowerStation(ctx, hydroWorks, project, px, z);
  if (layers.land !== false) {
    stroke(hedges.filter(f => !f.shire && !f.parish), '#91b783', Math.max(1.1, px * 1.2));
    const clipped = [], wall = [];
    for (const f of hedges) if (f.shire || f.parish) (f.tags.barrier === 'hedge' ? clipped : wall).push(f);
    stroke(clipped, '#65864e', Math.max(1.12, px * 0.81));
    stroke(wall, '#928268', Math.max(1.05, px * 0.51));
    if (z >= 18) stroke(wall, '#ead9b8', Math.max(0.48, px * 0.23));
  }
  function tracks(fs) {
    if (!fs?.length || z < 8 || layers.roads === false) return;
    if (z < 12) {
      stroke(fs, '#9a9595', z < 10 ? 0.5 : 0.85);
      return;
    }
    const n = z >= 17 ? 3.2 : z >= 15 ? 2.8 : z >= 13 ? 2 : 1.2;
    ctx.lineCap = 'butt';
    const tunnels = fs.filter(f => f.tags.tunnel),
      surface = tunnels.length ? fs.filter(f => !f.tags.tunnel) : fs;
    const decks = surface.filter(f => f.tags.bridge);
    stroke(tunnels, '#888388', n * 0.78, [4, 4]);
    stroke(decks, '#5b5757', n + 3.1);
    stroke(decks, '#f9f6ef', n + 1.8);
    stroke(surface, '#737373', n);
    stroke(surface, 'white', n * 0.53, [8, 8]);
    ctx.lineCap = 'round';
  }
  if (layers.roads !== false && z >= 9 && subways.length) {
    const weight = z < 11 ? 1.4 : z < 14 ? 2 : 1.65;
    stroke(subways, '#fffaf0b3', weight + 1.5);
    for (const route of subways)
      stroke([route], route.tags.colour || '#476875', weight, z >= 14 ? [7, 3] : null);
  }
  if (layers.roads !== false && z < 12)
    stroke(roads.overview, '#b5b4b3', 0.55 * 2 ** ((z - Math.floor(z)) * 0.58));
  // Forecourts and the public link between terminals carry the airport
  // approach at overview scale. Ordinary service aisles still wait for z14.
  if (layers.roads !== false && z >= 12 && z < 14 && roads.gservice) {
    const approaches = roads.gservice.filter(
      f => f.airportId && f.detail === 12 && !f.tags.access && !f.tags.service
    );
    if (approaches.length) {
      const width = mix(0.85, 2, (z - 12) * 0.5);
      stroke(approaches, '#9fa9a8', width);
      stroke(approaches, '#fff', width * 0.57);
    }
  }
  if (layers.roads !== false && roads.regional)
    stroke(roads.regional, C['primary-low-zoom'], z < 7 ? mix(0.3, 0.44, z - 6) : mix(0.44, 0.82, z - 7));
  if (layers.roads !== false && roads.townLinks)
    stroke(roads.townLinks, C['secondary-low-zoom'], mix(0.36, 1, (z - 7) / 2));
  if (layers.roads !== false)
    for (const level of ['g', 'b']) {
      const steps = roads[level + 'steps'];
      if (steps) {
        const width = clamp(2.4 * px, 1.5, 19);
        stroke(steps, '#fff9', width + 1.5);
        ctx.lineCap = 'butt';
        stroke(steps, '#c46f66', width, [1.2, 1.1]);
        ctx.lineCap = 'round';
      }
      for (const type of ['track', 'path', 'footway', 'cycleway']) {
        const all = roads[level + type];
        if (!all) continue;
        const fs = all.filter(f => !f.site && (z >= 17 || !f.tags.footway)),
          p = roadPaint(type, z, level === 'b');
        for (const f of all)
          if (f.site) {
            const width = clamp(Number(f.tags.width) * px, 1.15, 28);
            stroke(
              [f],
              f.campus?.kind === 'arcade' ? '#317973' : '#c9b99e',
              width + (f.campus?.kind === 'arcade' ? 3.1 : 1.25)
            );
            stroke([f], '#fff6e8', width);
          }
        if (!fs?.length || !p) continue;
        stroke(fs, '#fff9', p.w + 1.55);
        ctx.lineCap = 'butt';
        stroke(
          fs,
          type === 'track' ? '#a47840' : type === 'cycleway' ? '#6666fa' : 'salmon',
          p.w,
          type === 'track' ? [5, 3] : [2.2, 2.5]
        );
        ctx.lineCap = 'round';
      }
      for (const casing of [true, false])
        for (const type of roadOrder.slice(4)) {
          const list = roads[level + type],
            paint = roadPaint(type, z, level === 'b');
          if (!list || !paint) continue;
          let { edge, color, w, stroke: col } = paint;
          if (casing && !edge) continue;
          const pass = fs => {
            const ink = casing ? col : color;
            // At foot scale draw the measured lane between its verges.
            // Keep all lanes of a given width in one stroke for joins.
            if (z >= 16 && fs.some(f => isShire(f) && +f.tags.width > 0)) {
              const byWidth = new Map();
              for (const f of fs) {
                const size = isShire(f) && +f.tags.width > 0 ? Math.max(3.4, f.tags.width * px + 2 * edge) : w;
                if (!byWidth.has(size)) byWidth.set(size, []);
                byWidth.get(size).push(f);
              }
              for (const [size, lanes] of byWidth) stroke(lanes, ink, casing ? size : size - 2 * edge);
            } else stroke(fs, ink, casing ? w : w - 2 * edge);
          };
          if (type === 'residential' && level === 'g' && turns.length) {
            ctx.beginPath();
            for (const f of turns) {
              const [a, b] = project(f.p[0]),
                r = Math.max(0.73 * w, Number(f.tags.diameter || 15) * px * 0.5) - (casing ? 0 : edge);
              ctx.moveTo(a + r, b);
              ctx.arc(a, b, Math.max(0.28, r), 0, 2 * Math.PI);
            }
            ctx.fillStyle = casing ? col : color;
            ctx.fill();
          }
          if (type === 'service') {
            pass(list.filter(f => !f.tags.service));
            const data = widths.service_minor;
            w = atZoom(data.line_width, z);
            edge = atZoom(data.casing_width, z);
            if (w > 0) pass(list.filter(f => f.tags.service));
          } else pass(list);
        }
      tracks(rail.filter(f => !!f.tags.bridge === (level === 'b')));
    }
  if (layers.roads !== false && z >= 16 && platformEdges.length) {
    ctx.lineCap = 'butt';
    stroke(platformEdges, '#706656', clamp(px * 0.82, 2.1, 5));
    stroke(platformEdges, '#f8da85', clamp(px * 0.5, 1.15, 3.2), [2, 1]);
    ctx.lineCap = 'round';
  }
  if (layers.roads !== false && z >= 16 && gates.length) {
    const bars = gates.map(f => ({ p: f.posts }));
    stroke(bars, '#fff', 3.4);
    stroke(bars, '#64605a', 1.4);
    ctx.fillStyle = '#494641';
    for (const gate of gates)
      for (const p of gate.posts) {
        ctx.beginPath();
        ctx.arc(X(p[0]), Y(p[1]), clamp(px * 0.36, 1.2, 3), 0, Math.PI * 2);
        ctx.fill();
      }
  }
  if (layers.roads !== false && z >= 15 && buffers.length) {
    // A short transverse bar marks the actual endpoint of the track.
    const span = clamp(px * 1.9, 3.2, 9);
    ctx.beginPath();
    for (const f of buffers) {
      const [x, y] = project(f.p[0]),
        [dx, dy] = f.direction;
      ctx.moveTo(x - dx * span, y - dy * span);
      ctx.lineTo(x + dx * span, y + dy * span);
    }
    ctx.lineWidth = 3.8;
    ctx.strokeStyle = '#fff';
    ctx.stroke();
    ctx.lineWidth = 2.2;
    ctx.strokeStyle = '#585858';
    ctx.stroke();
  }
  if (layers.roads !== false && z >= 11) {
    const seen = new Set();
    for (const f of junctions) {
      const [a, b] = project(f.p[0]),
        k = f.id.split('/junction')[0];
      if (z < 15 && seen.has(k)) continue;
      seen.add(k);
      ctx.fillStyle = '#5488ae';
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(a, b, z >= 13 ? 3.5 : 2.6, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
    }
  }
  if (layers.boundaries !== false && !layers.languages)
    for (const level of ['4', '2']) {
      const list = boundaries.filter(f => f.tags.admin_level === level && !f.tags.maritime);
      if (level === '2') {
        stroke(list, z < 7 ? '#fffdfda6' : '#975e952b', z < 7 ? 2.3 : 4.2);
        stroke(
          list,
          z < 7 ? '#745b77db' : '#895a89cd',
          z < 6 ? 0.88 : z < 8 ? 1.18 : 1.66,
          z < 6 ? [] : [9, 3, 2, 3]
        );
      } else stroke(list, '#896182ab', z < 9 ? 0.85 : 1.16, [5, 3]);
    }
  paint(sea, 'water');
  // Branches pass through the sea sheets. The marsh bands sit below the
  // sheets so that the actual shore clips them, the channels above.
  if (sediment.length) drawSediment(ctx, sediment, project, px, z, true);
  if (surveys.length) drawWaterscapes(ctx, surveys, project, px);
  if (landformCharts.length) drawLandformCharts(ctx,landformCharts,project,z);
  for (const f of waterLanes) {
    const main = f.tags.aeroway === 'runway',
      width = main ? 1.5 : 1;
    stroke([f], '#e4f8fd', width + 1.6);
    stroke([f], main ? '#3b849f' : '#5a9cb2', width, main ? [10, 5] : [4, 4]);
  }
  if (layers.boundaries !== false && !layers.languages)
    stroke(
      boundaries.filter(f => f.tags.maritime),
      '#735a85ac',
      z < 5 ? 0.65 : z < 6 ? 0.85 : 1.05
    );
  for (const f of marineAreas) {
    const t = f.tags;
    ctx.beginPath();
    trace(f.p, true);
    ctx.fillStyle = t.natural === 'beach' ? '#fff1ba' : t.leisure === 'marina' ? '#99cbdc' : '#e2dfd7';
    if (f.holes) for (const hole of f.holes) trace(hole, true);
    if (t.tidal === 'yes') {
      const mud = t.wetland === 'tidalflat';
      ctx.fillStyle = mud ? '#b6cbc4' : '#dfdfbc';
      ctx.fill('evenodd');
      if (z >= 14) {
        ctx.save();
        ctx.clip('evenodd');
        ctx.beginPath();
        const delta = 9 / px,
          step = Math.ceil(Math.max(f.box[1], keep[1]) / delta);
        const start = Math.floor(Math.max(f.box[0], keep[0]) / delta);
        for (let j = step; j <= Math.min(f.box[3], keep[3]) / delta; j++) {
          const y = Y(delta * j);
          for (let i = start; i <= Math.min(f.box[2], keep[2]) / delta; i++) {
            const x = X(delta * (i + (j & 1) * 0.5));
            ctx.moveTo(x - 1, y);
            ctx.lineTo(x + (mud ? 2 : 0.35), y);
          }
        }
        ctx.lineWidth = 1.25;
        ctx.strokeStyle = mud ? '#86a59e' : '#bfba8f';
        ctx.stroke();
        ctx.restore();
      }
      continue;
    }
    ctx.fill('evenodd');
    if (t.leisure === 'marina') {
      ctx.strokeStyle = '#688cbe';
      ctx.lineWidth = 1;
      ctx.setLineDash([3, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    if (!f.port && t.name && !f.id.includes('/piece')) labels.push(f);
  }
  // Ferries cross the water fills but arrive underneath piers and terminals.
  if (layers.roads !== false && z >= 8) stroke(ferries, '#397bab', z < 11 ? 1.1 : 1.65, [5, 3]);
  for (const f of marine) {
    const t = f.tags;
    if (f.kind === 'line') {
      const br = t.man_made === 'breakwater';
      stroke([f], br ? '#939590' : '#756b61', clamp(px * (br ? 10 : 6), 1.6, 28));
      if (!br) stroke([f], '#eee7d6', Math.max(0.6, px * 5));
    } else if (f.kind === 'point') {
      const q = project(f.p[0]);
      ctx.beginPath();
      ctx.arc(...q, 3, 0, Math.PI * 2);
      ctx.fillStyle = t.man_made || t.ferry === 'no' ? '#555' : '#1489b2';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (z >= 14 && t.name) pois.push(f);
    }
  }
  // The sea and concrete decks are painted over the ordinary road layer.
  if (quayRoads.length && layers.roads !== false) {
    const paint = roadPaint('service', z, false);
    if (paint) {
      stroke(quayRoads, paint.stroke, paint.w);
      stroke(quayRoads, paint.color, paint.w - 2 * paint.edge);
    }
  }
  if (islandRecords.length) drawIslands(ctx, islandRecords, project, px, z, layers);
  for (const f of terraces) drawSplitPlan(ctx, f.split, project, px, layers);
  if (transit.length) drawCityLevels(ctx, transit, project, px, z);
  if (dockCargo.length) drawFreight(ctx, dockCargo, project, px, z);
  for (const f of cranes) drawQuayCrane(ctx, project(f.p[0]), z);
  if (z >= 16 && layers.land !== false) {
    const size = clamp(1.87 * px, 1.55, 14.5);
    ctx.fillStyle = '#98c784a8';
    ctx.strokeStyle = '#84ab73';
    ctx.lineWidth = 0.52;
    ctx.beginPath();
    for (const f of trees) {
      const p = project(f.p[0]);
      ctx.moveTo(p[0] + size, p[1]);
      ctx.arc(...p, size, 0, 2 * Math.PI);
    }
    ctx.fill();
    if (z > 17) ctx.stroke();
    if (z >= 18) {
      ctx.beginPath();
      for (const f of trees) {
        const p = project(f.p[0]);
        ctx.moveTo(p[0] + 1, p[1]);
        ctx.arc(...p, 1, 0, Math.PI * 2);
      }
      ctx.fillStyle = '#67935b';
      ctx.fill();
    }
  }
  if (layers.roads !== false && z >= 16)
    for (const f of furniture) {
      const t = f.tags,
        p = project(f.p[0]);
      if (f.ramp) {
        if (z < 18) continue;
        const { u,side } = f.ramp;
        ctx.save();
        ctx.translate(...p);
        ctx.rotate(Math.atan2(u[1],u[0]));
        ctx.fillStyle = '#c18e42';
        ctx.fillRect(-2.65, side > 0 ? 0 : -1.9, 5.3, 1.9);
        ctx.restore();
      } else if (f.cycleSign) {
        if (z < 18) continue;
        ctx.save();
        ctx.font = 'bold 9px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const w = ctx.measureText(t.ref).width + 6;
        ctx.fillStyle = '#246293';
        ctx.fillRect(p[0]-w/2,p[1]-6,w,12);
        ctx.fillStyle = '#fff';
        ctx.fillText(t.ref,p[0],p[1]+0.5);
        ctx.restore();
      } else if (t.highway === 'crossing') {
        // Work in the road painter's CSS pixels, including fractional zoom.
        // The canvas transform scales both road and crossing for high DPI.
        const paint = roadPaint(f.roadClass || 'tertiary', z, false);
        if (!paint) continue;
        const span = paint.w - 2 * paint.edge - 1.5,
          width = clamp(span * 0.4, 5.8, 13),
          count = Math.max(5, Math.round(span / 2.1)),
          stripe = span / (2 * count - 1),
          angle = f.angle || 0;
        roadMarkings.push([...p, span, width, 1, angle + Math.PI / 2]);
        ctx.save();
        ctx.translate(...p);
        ctx.rotate(angle);
        ctx.fillStyle = '#b5b2ab';
        for (let j = 0; j < count; j++) ctx.fillRect(-width * 0.5, j * 2 * stripe - span * 0.5, width, stripe);
        ctx.restore();
      } else if (t.highway === 'traffic_signals') {
        if (z < 17) continue;
        const im = iconImage(poiSymbol({ amenity: 'traffic_light' }));
        if (im?.complete) {
          ctx.drawImage(im, p[0] - 6, p[1] - 7, 12, 14);
          roadMarkings.push([...p, 12, 14]);
        }
      } else if (t.highway === 'street_lamp') {
        ctx.lineWidth = 0.72;
        ctx.strokeStyle = '#bbb884';
        ctx.fillStyle = '#ffffb7';
        ctx.beginPath();
        ctx.arc(...p, 2.36, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (t.entrance && layers.buildings !== false) {
        ctx.fillStyle = '#8e7970';
        ctx.fillRect(p[0] - 1.2, p[1] - 1.2, 2.4, 2.4);
      }
    }
  if (previous) ctx.restore();
  if (opts.captureBase) opts.captureBase(ctx.canvas);
  if (layers.labels !== false || (z >= 16 && layers.roads !== false))
    drawLabels(ctx, {
      landformCharts,
      sediment,
      surveys,
      canyons,
      karst,
      transit,
      dockCargo,
      hydroWorks,
      reclaimed,
      yardSites,
      historicSites,
      placeLabels: opts.placeLabels,
      world: opts.world,
      roadMarkings,
      landmarks,
      places,
      sea,
      roads,
      rivers,
      pois,
      labels,
      addresses,
      facilities,
      summitLabels,
      fallLabels,
      reserves,
      project,
      px,
      z,
      w,
      h,
      layers
    });
  ctx.restore();
}
// Draw entire bank ribbons before the channel fill. Rims and centreline
// are sampled at matching stations, including beyond the viewport.
function drawCanyonWalls(ctx, features, project, px) {
  ctx.save();
  const line = (ps, colour, width) => {
    ctx.beginPath();
    ctx.moveTo(...ps[0]);
    for (let i = 1; i < ps.length; i++) ctx.lineTo(...ps[i]);
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.stroke();
  };
  for (const f of features) {
    const a = f.canyon;
    if (a.part !== 'rim') continue;
    const rim = f.p.map(project),
      axis = a.axis.map(project);
    const slot = a.kind === 'slot',
      sandy = a.rock === 'sandstone';
    const floor = axis.map((p, i) => lerp(p, rim[i], clamp((px * a.widths[i]) / (2 * dist(p, rim[i])))));
    const step = t => floor.map((p, i) => lerp(p, rim[i], t));
    const fill = (outer, inner, color) => {
      ctx.beginPath();
      ctx.moveTo(...outer[0]);
      for (let i = 1; i < outer.length; i++) ctx.lineTo(...outer[i]);
      for (let i = inner.length - 1; i >= 0; i--) ctx.lineTo(...inner[i]);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
    };
    fill(rim, axis, sandy ? '#f7d099' : '#e3d5b3');
    fill(rim, floor, sandy ? '#ad6240' : '#8a7865');
    const shoulder = step(slot ? 0.61 : 0.82);
    fill(rim, shoulder, sandy ? '#edb17a' : '#c9b89d');
    if (!slot) {
      const terrace = step(0.43),
        lower = step(0.19);
      fill(step(0.66), terrace, sandy ? '#df995e' : '#b59a78');
      fill(terrace, lower, sandy ? '#c98258' : '#a78f76');
      fill(lower, step(0.08), '#f2d6a76e');
      line(terrace, '#6a4c37a8', 1.25);
      line(lower, '#6243367a', 0.9);
    }
    if (a.side < 0) fill(rim, floor, '#54322529');
    line(shoulder, '#60432f89', 0.85);
    line(rim, '#80573d', 1.2);
    // Short inward cliff ticks, spaced in screen pixels.
    ctx.beginPath();
    let previous = rim[0];
    for (let i = 1; i < rim.length; i++) {
      if (dist(previous, rim[i]) < 8) continue;
      previous = rim[i];
      const reach = dist(previous, floor[i]);
      if (reach < 5) continue;
      ctx.moveTo(...previous);
      ctx.lineTo(...lerp(previous, floor[i], Math.min(0.32, 8 / reach)));
    }
    ctx.strokeStyle = '#6c432eaf';
    ctx.lineWidth = 1;
    ctx.stroke();
  }
  ctx.restore();
}
// The pool is a surveyed water polygon. Paint only the changing width of
// the chute and the broken water on it, even when labels are switched off.
function drawWaterfall(ctx, f, project, px) {
  const { steps, foot, pool, radius } = f.fall,
    lip = f.p[0],
    bearing = Math.atan2(foot[1] - lip[1], foot[0] - lip[0]),
    end = steps.length - 1,
    half = i => Math.max(1.8, steps[i][2] * px * 0.5),
    run = i => steps[i][0] * px;
  ctx.save();
  ctx.translate(...project(lip));
  ctx.rotate(bearing);
  ctx.beginPath();
  ctx.moveTo(0, -half(0));
  for (let i = 1; i < steps.length; i++) ctx.lineTo(run(i), -half(i));
  ctx.arc(run(end), 0, half(end), -Math.PI / 2, Math.PI / 2);
  for (let i = end - 1; i >= 0; i--) ctx.lineTo(run(i), half(i));
  ctx.closePath();
  ctx.fillStyle = '#56b0c8';
  ctx.fill();
  ctx.strokeStyle = '#31839f';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.beginPath();
  const count = Math.max(1, Math.round(half(0) / 3.5));
  for (let k = 0; k < count; k++) {
    const offset = ((2 * k + 1) / count - 1) * 0.93;
    ctx.moveTo(k % 2 ? 1 : 0, half(0) * offset);
    for (let i = 1; i <= end; i++) ctx.lineTo(run(i), half(i) * offset);
    ctx.lineTo(run(end) + (k % 2 ? 0.22 : 0.45) * half(end), half(end) * offset);
  }
  // Foam collects at the base of each flight, before the next shelf.
  for (let i = 1; i <= end; i += 2) {
    const r = half(i) * 0.9;
    ctx.moveTo(run(i), -r);
    ctx.quadraticCurveTo(run(i) + Math.min(5, r), 0, run(i), r);
  }
  ctx.lineWidth = 1.25;
  ctx.strokeStyle = '#e3fbff';
  ctx.stroke();
  ctx.restore();
  if (radius * px < 5) return;
  ctx.save();
  ctx.strokeStyle = '#edffff';
  ctx.lineWidth = 1.4;
  const [x, y] = project(pool);
  for (const r of [0.35, 0.64]) {
    ctx.beginPath();
    ctx.arc(x, y, r * radius * px, bearing - 1.2, bearing + 1.2);
    ctx.stroke();
  }
  ctx.restore();
}
// Broken outlines distinguish abandoned shells from the remaining
// roofed buildings. The quarry bands follow the actual haul-road runs.
// Colour the process equipment and draw the network as a second pass.
// Broken strokes distinguish buried mains from suspended cables.
function drawUtilityYards(ctx, fs, project, px, plans = false) {
  const points = (ps, close) => {
    ctx.beginPath();
    ctx.moveTo(...project(ps[0]));
    for (let i = 1; i < ps.length; i++) ctx.lineTo(...project(ps[i]));
    if (close) ctx.closePath();
  };
  function stroke(color, width) {
    ctx.strokeStyle = color;
    ctx.lineWidth = width;
    ctx.stroke();
  }
  const yards = { wind:'#dbe3c6', solar:'#d8e2cb', glass:'#c9e2cc', water:'#d4e2e3',
    sewage:'#d9ded3', heat:'#e8d7cc', waste:'#e5d9ba', radio:'#e3ddc9' };
  const ink = {
    settler:'#82c1d0', reservoir:'#a1b8bc', clarifier:'#80aeac', aeration:'#88afae',
    panels:'#486882', switch:'#a58e79', transformer:'#787c77', gantry:'#ad7662',
    cell:'#a09160', dish:'#fbf9ed', glasshouse:'#a3d2c3', polytunnel:'#e3f0d0', skip:'#b88258'
  };
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  for (const f of fs) {
    if (f.yard.type !== 'lot') continue;
    points(f.p,true);
    ctx.fillStyle = yards[f.yard.code] || '#e3dcce';
    ctx.fill();
    stroke('#998e79',.9);
  }
  for (const f of fs) {
    const a = f.yard;
    if (f.kind !== 'line' || (a.type === 'road' && !plans)) continue;
    const buried = f.tags.location === 'underground';
    points(f.p);
    if (buried) ctx.setLineDash([3,3]);
    const tint = f.tags.substance === 'water' ? '#217e9a' : a.type === 'main' ? '#bb5c39' : '#62576b';
    if (a.type === 'road') stroke('#fffffa', Math.max(1.8, px * Number(f.tags.width)));
    else stroke(tint, plans ? 1.7 : clamp(px*1.15,.9,2.1));
    ctx.setLineDash([]);
  }
  for (const f of fs) {
    const a = f.yard;
    if (a.type === 'lot' || f.kind === 'line') continue;
    const [x,y] = project(a.centre);
    const r = Math.max(2,px*2.8);
    if (f.kind === 'point') {
      ctx.beginPath();
      ctx.arc(x,y,r,0,Math.PI*2);
    } else points(f.p,true);
    ctx.fillStyle = ink[a.type] || '#baa799';
    ctx.fill();
    stroke('#655e57',clamp(px*.45,.7,1.45));
    if (['tower','lattice','cellular','turbine'].includes(a.type)) {
      const wind = a.type === 'turbine', n = wind ? 3 : 4;
      const radius = wind ? Math.max(5,px*a.blade) : Math.max(3,r*1.65);
      ctx.beginPath();
      for (let i=0;i<n;i++) {
        const angle = Math.PI*2*i/n+(wind ? -Math.PI/2 : Math.PI/4);
        ctx.moveTo(x,y);
        ctx.lineTo(x+radius*Math.cos(angle),y+radius*Math.sin(angle));
      }
      stroke('#fffaf0',3.5);
      stroke(wind ? '#3f6a68' : '#514356',1.8);
    }
  }
  ctx.restore();
}

function drawGhostTown(ctx, fs, project, px, z) {
  const historic = fs.filter((f) => f.ghost);
  ctx.save();
  function mark(ps, fill, line, width, dash = []) {
    ctx.beginPath();
    ctx.moveTo(...project(ps[0]));
    for (const p of ps.slice(1)) ctx.lineTo(...project(p));
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (line) {
      ctx.setLineDash(dash);
      ctx.lineWidth = width;
      ctx.strokeStyle = line;
      ctx.stroke();
      ctx.setLineDash([]);
    }
  }
  for (const kind of ['town', 'green', 'yard', 'pit', 'tram'])
    for (const f of historic) {
      if (f.ghost.kind !== kind) continue;
      if (kind === 'town') mark(f.p, '#e5e0c9', '#957860', 1.25, [6, 5]);
      if (kind === 'green') mark(f.p, '#b5c499');
      if (kind === 'yard') mark(f.p, '#cfbfae', '#947964', 0.9);
      if (kind === 'pit') {
        mark(f.p, '#d2b298', '#8a624e', 1);
        const { centre, u, v } = f.ghost;
        for (const [i, color] of ['#c29a77', '#af8366', '#906650'].entries()) {
          const start = 136 - 84 - i * 15;
          mark(
            rectangle(add(centre, v, (start - 10) / 2), u, 87 - i * 3, start + 10),
            color,
            '#855e46',
            0.66
          );
        }
      }
      if (kind === 'tram') {
        mark(f.p, null, '#5d5449', Math.max(1.65, 1.32 * px), [10, 3, 3, 3]);
        if (z >= 16) mark(f.p, null, '#635a4b', Math.max(4, 2.96 * px), [1, Math.max(5, 2.7 * px)]);
      }
    }
  for (const f of historic) {
    const { condition, kind } = f.ghost;
    if (condition) {
      const high = condition === 'roofed',
        base = condition === 'foundation';
      mark(
        f.p,
        high ? '#b47959' : base ? '#d4d0b0' : '#d7ab88',
        base ? '#8e8e70' : '#7b523e',
        Math.max(1.05, Math.min(3.1, 0.68 * px)),
        high ? [] : base ? [2, 3] : [7, 3]
      );
      if (z >= 17.4 && !high) {
        const [a, b, c, d] = f.p;
        mark([lerp(a, c, 0.24), lerp(a, c, 0.76)], null, '#9f785c', 1.12);
        mark([lerp(b, d, 0.24), lerp(b, d, 0.76)], null, '#9f785c', 1.12);
      }
    }
    if (['tank', 'chimney', 'gantry', 'register'].includes(kind)) {
      const [x, y] = project(f.p[0]),
        radius = Math.max(2.7, px * (kind === 'tank' ? 3.65 : kind === 'register' ? 1 : 2.3));
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fillStyle = kind === 'tank' ? '#56747c' : '#8e482f';
      ctx.fill();
      ctx.strokeStyle = '#fff2ce';
      ctx.lineWidth = 1.21;
      ctx.stroke();
    }
  }
  ctx.restore();
}

function drawHistoricSites(ctx, fs, project, px, z) {
  ctx.save();
  if (fs.some(f => f.ghost)) drawGhostTown(ctx, fs, project, px, z);
  for (const f of fs) {
    const a = f.abbey;
    if (!a) continue;
    const k = a.kind;
    if (['court', 'forecourt', 'shelf', 'herbs'].includes(k)) {
      ctx.beginPath();
      ctx.moveTo(...project(f.p[0]));
      for (const p of f.p.slice(1)) ctx.lineTo(...project(p));
      ctx.closePath();
      ctx.fillStyle = k === 'herbs' ? '#9bc47b' : '#efe5ca';
      ctx.strokeStyle = k === 'herbs' ? '#628752' : '#937e62';
      ctx.lineWidth = Math.max(1, px * 0.79);
      ctx.fill();
      ctx.stroke();
    }
    if (k === 'flight' || k === 'turn' || k === 'shelf-steps') {
      ctx.strokeStyle = '#79604c';
      ctx.lineWidth = Math.max(2, 4.14 * px);
      ctx.beginPath();
      ctx.moveTo(...project(f.p[0]));
      for (const p of f.p.slice(1)) ctx.lineTo(...project(p));
      ctx.stroke();
      ctx.strokeStyle = '#e5c7a3';
      ctx.lineWidth = Math.max(1, 3.19 * px);
      ctx.stroke();
    }
    if (k === 'belfry' && z >= 15) {
      const [x, y] = project(f.p[0]),
        r = Math.max(3, 3.07 * px);
      ctx.fillStyle = '#934b36';
      ctx.fillRect(x - r, y - r, 2 * r, 2 * r);
      ctx.fillStyle = '#ffeec4';
      ctx.fillRect(x - r * 0.42, y - r * 0.42, r * 0.84, r * 0.84);
    }
  }
  ctx.restore();
}

// The ship canal and the field drains are separate hydraulic systems.
// Draw the blue lines first so bridges can carry a normal road casing.
function drawLowlands(ctx, fs, project, px, z) {
  const colors = {
    wheat: '#e3d491',
    rapeseed: '#e8d977',
    potato: '#c9b68c',
    barley: '#d3c592',
    flax: '#a8caa8',
    sugar_beet: '#b2ce8f'
  };
  ctx.save();
  ctx.lineCap = 'round';
  function trace(ps, color, width = 1, fill) {
    ctx.beginPath();
    ctx.moveTo(...project(ps[0]));
    for (const p of ps.slice(1)) ctx.lineTo(...project(p));
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    if (width) {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.stroke();
    }
  }
  for (const f of fs) {
    const a = f.polder;
    if (a.kind === 'crop') {
      trace(f.p, '#a3ad7e', 0.64, colors[a.crop]);
      if (z >= 16) {
        const count = Math.max(2, Math.floor(dist(f.p[0], f.p[1]) / 6));
        for (let i = 1; i < count; i++)
          trace([lerp(f.p[0], f.p[1], i / count), lerp(f.p[3], f.p[2], i / count)], '#8f935549', 0.75);
      }
    }
    if (a.kind === 'dyke') {
      trace(f.p, '#6f9165', Math.max(3.2, px * 21));
      trace(f.p, '#c5d58b', Math.max(2.1, px * 18));
    }
  }
  for (const f of fs) {
    const k = f.polder.kind;
    if (f.tags.waterway) {
      const n = Math.max(k === 'ditch' ? 1 : 2, px * f.width);
      if (k === 'canal') trace(f.p, '#928b76', n + Math.max(2.4, px * 4));
      trace(f.p, k === 'ditch' ? '#70adbe' : k === 'canal' ? '#8dc8df' : '#69accb', n);
    }
  }
  for (const f of fs) {
    const a = f.polder,
      k = a.kind;
    if (k === 'waterbus') {
      ctx.setLineDash([6, 3]);
      trace(f.p, '#116b96', z >= 15 ? 2 : 1.2);
      ctx.setLineDash([]);
    }
    if (k === 'pipe') {
      ctx.setLineDash([4, 3]);
      trace(f.p, '#147b90', 2);
      ctx.setLineDash([]);
    }
    if (k === 'boat') {
      const end = add(a.centre, a.u, a.size * 0.62);
      trace(
        [f.p[0], f.p[1], end, f.p[2], f.p[3]],
        '#184559',
        1,
        ['#edcf94', '#c66943', '#eee7d1', '#498786', '#e1ae5a'][a.paint]
      );
    }
    if (k === 'landing') trace(f.p, '#876653', 1, '#dfba89');
    if (k === 'quay') {
      trace(f.p, '#b5af9c', 0.55, '#dbd5c5');
      trace(a.edge, '#887e6b', Math.max(0.85, px * 0.51));
    }
    if (k === 'mill') {
      const [x, y] = project(f.p[0]),
        size = clamp(7 * px, 7, 18);
      ctx.fillStyle = '#fff6dc';
      ctx.strokeStyle = '#4a554c';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, 2 * Math.PI);
      ctx.fill();
      ctx.stroke();
      for (const d of [-1, 1]) {
        ctx.beginPath();
        ctx.moveTo(x + size, y + size * d);
        ctx.lineTo(x - size, y - size * d);
        ctx.stroke();
      }
    }
  }
}
// Lay out the dam before the road on its crest. The spillway and the
// return channel run right through to the river polygon below the dam.
function drawPowerStation(ctx, fs, project, px, z) {
  ctx.save();
  ctx.lineCap = 'butt';
  function trace(ps, ink, w, fill) {
    ctx.beginPath();
    ctx.moveTo(...project(ps[0]));
    for (const p of ps.slice(1)) ctx.lineTo(...project(p));
    if (fill) {
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
    }
    ctx.lineWidth = w;
    ctx.strokeStyle = ink;
    ctx.stroke();
  }
  for (const f of fs) {
    const { kind, u, v, c } = f.hydro;
    if (kind === 'grid') {
      trace(f.p, '#695d50', 1, '#e7dfcd');
      for (const x of [-9, 0, 9]) {
        const p = add(c, u, x);
        trace(rectangle(p, u, 6, 17), '#555853', 0.85, '#879994');
        if (z >= 16) for (const d of [-1, 1]) trace([add(p, v, d * 9), add(p, v, d * 17)], '#85603d', 1.4);
      }
    } else if (kind === 'intake') trace(rectangle(f.p[0], u, 22, 8), '#3a5e63', 1.2, '#ffe8ae');
    else if (kind === 'penstock') {
      trace(f.p, '#425a60', Math.max(2.4, 3.9 * px));
      trace(f.p, '#a3c4c5', Math.max(0.95, 2.4 * px));
    } else if (kind === 'spillway' || kind === 'outlet') {
      const width = Math.max(2, Number(f.tags.width) * px);
      trace(f.p, '#809699', width + 2.1);
      trace(f.p, '#72b7cf', width);
      if (z >= 15 && kind === 'spillway') {
        for (const x of [-3, 3]) trace([add(f.p[1], u, x), add(f.p[2], u, x)], '#edeae1', Math.max(1.3, px));
        for (const y of [13, 21, 29])
          trace([add(add(c, v, y), u, -7), add(add(c, v, y + 3), u, 0), add(add(c, v, y), u, 7)], '#fff', 1);
      }
    }
  }
  for (const f of fs)
    if (f.hydro.kind === 'dam') {
      const { v } = f.hydro;
      trace(f.p, '#465652', Math.max(4.8, 14 * px));
      trace(f.p, '#c6baaa', Math.max(2, 11.7 * px));
      if (z >= 14)
        for (const p of [f.p[0], f.p.at(-1)]) {
          trace([add(p, v, 8), add(p, v, -8)], '#56605f', Math.max(1.8, px * 3));
        }
    }
  ctx.restore();
}
// The sea sheet owns the waterline. Draw the measured marsh, levee
// and dune bands within it, then the brackish channels and flow arrows.
function drawSediment(ctx, fs, project, px, z, channels) {
  const colors = {
    marsh: ['#99c6a9', '#65a590'],
    levee: ['#bfd88c', '#94c184'],
    barrier: ['#ffedb5', '#ddc991'],
    dune: ['#ead295', '#d5b97b']
  };
  ctx.save();
  for (const f of fs) {
    if (f.kind === 'point') continue;
    const arm = f.kind === 'line',
      kind = f.delta.kind;
    if (arm !== channels) continue;
    ctx.beginPath();
    ctx.moveTo(...project(f.p[0]));
    for (let j = 1; j < f.p.length; j++) ctx.lineTo(...project(f.p[j]));
    if (arm) {
      ctx.lineWidth = Math.max(1.6, px * f.width);
      ctx.strokeStyle = '#4b9fb6bd';
      ctx.stroke();
      if (z >= 12) {
        const k = Math.floor(f.p.length * 0.46),
          [x, y] = project(f.p[k]),
          [a, b] = project(f.p[k + 1]);
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(b - y, a - x));
        ctx.strokeStyle = '#f4ffff';
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-4, -3.4);
        ctx.lineTo(1, 0);
        ctx.lineTo(-4, 3.4);
        ctx.stroke();
        ctx.restore();
      }
    } else {
      ctx.closePath();
      const [base, edge] = colors[kind];
      ctx.fillStyle = base;
      ctx.fill();
      ctx.lineWidth = 0.77;
      ctx.strokeStyle = edge;
      ctx.stroke();
      if ((kind === 'marsh' || kind === 'dune') && z >= 14) {
        ctx.save();
        ctx.clip();
        ctx.strokeStyle = kind === 'marsh' ? '#5c9273ab' : '#a589489c';
        ctx.lineWidth = 0.96;
        ctx.beginPath();
        const [l, t] = project([f.box[0], f.box[1]]),
          [r, b] = project([f.box[2], f.box[3]]);
        const dx = Math.max(14, 17 * px),
          dy = dx * 0.62;
        for (let i = 1; t + i * dy < b; i++)
          for (let j = 1; l + j * dx < r; j++) {
            const x = l + (j + 0.5 * (i % 2)) * dx,
              y = t + i * dy;
            ctx.moveTo(x - 2.8, y - 2);
            ctx.lineTo(x, y);
            ctx.lineTo(x + 2.8, y - 2);
            if (kind === 'marsh') {
              ctx.moveTo(x, y);
              ctx.lineTo(x, y - 4);
            }
          }
        ctx.stroke();
        ctx.restore();
      }
    }
  }
  ctx.restore();
}
// Shape outlines follow the same solution hollows and fluted walls as
// the ground sampler. Inward ticks distinguish depressions from summits.
function drawLandformCharts(ctx,fs,project,z) {
  ctx.save();
  for (const f of fs) {
    const part=f.formation.part;
    if (part==='extent') continue;
    ctx.beginPath();
    if((part==='deposit'||part==='clast')&&z<18)continue;
    ctx.setLineDash([]);
    if(f.kind==='point') {
      const radius=part==='clast'?1.6:part==='deposit'?1.45:part==='site'?3.35:4.55;
      ctx.arc(...project(f.p[0]),radius,0,Math.PI*2);
      ctx.fillStyle=part==='portal'?'#14283b':part==='shaft'?'#148283':part==='deposit'?'#cc995f':'#784a2c';
      ctx.strokeStyle='#fff9e8';
      ctx.lineWidth=1.6;
      ctx.fill();
    } else {
      ctx.moveTo(...project(f.p[0]));
      for(let i=1;i<f.p.length;i++) ctx.lineTo(...project(f.p[i]));
      const wet=f.tags.water || f.tags.waterway;
      if(f.kind==='area') {
        ctx.closePath();
        for (const hole of f.holes||[]) {
          ctx.moveTo(...project(hole[0]));
          for(let i=1;i<hole.length;i++) ctx.lineTo(...project(hole[i]));
          ctx.closePath();
        }
        ctx.fillStyle=wet?'#95cfe0':'#7862473b';
        ctx.fill('evenodd');
      }
      ctx.strokeStyle=wet?'#48889c':part==='contour'?'#845c36ab':'#694428';
      ctx.lineWidth=part==='contour'?(z<15?.68:1.05):1.45;
      if(part==='fault'||part==='fold-axis'||part==='section'){
        ctx.strokeStyle=part==='fault'?'#9f392d':part==='fold-axis'?'#485e6c':'#3d6658';
        ctx.setLineDash(part==='section'?[1,5]:part==='fault'?[9,2]:[11,3,2,3]);
        ctx.lineWidth=part==='section'?1.3:2.2;
      }
      if(part==='high-water'){
        ctx.strokeStyle='#457b8b';
        ctx.setLineDash([4,3]);
      }
      if(part==='depletion'||part==='accumulation'){
        ctx.strokeStyle=part==='depletion'?'#ab4330':'#28695c';
        ctx.lineWidth=1.6;
      }
      if(part==='runout'){
        ctx.setLineDash([4,3]);
        ctx.lineWidth=1.7;
        ctx.strokeStyle='#5f402a';
      }
      if(part==='passage'){
        ctx.lineWidth=4.8;
        ctx.strokeStyle='#fff8dfcf';
        ctx.stroke();
        ctx.setLineDash([5,3]);
        ctx.lineWidth=2.6;
        ctx.strokeStyle='#2e3a54';
      }
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawKarst(ctx, fs, project, px, z) {
  ctx.save();
  function path(ps, closed = false) {
    ctx.beginPath();
    ctx.moveTo(...project(ps[0]));
    for (let i = 1; i < ps.length; i++) ctx.lineTo(...project(ps[i]));
    if (closed) ctx.closePath();
  }
  function stroke(c, w) {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.stroke();
  }
  for (const f of fs) {
    if (f.kind !== 'area') continue;
    const tower = f.karst.kind === 'tower-rim',
      [x, y] = project(f.karst.centre),
      r = f.karst.radius * px;
    path(f.p, true);
    const wash = ctx.createLinearGradient(x - r * 0.75, y - r * 0.75, x + r * 0.68, y + r * 0.68);
    wash.addColorStop(0, tower ? '#f8f5e1e6' : '#687a5f90');
    wash.addColorStop(1, tower ? '#8c9091db' : '#e8e6c198');
    ctx.fillStyle = wash;
    if (tower && f.holes) {
      for (const ring of f.holes) {
        ctx.moveTo(...project(ring[0]));
        for (let i = 1; i < ring.length; i++) ctx.lineTo(...project(ring[i]));
        ctx.closePath();
      }
    }
    ctx.fill('evenodd');
    path(f.p, true);
    stroke(tower ? '#79796c' : '#84764f', z < 14 ? 0.65 : 1.1);
    if (z < 13) continue;
    const rings = karstContours(f);
    for (const ring of rings) {
      path(ring, true);
      stroke(tower ? '#70645099' : '#72593999', z < 16 ? 0.73 : 1.15);
    }
    ctx.beginPath();
    for (let i = 0; i < f.p.length; i += z >= 15 ? 2 : 4) {
      const [a, b] = project(f.p[i]),
        [c, d] = project(rings.at(-1)[i]);
      ctx.moveTo(a, b);
      ctx.lineTo(a + (c - a) * 0.7, b + (d - b) * 0.7);
    }
    stroke(tower ? '#635949a0' : '#816743b0', 1.15);
  }
  for (const f of fs) {
    if (f.kind !== 'line') continue;
    const hidden = !!f.tags.tunnel;
    path(f.p);
    const width = Math.max(hidden ? 1.6 : 2, px * f.width);
    if (hidden) ctx.setLineDash([7, 5]);
    stroke(hidden ? '#ffffffc4' : '#438aa9', width + 1.8);
    stroke(hidden ? '#27749d' : '#7cd1e9', width);
    ctx.setLineDash([]);
  }
  for (const f of fs) {
    if (f.kind !== 'point') continue;
    const dry = f.karst.kind === 'doline',
      [x, y] = project(f.p[0]),
      size = dry ? 2 : z < 14 ? 3.3 : 6;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fillStyle = dry ? '#775b3c' : f.tags.natural === 'spring' ? '#2397b8' : '#164864';
    ctx.fill();
    stroke('#ffffffed', 1.5);
    if (!dry && z >= 14) {
      const k = f.tags.natural === 'spring' ? -1 : 1;
      ctx.beginPath();
      ctx.moveTo(x - 3, y - 1.5 * k);
      ctx.lineTo(x, y + 2 * k);
      ctx.lineTo(x + 3, y - 1.5 * k);
      stroke('#fff', 1.7);
    }
  }
  ctx.restore();
}
// Draw the deck edges and platforms in metres. Use a dashed line for a
// buried passage so that the road through the same space remains legible.
function drawCityLevels(ctx, fs, project, px, z) {
  const blue = '#076974',
    amber = '#ad551d',
    purple = '#6a5092';
  ctx.save();
  const trace = f => {
    ctx.beginPath();
    for (const [i, p] of f.p.entries()) {
      const [x, y] = project(p);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
  };
  const stroke = (c, w, dash = []) => {
    ctx.strokeStyle = c;
    ctx.lineWidth = w;
    ctx.setLineDash(dash);
    ctx.stroke();
  };
  for (const f of fs) {
    const k = f.transit.kind;
    if (k === 'viaduct') {
      trace(f);
      const width = Math.max(4, px * 3.9);
      stroke('#5f5045', width + 2);
      stroke('#f7d2a1', width);
      stroke(amber, 1.1, [5, 7]);
      for (let d = 35; d < f.transit.metres - 6; d += Math.max(53, 96 / px)) {
        const p = project(along(f.p, d)),
          q = project(along(f.p, d + 1));
        ctx.save();
        ctx.translate(...p);
        ctx.rotate(Math.atan2(q[1] - p[1], q[0] - p[0]));
        ctx.beginPath();
        ctx.moveTo(-3, -3);
        ctx.lineTo(2, 0);
        ctx.lineTo(-3, 3);
        stroke(amber, 2);
        ctx.restore();
      }
    } else if (k === 'platform') {
      trace(f);
      ctx.closePath();
      ctx.fillStyle = '#d0eee8';
      ctx.fill();
      stroke(blue, 1.35);
    }
  }
  for (const f of fs) {
    const k = f.transit.kind;
    if (k === 'guideway') {
      trace(f);
      const width = clamp(px * 1.45, 2.4, 8);
      stroke('#ffffff', width + 2.5);
      stroke(blue, width);
      if (z >= 16) stroke('#a8ede3', 1.25, [8, 7]);
    } else if (k === 'arcade' || k === 'cross' || (k === 'transfer' && f.stratum.level === -1)) {
      trace(f);
      stroke('#fffcf4', 4.3);
      stroke(purple, 2.3, [4, 5]);
    }
  }
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = 'bold 10px "Noto Sans", sans-serif';
  for (const f of fs) {
    const k = f.transit.kind;
    if (f.kind !== 'point') continue;
    const [x, y] = project(f.p[0]);
    if (k === 'station') {
      const r = z >= 15 ? 7 : z >= 13 ? 4.5 : 3;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, 2 * Math.PI);
      ctx.fillStyle = '#fffdf4';
      ctx.fill();
      stroke(blue, 2.4);
      if (z >= 15) {
        ctx.fillStyle = blue;
        ctx.fillText('S', x, y + 0.5);
      }
    } else if (k === 'lift' && z >= 17) {
      const r = z >= 18 ? 6.7 : 4;
      ctx.fillStyle = purple;
      ctx.fillRect(x - r, y - r, r * 2, r * 2);
      ctx.beginPath();
      ctx.rect(x - r, y - r, r * 2, r * 2);
      stroke('#fff', 1.5);
      if (z >= 18) {
        ctx.fillStyle = '#fff';
        ctx.fillText(f.transit.code, x, y + 0.4);
      }
    } else if ((k === 'column' || k === 'pier') && z >= 18) {
      ctx.fillStyle = k === 'column' ? blue : amber;
      ctx.fillRect(x - 1.6, y - 1.6, 3.2, 3.2);
    }
  }
  ctx.restore();
}

// Draw both roof planes and the flight up to the planted terrace in the
// same local frame as the builder. Keep the private stair off public roads.
function drawSplitPlan(ctx, s, project, px, layers) {
  const [x, y] = project(s.origin);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(s.u[1], s.u[0]));
  ctx.scale(px, px);
  const { width: w, start, end, foot, head, depth, span, endPlot } = s;
  const slab = (a, b, c, d, col) => {
    ctx.fillStyle = col;
    ctx.fillRect(a, b, c, d);
  };
  slab(-w / 2, 0, w, start, '#75554125');
  slab(-w / 2, end, w, depth - end, '#fff9df56');
  slab(-w / 2, start, w, 0.95 / px, '#9a877a');
  if (layers.land !== false) {
    const d = endPlot - head;
    slab(-span / 2, head, span, d, '#89b37a');
    slab(0.2 - span / 2, head + 0.22, span - 0.4, d - 0.44, '#bfda9f');
    for (const side of [-1, 1]) slab(side * (span / 2 - 0.87) - 0.47, head + 0.53, 0.94, d - 1.06, '#6fa36c');
    slab(-0.78, depth, 1.56, head - depth + d * 0.55, '#f6ede1');
    for (let i = 0; i <= 18 - s.count; i++)
      slab(-0.82, foot + i * 0.29, 1.64, Math.min(0.14, 0.76 / px), '#92755c');
    slab(-span / 2, endPlot - 0.24, span, 0.24, '#817464');
  }
  ctx.restore();
}
function drawFreight(ctx, fs, project, px, z) {
  ctx.save();
  const trace = ps => {
    ctx.beginPath();
    ctx.moveTo(...project(ps[0]));
    for (let i = 1; i < ps.length; i++) ctx.lineTo(...project(ps[i]));
  };
  const fill = (ps, colour, outline) => {
    trace(ps);
    ctx.closePath();
    ctx.fillStyle = colour;
    ctx.fill();
    if (!outline) return;
    ctx.strokeStyle = outline;
    ctx.lineWidth = 1;
    ctx.stroke();
  };
  function stroke(ps, colour, w, dash = []) {
    trace(ps);
    ctx.setLineDash(dash);
    ctx.strokeStyle = colour;
    ctx.lineWidth = w;
    ctx.stroke();
    ctx.setLineDash([]);
  }
  for (const f of fs) {
    const a = f.port;
    if (a.kind === 'stack') {
      if (z < 17) {
        fill(f.p, ['#b57765', '#5e909e', '#659689', '#cc9f68'][hash(f.id) % 4]);
      } else {
        fill(f.p, '#babcb7');
        for (const cell of cargoStacks(f)) {
          const colour = cargoPalette[(cell.paint + cell.tiers - 1) % cargoPalette.length];
          fill(rectangle(cell.p, cell.u, 12, 2.44), colour);
        }
      }
    } else if (a.kind === 'ship') {
      fill(f.p, '#536974', '#304953');
      const { centre, u, across, metres } = a;
      for (const cell of cargoStacks(f)) {
        const colour = cargoPalette[(cell.paint + cell.tiers - 1) % cargoPalette.length];
        fill(rectangle(cell.p, cell.u, 12, 2.44), colour);
      }
      fill(rectangle(add(centre, u, -0.405 * metres), u, 14, 30), '#fff8df');
    } else if (a.kind === 'bore') {
      stroke(f.p, '#f8f6ec', 3);
      stroke(f.p, '#646077', 1.55, [6, 5]);
    } else if (a.kind === 'siding') {
      stroke(f.p, '#625d5b', Math.max(2, 2.55 * px));
      stroke(f.p, '#faf7ed', Math.max(0.8, 1.48 * px), [6, 4]);
    } else if (a.kind === 'lane' || a.kind === 'walk') {
      const walk = a.kind === 'walk';
      stroke(f.p, walk ? '#fff7e3' : '#a9a69e', Math.max(1.7, (walk ? 3.25 : 7.7) * px));
      stroke(f.p, walk ? '#bd6746' : '#faf9f3', walk ? 1.15 : Math.max(1, 6 * px), walk ? [2, 2] : []);
    } else if (f.tags.building || a.kind === 'shed') {
      fill(f.p, a.kind === 'office' ? '#d8a577' : '#bfbbc7', '#736b76');
    }
  }
  ctx.restore();
}

function drawQuayCrane(ctx, [x, y], z) {
  const s = clamp(0.64 + (z - 14) * 0.145, 0.64, 1.36);
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(-5, 4);
  ctx.lineTo(1, 4);
  ctx.moveTo(-2, 4);
  ctx.lineTo(-2, -4);
  ctx.lineTo(4, -2);
  ctx.lineTo(-5, -2);
  ctx.moveTo(4, -2);
  ctx.lineTo(4, 1.5);
  ctx.strokeStyle = '#fff';
  ctx.lineWidth = 3.25;
  ctx.stroke();
  ctx.strokeStyle = '#515d68';
  ctx.lineWidth = 1.45;
  ctx.stroke();
  ctx.restore();
}

// Direction follows the way geometry, including bends and westbound streets
// whose names are rotated independently for readability.
// Both the label collision tests and one-way arrows work in viewport
// pixels. Border bins retain partly visible objects, even on a scaled canvas.
function screenIndex(w, h, size) {
  const cols = Math.ceil(w / size) + 2,
    rows = Math.ceil(h / size) + 2,
    cells = [];
  const column = x => clamp(Math.floor(x / size) + 1, 0, cols - 1),
    row = y => clamp(Math.floor(y / size) + 1, 0, rows - 1);
  return {
    at(x, y) {
      return cells[row(y) * cols + column(x)];
    },
    add(box, item) {
      const left = column(box[0]),
        right = column(box[2]),
        bottom = row(box[3]);
      for (let j = row(box[1]); j <= bottom; j++)
        for (let i = left; i <= right; i++) (cells[j * cols + i] ??= []).push(item);
    },
    overlaps(box) {
      const left = column(box[0]),
        right = column(box[2]),
        bottom = row(box[3]);
      for (let j = row(box[1]); j <= bottom; j++) {
        for (let i = left; i <= right; i++) {
          const cell = cells[j * cols + i];
          if (cell) for (const other of cell) if (hits(other, box)) return true;
        }
      }
      return false;
    }
  };
}

function drawDirections(ctx, roads, px, project, w, h, reserve) {
  const ways = Object.values(roads).flat();
  const clearance = 10 / px;
  // Look up candidates around the arrow before testing the real segments
  // in metres. Leave an extra pixel for rounding at bin edges.
  let index;
  if (ways.length > 128 && ways.some(f => f.tags.oneway === 'yes' || f.tags.oneway === '-1')) {
    index = screenIndex(w, h, 64);
    for (const way of ways) {
      const [x, y] = project(way.box),
        [r, b] = project([way.box[2], way.box[3]]);
      index.add([x - 11, y - 11, r + 11, b + 11], way);
    }
  }
  function atJunction(way, p, x, y) {
    const box = centerBox(p, clearance);
    return (index ? index.at(x, y) : ways)?.some(f => {
      if (f === way || !hits(f.box, box) || f.tags.bridge !== way.tags.bridge) return false;
      for (let i = 1; i < f.p.length; i++)
        if (segDist2(p, f.p[i - 1], f.p[i]) < clearance * clearance) return true;
      return false;
    });
  }
  for (const f of ways) {
    const reverse = f.tags.oneway === '-1';
    if (!reverse && f.tags.oneway !== 'yes') continue;
    const span = length(f.p) * px;
    if (span < 30) continue;
    const count = clamp(Math.round(span / 120), 1, 500);
    for (let i = 0; i < count; i++) {
      // A label often occupies the middle. Try both sides before skipping.
      for (const t of [0.5, 0.24, 0.76]) {
        const d = ((i + t) * span) / count;
        if (d < 12 || span - d < 12) continue;
        const p = along(f.p, d / px),
          [x, y] = project(p);
        if (x < 0 || y < 0 || x > w || y > h || atJunction(f, p, x, y)) continue;
        const a = along(f.p, (d - 6) / px),
          b = along(f.p, (d + 6) / px);
        if (dist(a, b) * px < 11.5) continue;
        const angle = Math.atan2(b[1] - a[1], b[0] - a[0]) + (reverse ? Math.PI : 0);
        if (reserve && !reserve(x, y, 11, 6, 1.6, angle)) continue;
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(angle);
        ctx.beginPath();
        ctx.moveTo(-4.7, 0);
        ctx.lineTo(4.7, 0);
        ctx.moveTo(1, -2.7);
        ctx.lineTo(4.7, 0);
        ctx.lineTo(1, 2.7);
        ctx.strokeStyle = '#ffffffdc';
        ctx.lineWidth = 2.9;
        ctx.stroke();
        ctx.strokeStyle = '#4d5359';
        ctx.lineWidth = 1.35;
        ctx.stroke();
        ctx.restore();
        break;
      }
    }
  }
}
function drawLabels(
  ctx,
  {
    landformCharts,
    sediment,
    surveys,
    canyons,
    karst,
    transit,
    dockCargo,
    hydroWorks,
    reclaimed,
    yardSites,
    historicSites,
    placeLabels,
    world,
    roadMarkings,
    landmarks,
    places,
    sea,
    roads,
    rivers,
    pois,
    labels,
    addresses,
    facilities,
    summitLabels,
    fallLabels,
    reserves,
    project,
    px,
    z,
    w,
    h,
    layers
  }
) {
  const grid = screenIndex(w, h, 42),
    view = [-100, -100, w + 100, h + 100],
    font = '"Noto Sans", Arial, sans-serif';
  const textStyle = (sz, weight = 400, italic = false) => {
    ctx.font = (italic ? 'italic ' : '') + weight + ' ' + sz + 'px ' + font;
  };
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  function reserve(x, y, ww, hh, pad = 1.1, angle = 0) {
    if (x < -ww || x > w + ww || y < -hh || y > h + hh) return false;
    if (!angle) {
      const r = ww * 0.5 + pad,
        s = hh * 0.5 + pad,
        box = [x - r, y - s, x + r, y + s];
      if (grid.overlaps(box)) return false;
      grid.add(box, box);
      return true;
    }
    const ca = Math.cos(angle),
      sa = Math.sin(angle);
    const boxes = [];
    const count = Math.max(1, Math.ceil(ww / 13));
    const half = (ww / count) * 0.5 + pad,
      H = hh * 0.5 + pad,
      W = Math.abs(ca) * half + Math.abs(sa) * H,
      R = Math.abs(sa) * half + Math.abs(ca) * H;
    for (let i = 0; i < count; i++) {
      const t = ww * ((i + 0.5) / count - 0.5),
        a = x + ca * t,
        b = y + sa * t;
      const box = [a - W, b - R, a + W, b + R];
      if (grid.overlaps(box)) return false;
      boxes.push(box);
    }
    for (const box of boxes) grid.add(box, box);
    return true;
  }
  for (const marking of roadMarkings) reserve(...marking);
  if (layers.labels === false) return drawDirections(ctx, roads, px, project, w, h, reserve);
  for (const f of yardSites) {
    const plot = f.yard.type === 'lot';
    if (!f.tags.name || (plot ? z < 14.1 : z < 17.9 || f.kind === 'line')) continue;
    const [x,y] = project(f.yard.centre);
    ctx.font = '600 12px "Noto Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(f.tags.name).width + 14;
    if (!reserve(x,y,w,21,3)) continue;
    if (plot) {
      ctx.fillStyle = '#244d49ed';
      ctx.fillRect(x-w/2,y-11,w,22);
      ctx.fillStyle = '#fffdf7';
      ctx.fillText(f.tags.name,x,y);
    } else label(f.tags.name,x,y,'#394a47');
  }
  for (const f of historicSites) {
    const kind = f.abbey?.kind || f.ghost?.kind;
    if (!(
      kind === 'close' ||
      kind === 'town' ||
      (f.ghost && z >= 15.5 && ['pit', 'tank', 'works', 'school', 'store'].includes(kind)) ||
      (f.ghost && z >= 17.7 && ['chimney', 'hall', 'gantry'].includes(kind)) ||
      (kind === 'trailhead' && z >= 15) ||
      (['guest', 'cell', 'church', 'bell', 'belfry', 'dormitory', 'refectory'].includes(kind) && z >= 18)
    ))
      continue;
    const [x, base] = project((f.abbey || f.ghost).centre || f.p[0]);
    const y = base - (kind === 'close' ? Math.max(20, px * 25) : 12);
    const text = f.tags.name + (kind === 'town' ? ' · abandoned ' + f.ghost.empty : '');
    ctx.font = '600 12px "Noto Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const width = ctx.measureText(text).width + 12;
    if (!reserve(x, y, width, 20, 3)) continue;
    if (kind === 'close' || kind === 'town') {
      ctx.fillStyle = '#86482f';
      ctx.fillRect(x - width / 2, y - 10, width, 20);
      ctx.fillStyle = '#fff6e4';
      ctx.fillText(text, x, y);
    } else label(text, x, y, '#694435');
  }
  for (const f of reclaimed) {
    const a = f.polder;
    if (!(
      (['stop', 'pump', 'mill', 'market', 'beacon'].includes(a.kind) && z >= 14) ||
      (['quarter', 'polder'].includes(a.kind) && z < 15.7) ||
      (['isle', 'bridge'].includes(a.kind) && z >= 17.5)
    ))
      continue;
    const [x, base] = project(a.centre || (f.kind === 'point' ? f.p[0] : centroid(f.p)));
    const y = base + (a.kind === 'stop' || a.kind === 'mill' || a.kind === 'beacon' ? -21 : 0);
    const text = (a.kind === 'stop' ? 'W1 · ' : '') + f.tags.name;
    ctx.font = '600 12px "Noto Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(text).width + 12;
    if (!reserve(x, y, w, 20, 3)) continue;
    if (a.kind === 'stop' || a.kind === 'pump') {
      ctx.fillStyle = a.kind === 'pump' ? '#3e6958' : '#175774';
      ctx.fillRect(x - w / 2, y - 10, w, 20);
      ctx.fillStyle = '#fff9e9';
      ctx.fillText(text, x, y);
    } else label(text, x, y, '#3e5542');
  }
  for (const f of hydroWorks) {
    const k = f.hydro.kind;
    if (
      k !== 'dam' &&
      !(k === 'pool' && z >= 12) &&
      !(['grid', 'hall', 'spillway', 'outlet'].includes(k) && z >= 16)
    )
      continue;
    const origin =
      k === 'dam'
        ? f.hydro.c
        : k === 'pool'
          ? centroid(f.p)
          : k === 'spillway'
            ? f.p[2]
            : k === 'outlet'
              ? f.p[1]
              : centroid(f.p);
    const [x, py] = project(origin);
    const y = py + (k === 'dam' ? -19 : 0);
    const name = k === 'spillway' ? 'Spillway' : k === 'outlet' ? 'Tailrace' : f.tags.name;
    ctx.font = '600 12px "Noto Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(name).width + 12;
    if (!reserve(x, y, w, 20, 3)) continue;
    if (k === 'dam') {
      ctx.fillStyle = '#365358';
      ctx.fillRect(x - w / 2, y - 10, w, 20);
      ctx.fillStyle = '#fff9e9';
      ctx.fillText(name, x, y);
    } else label(name, x, y, k === 'pool' || k === 'spillway' || k === 'outlet' ? '#146784' : '#54493c');
  }
  for (const f of dockCargo) {
    const a = f.port;
    if (a.kind !== 'berth' && a.kind !== 'port') continue;
    if (a.kind === 'port' && z < 13) continue;
    const [x, py] = project(f.p[0]);
    const y = py - (a.kind === 'port' ? 26 : 0);
    const label = a.kind === 'berth' ? a.code : f.tags.name;
    ctx.font = '600 12px "Noto Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const w = ctx.measureText(label).width + 12;
    if (!reserve(x, y, w, 20, 3)) continue;
    ctx.fillStyle = '#18445a';
    ctx.fillRect(x - w / 2, y - 10, w, 20);
    ctx.fillStyle = '#fff9e9';
    ctx.fillText(label, x, y);
  }
  function label(text, x, y, fill, halo = 2.5, background = '#ffffffc7') {
    ctx.lineWidth = halo;
    ctx.strokeStyle = background;
    if (halo) ctx.strokeText(text, x, y);
    ctx.fillStyle = fill;
    ctx.fillText(text, x, y);
  }
  for (const f of landformCharts) {
    if (f.formation.part!=='site') continue;
    const [x,y]=project(f.p[0]);
    if(!inside([x,y],view)) continue;
    textStyle(13,650,true);
    const title=f.tags.name, width=ctx.measureText(title).width;
    if(!reserve(x,y-17,width,17,3)) continue;
    label(title,x,y-17,'#5b4232',3.6,'#fffef6f5');
    placeLabels?.push({feature:f,box:centerBox([x,y-17],width/2,10)});
  }
  const overlooks = canyons.filter(f => f.kind === 'point');
  for (const f of overlooks) reserve(...project(f.p[0]), 14, 14);
  for (const f of overlooks) {
    const { name, kind, sectionAxis } = f.canyon,
      title = f.tags.name,
      main = title === name;
    if (!main && z < (kind === 'slot' ? 16.3 : 13.2)) continue;
    const [x, y] = project(f.p[0]);
    if (!inside([x, y], [0, 0, w, h])) continue;
    textStyle(main ? 14 : 12, main ? 650 : 550, main);
    const width = ctx.measureText(title).width;
    // Place text clear of the A–B transect shown by the inspector.
    const nx = sectionAxis[1],
      ny = -sectionAxis[0],
      gap = (Math.abs(nx) * width) / 2 + Math.abs(ny) * 8 + 13;
    for (const d of [gap, -gap]) {
      const u = x + d * nx,
        v = y + d * ny;
      if (!reserve(u, v, width, 15, 4)) continue;
      label(title, u, v, '#69371e', 3.5, '#fffdf3ed');
      placeLabels?.push({ feature: f, box: centerBox([u, v], width / 2, 9) });
      break;
    }
  }
  for (const f of surveys.slice().sort((a, b) => !!b.waterscape.facts - !!a.waterscape.facts)) {
    const main = !!f.waterscape.facts, title = f.tags.name;
    if (!title || (!main && (z < 14.6 || ['bank', 'marsh_edge', 'inlet'].includes(f.waterscape.part)))) continue;
    const [x, y] = project(f.kind === 'point' ? f.p[0] : f.waterscape.centre);
    if (!inside([x, y], view)) continue;
    textStyle(main ? 14 : 11.5, main ? 650 : 500, true);
    const width = ctx.measureText(title).width;
    for (const off of f.kind === 'point' ? [-16, 16] : [0, -18, 18]) {
      if (!reserve(x, y + off, width, 15, 4)) continue;
      label(title, x, y + off, '#195f70', 3.6, '#fffcf4eb');
      placeLabels?.push({ feature: f, box: centerBox([x, y + off], width / 2, 9) });
      break;
    }
  }
  for (const f of sediment) {
    const kind = f.delta.kind,
      arm = kind === 'branch',
      isle = f.kind === 'area';
    if (!f.tags.name || (isle && z < 13.7) || (arm && z < 12)) continue;
    const p = arm ? f.p[Math.floor(f.p.length * 0.68)] : f.focus || f.p[0];
    const [x, y] = project(p);
    if (!inside([x, y], view)) continue;
    const title = arm && z < 15 ? f.delta.ref : f.tags.name;
    textStyle(arm ? 11 : isle ? 12 : 14, arm ? 650 : 550, !arm);
    const width = ctx.measureText(title).width;
    if (!reserve(x, y, width, 15, 5)) continue;
    if (arm && z < 15) {
      ctx.beginPath();
      ctx.arc(x, y, 8, 0, Math.PI * 2);
      ctx.fillStyle = '#2c7893';
      ctx.fill();
      ctx.lineWidth = 1.3;
      ctx.strokeStyle = '#e7f5fa';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.fillText(title, x, y + 0.4);
    } else label(title, x, y, isle ? '#605c42' : '#165e80', 3.6, '#ffffffd9');
    placeLabels?.push({ feature: f, box: centerBox([x, y], Math.max(9, width * 0.5), 9) });
  }
  for (const f of transit) {
    if (f.transit.kind !== 'station') continue;
    const [x, y] = project(f.p[0]),
      name = f.tags.name;
    reserve(x, y, 14, 14, 2);
    textStyle(z >= 16 ? 13 : 11, 650);
    const ww = ctx.measureText(name).width;
    if (reserve(x, y - 21, ww, 14, 2)) label(name, x, y - 21, '#065961', 3.2, '#fffffff2');
  }
  const labelledPlaces = new Map();
  // Mark only verified inland candidates. Projected offsets alone can
  // move names across an entire strait or into a neighbouring country.
  let coast;
  if (z < 7.65 && layers.boundaries !== false && !layers.languages && sea.length) {
    coast = new Grid(140 / px);
    for (const f of sea) coast.add(f.box, f);
  }
  const wet = p =>
    coast?.test(
      [p[0], p[1], p[0], p[1]],
      f => inside(p, f.box) && contains(p, f.p) && !f.holes?.some(h => contains(p, h))
    );
  const capitals = z < 7.65 ? places.filter(f => f.tags.capital === 'yes').map(f => project(f.p[0])) : [];
  function countryLabel(f, width, size) {
    const [cx, cy] = project(f.capital.p),
      options = [];
    function consider(p, check = false) {
      const [x, y] = project(p),
        dx = Math.abs(cx - x) - width / 2,
        dy = Math.abs(cy - y);
      if (!inside([x, y], view) || wet(p)) return;
      if (check && !nationalLand(world, f.id, p)) return;
      if (capitals.some(([a, b]) => Math.abs(x - a) < width / 2 + 16 && Math.abs(y - b) < size / 2 + 16)) return;
      let score = dx < 25 && dy < 32 ? 8 : 0;
      for (const sign of [-1, 1]) if (wet([p[0] + (sign * 0.36 * width) / px, p[1]])) score += 2;
      if (score) options.push({ x, y, score });
      else if (reserve(x, y, width, size, 8)) return [x, y];
    }
    for (const p of [f.p[0], ...(f.labelSites || [])]) {
      const result = consider(p);
      if (result) return result;
    }
    function reserveOption() {
      for (const { x, y } of options.sort((a, b) => a.score - b.score))
        if (reserve(x, y, width, size, 8)) return [x, y];
    }
    const named = reserveOption();
    if (named || !world) return named;
    // A narrow peninsula can miss all the interior samples. Search
    // actual ground on either side of the seat before dropping a name.
    options.length = 0;
    for (const dy of [-32, 32, -40, 40, -26, 26, -48, 48]) {
      for (const dx of [0, -8, 8, -16, 16, -24, 24, -32, 32, -40, 40, -48, 48]) {
        const result = consider([f.capital.p[0] + dx / px, f.capital.p[1] + dy / px], true);
        if (result) return result;
      }
    }
    return reserveOption();
  }
  // At z11 local lanes are still hidden. Give a signed arterial with no
  // other visible continuation its actual destination, even if tiny.
  let roadEnds;
  if (z >= 11 && z < 12 && layers.roads !== false) {
    roadEnds = new Map();
    for (const type of ['trunk', 'primary', 'secondary', 'tertiary'])
      for (const f of roads['g' + type] || [])
        for (const p of [f.p[0], f.p.at(-1)]) {
          const id = key(p);
          roadEnds.set(id, !roadEnds.has(id) && !!f.tags.ref && (type === 'trunk' || type === 'primary'));
        }
  }
  const rank = {
    language: 12,
    country: 11,
    sea: 10,
    state: 9,
    city: 8,
    town: 6,
    suburb: 5,
    village: 4,
    neighbourhood: 3,
    hamlet: 1
  };
  const priority = f => (f.tags.capital === 'yes' ? 10.5 : f.tags.capital === '4' ? 8.5 : rank[f.tags.place]);
  places.sort(
    (a, b) => priority(b) - priority(a) || Number(b.tags.population || 0) - Number(a.tags.population || 0)
  );
  for (const f of places) {
    const { place: k, name, capital } = f.tags;
    let [x, y] = project(f.p[0]);
    const destination = k === 'hamlet' && roadEnds?.get(key(f.p[0]));
    const [min, max, size, weight] = {
      language: [4, 10.1, z < 7 ? 14 : 16, 700],
      country: [4, 7.65, z < 5 ? 16 : z < 7 ? 18 : 19, 700],
      sea: [4, 9, 16, 450],
      state: [4, 9, 12, 500],
      city: [
        capital || f.regional ? 4 : 6,
        17,
        z < 6
          ? capital === 'yes'
            ? 12
            : 11
          : Number(f.tags.population) > 5000000
            ? z >= 10
              ? 20
              : 16
            : z < 8
              ? 12
              : z < 11
                ? 14
                : 16,
        capital ? 650 : 550
      ],
      town: [8, 17, z < 10 ? 11 : 14, 500],
      suburb: [f.principal ? 10 : 11, 17, z < 11 ? 11 : z < 14 ? 12 : 15, z < 11 ? 500 : 400],
      village: [10, 18, z < 12 ? 10 : z < 14 ? 12 : 14, 450],
      neighbourhood: [15, 19, 12, 400],
      hamlet: [destination ? 11 : 12, 17, z < 14 ? 10 : 12, 400]
    }[k];
    if (z < min || z >= max || !inside([x, y], view)) continue;
    if ((layers.languages || layers.boundaries === false) && (k === 'state' || k === 'country')) continue;
    // At 1:1,400,000 only the larger market towns compete with cities.
    // Introduce smaller towns gradually while approaching local scale.
    if (k === 'town' && z < 10 && Number(f.tags.population) < 21000 * ((10 - z) / 2) ** 1.7) continue;
    // Unrelated towns can legitimately share a name. At continental scale
    // give the more significant centre priority when both labels are close.
    const prior = labelledPlaces.get(name);
    if (prior?.some(p => (p[0] - x) ** 2 + (p[1] - y) ** 2 < (z < 9 ? 530 : 275) ** 2)) continue;
    const dot = destination || (z < 9 && k !== 'country' && k !== 'state' && k !== 'sea' && k !== 'language'),
      secondary = k === 'suburb' || k === 'neighbourhood';
    textStyle(size, weight, k === 'state' || k === 'sea');
    const W = ctx.measureText(name).width;
    let yy = dot ? y + 11 : y,
      showName;
    if (k === 'country' && f.capital) {
      const placement = countryLabel(f, W, size);
      if (!placement) continue;
      [x, y] = placement;
      yy = y;
      showName = true;
    } else
      showName = reserve(x, dot ? y + 6 : yy, W, dot ? size + 13 : size, secondary ? 4 : k === 'country' ? 8 : 5);
    if (!showName && dot && (capital === 'yes' || destination)) {
      showName = reserve(x, y - 6, W, size + 13, 5);
      yy = y - 11;
      if (!showName && !reserve(x, y, 8, 8, 3)) continue;
    } else if (!showName) continue;
    // Retain only labels that actually won a slot. Selection should follow
    // the rendered name, even when it moved to make room for a capital.
    if (placeLabels && f.id) {
      const box = [x - W / 2 - 3, yy - size / 2 - 2, x + W / 2 + 3, yy + size / 2 + 2];
      if (showName) placeLabels.push({ feature: f, box });
      if (dot) placeLabels.push({ feature: f, box: centerBox([x, y], 7) });
    }
    if (prior) prior.push([x, y]);
    else labelledPlaces.set(name, [[x, y]]);
    if (dot) {
      ctx.beginPath();
      ctx.arc(x, y, capital === 'yes' ? 3.8 : capital ? 3.1 : 2, 0, Math.PI * 2);
      ctx.fillStyle = capital === 'yes' ? '#36323d' : '#666';
      ctx.fill();
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 1;
      ctx.stroke();
      if (capital === 'yes') {
        ctx.beginPath();
        ctx.arc(x, y, 1.4, 0, Math.PI * 2);
        ctx.fillStyle = '#fff';
        ctx.fill();
      }
    }
    if (!showName) continue;
    label(
      name,
      x,
      yy,
      k === 'country'
        ? '#403a47'
        : k === 'language'
          ? '#155746'
          : k === 'sea'
            ? '#4d80b3'
            : k === 'state'
              ? '#754b73'
              : secondary
                ? '#555'
                : '#222',
      z < 10 ? 3.6 : 3.2
    );
  }
  for (const f of landmarks) {
    const [x, y] = project(f.focus),
      text = f.tags.name;
    if (!inside([x, y], view)) continue;
    const size = z < 13 ? 10 : z < 16 ? 12 : 14,
      scale = z < 13 ? 0.64 : z < 16 ? 0.8 : 1.04;
    if (!reserve(x, y, 22 * scale, 22 * scale, 3)) continue;
    const icon = new Path2D(landmarkGlyphs[f.landmark]);
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(scale, scale);
    ctx.translate(-12, -12);
    ctx.strokeStyle = '#fffffff2';
    ctx.lineWidth = 5;
    ctx.stroke(icon);
    ctx.strokeStyle = '#83482f';
    ctx.lineWidth = 2.05;
    ctx.stroke(icon);
    ctx.restore();
    textStyle(size, 600);
    const W = ctx.measureText(text).width;
    for (const d of [1, -1]) {
      const yy = y + d * (13 * scale + size * 0.7 + 2);
      if (!reserve(x, yy, W, size, 2.5)) continue;
      label(text, x, yy, '#84482d', 3.4, '#fffffff0');
      break;
    }
  }
  for (const f of facilities) {
    const gate = f.tags.aeroway === 'gate',
      heli = f.tags.aeroway === 'heliport',
      former = f.aviation?.status === 'disused',
      air = !former && (f.tags.aeroway === 'aerodrome' || heli);
    if ((!air && !gate && z < (former ? 13 : 11)) || (gate && z < 16) || (air && z > (heli ? 16 : 16.65)))
      continue;
    const [x, y] = project(gate ? f.p[0] : centroid(f.p));
    if (!inside([x, y], view)) continue;
    const text = gate ? f.tags.ref : f.tags.name;
    if (!text) continue;
    const sz = gate ? 10 : z < 12 ? 11 : z < 14 || former ? 12 : 14;
    if (air && layers.pois !== false && reserve(x, y, 17, 17, 2)) {
      const image = iconImage(poiSymbol({ amenity: 'aerodrome' }));
      if (heli) {
        ctx.save();
        ctx.fillStyle = '#2578a0';
        ctx.beginPath();
        ctx.arc(x, y, 8.5, 0, 2 * Math.PI);
        ctx.fill();
        ctx.lineWidth = 1.5;
        ctx.strokeStyle = '#fff';
        ctx.stroke();
        textStyle(12, 700);
        label('H', x, y, '#fff', 0);
        ctx.restore();
      } else if (image?.complete && image.naturalWidth) {
        ctx.save();
        ctx.shadowBlur = 3;
        ctx.shadowColor = '#fff';
        ctx.drawImage(image, x - 9, y - 9, 18, 18);
        ctx.restore();
      }
      placeLabels?.push({ feature: f, box: centerBox([x, y], 9) });
    }
    textStyle(sz, gate ? 600 : 550);
    const yy = y + (air ? 25 : 0),
      width = ctx.measureText(text).width;
    if ((air && z < 10.8) || !reserve(x, yy, width, sz, 3)) continue;
    label(text, x, yy, air ? '#1371ad' : former ? '#716f63' : gate ? '#485d88' : '#a14d52', 3.2, '#ffffffe8');
    if (f.aviation || gate) placeLabels?.push({ feature: f, box: centerBox([x, yy], width * 0.5, sz * 0.6) });
  }
  for (const f of karst) {
    if (f.kind !== 'point' || z < 13.5) continue;
    const [x, y] = project(f.p[0]),
      dry = f.karst.kind === 'doline';
    if (!inside([x, y], view) || (dry && z < 15)) continue;
    const title = dry
      ? '−' + f.tags.depth + ' m'
      : { source: 'Spring', swallow: 'Swallow hole', spring: 'Resurgence', sink: 'Blind valley' }[f.karst.kind];
    textStyle(z < 16 ? 11 : 12, 550, true);
    const w = ctx.measureText(title).width;
    if (reserve(x, y + 18, w + 2, 12, 3)) {
      label(title, x, y + 18, dry ? '#775b3c' : '#035b86', 3.2, '#ffffffe8');
      placeLabels?.push({ feature: f, box: centerBox([x, y + 18], w * 0.5, 8) });
    }
  }
  // Keep the lip selectable even when the adjacent channel is only a hairline.
  fallLabels.sort((a, b) => b.tags.height - a.tags.height);
  for (const f of fallLabels) {
    const [x, y] = project(f.p[0]);
    if (!inside([x, y], view)) continue;
    const size = z < 12 ? 10 : 11;
    textStyle(size, 550, true);
    const close = f.fall && z >= 16,
      name = f.tags.name,
      drop = f.tags.height + ' m' + (close ? ' · ' + fallNames[f.fall.type] : ''),
      width = Math.max(ctx.measureText(name).width, ctx.measureText(drop).width);
    // Stack the label on the upstream side, clear of the pool.
    const above = close && f.fall.foot[1] > f.p[0][1],
      gap = close ? Math.max(4, f.fall.width * px * 0.5) : 4,
      top = above ? y - size * 2.1 - gap : y + size + gap;
    const full = z >= 13,
      height = full ? size * 3.6 + gap - 4 : size * 2.4,
      centre = y + (above ? -1 : 1) * (full ? 11 + (gap - 4) / 2 : 6);
    if (!reserve(x, centre, width, height, z < 12 ? 12 : 5)) continue;
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#16759e';
    ctx.strokeStyle = '#f9fcff';
    ctx.beginPath();
    ctx.arc(0, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.stroke();
    ctx.beginPath();
    ctx.lineCap = 'round';
    for (let k = 0; k < 3; k++) {
      ctx.moveTo(-3.6 + 1.1 * k, -0.2 - 1.5 * k);
      ctx.quadraticCurveTo(-1 + 2 * k, -0.2 - 1.5 * k, -1 + 2 * k, 1.3 - 1.5 * k);
      ctx.lineTo(-1 + 2 * k, 3.1 - 0.45 * k);
    }
    ctx.lineWidth = 1.05;
    ctx.stroke();
    ctx.restore();
    label(name, x, top, '#17638c', 3.1);
    if (full) {
      textStyle(size - 1);
      label(drop, x, top + size * 1.1, '#17638c', 3);
    }
    placeLabels?.push({
      feature: f,
      box: centerBox(
        [x, close ? top + size * 0.55 : centre],
        Math.max(8, width * 0.5),
        close ? size * 1.2 : height * 0.5
      )
    });
  }
  summitLabels.sort((a, b) => b.tags.ele - a.tags.ele);
  const regionalPeaks = [];
  for (const f of summitLabels) {
    const [x, y] = project(f.p[0]),
      name = f.tags.name,
      alt = f.tags.ele + ' m';
    if (!inside([x, y], view)) continue;
    const size = z < 12 ? 10 : 11;
    textStyle(size, 500, true);
    if (z < 10) {
      const space = z < 9 ? 98 : 75;
      if (regionalPeaks.some(p => (x - p[0]) ** 2 + (y - p[1]) ** 2 < space * space)) continue;
      if (!reserve(x, y + (z >= 9 ? 6 : 0), z >= 9 ? ctx.measureText(alt).width : 11, z >= 9 ? 23 : 10, 6))
        continue;
      regionalPeaks.push([x, y]);
    } else {
      const width = Math.max(ctx.measureText(alt).width, name ? ctx.measureText(name).width : 0);
      if (!reserve(x, y + (name ? 11 : 6), width, name ? size * 3.6 : size * 2.3, z < 12 ? 9 : 4)) continue;
    }
    ctx.fillStyle = '#906645';
    ctx.strokeStyle = '#ffffffea';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y - 5);
    ctx.lineTo(x - 4.5, y + 3.8);
    ctx.lineTo(x + 4.5, y + 3.8);
    ctx.closePath();
    ctx.stroke();
    ctx.fill();
    if (z < 9) continue;
    if (z < 10) {
      textStyle(size - 1);
      label(alt, x, y + size + 2, '#805838');
      continue;
    }
    if (name) label(name, x, y + size + 2, '#805838');
    textStyle(size - 1);
    label(alt, x, y + (name ? size * 2.1 : size) + 2, '#805838');
  }
  if (z >= 8 && z < 15) {
    // At regional scale only the largest visible parks can support a
    // readable name. Reserve both lines together after placing settlements.
    if (z < 9) reserves.sort((a, b) => area(b.p) - area(a.p));
    for (const f of reserves) {
      const size = z < 11 ? 10 : 12,
        name = f.tags.name;
      textStyle(size, 550, true);
      let lines = [name],
        width = ctx.measureText(name).width;
      if (z < 9) {
        const extent = Math.sqrt(area(f.p)) * px;
        if (extent < 44) continue;
        if (width > extent * 1.7) {
          const words = name.split(' ');
          for (let k = 1; k < words.length; k++) {
            const pair = [words.slice(0, k).join(' '), words.slice(k).join(' ')];
            const measured = Math.max(...pair.map(t => ctx.measureText(t).width));
            if (measured < width) {
              width = measured;
              lines = pair;
            }
          }
        }
        if (width > extent * 3.3) continue;
      }
      const height = size + (lines.length - 1) * (size + 2);
      const safe = z < 9 ? [width / 2 + 3, height / 2 + 2, w - width / 2 - 3, h - height / 2 - 2] : view;
      const centre = f.focus || centroid(f.p);
      for (const p of [centre, ...f.p.filter((_, i) => !(i % 10)).map(q => lerp(centre, q, 0.45))]) {
        const [x, y] = project(p);
        if (!inside([x, y], safe) || !contains(p, f.p) || !reserve(x, y, width, height, 5)) continue;
        lines.forEach((t, i) =>
          label(t, x, y + (i - (lines.length - 1) / 2) * (size + 2), '#276d40', 3.4, '#ffffffeb')
        );
        placeLabels?.push({
          feature: f,
          box: [x - width / 2 - 3, y - height / 2 - 2, x + width / 2 + 3, y + height / 2 + 2]
        });
        break;
      }
    }
  }
  // A single named street or route can be split into many short ways. Keep
  // their projected labels apart even when every way gets a centre candidate.
  const repetitions = new Map();
  function reserveLineLabel(key, spacing, x, y, width, height, margin, angle) {
    const positions = repetitions.get(key);
    if (positions?.some(p => (p[0] - x) ** 2 + (p[1] - y) ** 2 < spacing * spacing)) return false;
    if (!reserve(x, y, width, height, margin, angle)) return false;
    if (positions) positions.push([x, y]);
    else repetitions.set(key, [[x, y]]);
    return true;
  }
  function badges() {
    if (z < 8 || z >= 17 || layers.roads === false) return;
    textStyle(z < 13 ? 9 : 10, 500);
    for (const cls of ['motorway', 'trunk', 'primary', 'secondary', 'tertiary']) {
      if ((cls === 'primary' && z < 10) || (cls === 'secondary' && z < 11) || (cls === 'tertiary' && z < 13))
        continue;
      for (const f of roads['g' + cls] || []) {
        const text = f.tags.ref;
        if (!text) continue;
        const ww = ctx.measureText(text).width + 8,
          l = length(f.p) * px;
        if (l < ww + 12) continue;
        const n = Math.max(1, Math.floor(l / 346));
        for (let k = 0; k < n; k++) {
          const [x, y] = project(along(f.p, (l * (k + 0.5)) / n / px));
          if (!inside([x, y], view) || !reserveLineLabel('ref/' + text, 265, x, y, ww, 13, 7)) continue;
          ctx.fillStyle = C[cls + '-fill'] || '#fff';
          ctx.strokeStyle = C[cls + '-casing'] || '#777';
          ctx.lineWidth = 0.75;
          ctx.beginPath();
          ctx.roundRect(x - ww / 2, y - 6.6, ww, 13.2, 3);
          ctx.fill();
          ctx.stroke();
          label(text, x, y + 0.3, C[cls + '-shield'] || '#444', 0);
        }
      }
    }
  }
  badges();
  const here = f => project(f.kind === 'point' ? f.p[0] : centroid(f.p));
  if (z >= 14)
    for (const f of labels) {
      const [x, y] = here(f),
        name = f.tags.name;
      if (!inside([x, y], view)) continue;
      if (f.campus?.kind === 'building') {
        textStyle(11, 650);
        const text = z >= 18.1 ? f.tags.ref + ' · ' + name : f.tags.ref;
        const ww = ctx.measureText(text).width + 9;
        if (!reserve(x, y, ww, 17, 2)) continue;
        ctx.fillStyle = f.campus.role === 'residence' ? '#665786' : '#204d5a';
        ctx.fillRect(x - ww / 2, y - 8.5, ww, 17);
        label(text, x, y, '#fffdf0', 0);
        continue;
      }
      if (f.campus?.kind === 'campus' && z >= 15.5) continue;
      const size = z >= 16 ? 12 : 10;
      textStyle(size, 450, !!(f.tags.leisure || f.tags.water));
      const max = Math.max(54, (f.box[2] - f.box[0]) * px * 1.1),
        ww = ctx.measureText(name).width;
      if (ww > max * 1.5 || !reserve(x, y, ww, size, 2)) continue;
      label(
        name,
        x,
        y,
        f.tags.water
          ? C['water-text']
          : f.tags.leisure
            ? '#228036'
            : f.tags.amenity === 'hospital'
              ? '#ae2929'
              : '#875513'
      );
    }
  // Use distance along the line, never the viewport edges, to phase repeats.
  function pathLabels(list, water = false) {
    if (!list.length) return;
    const measured = new Map();
    let currentSize;
    for (const f of list) {
      const name = f.tags.name;
      if (!name || f.tags.bridge) continue;
      const type = f.tags.highway,
        majorRoad = major.includes(type) || type === 'tertiary';
      // Public service streets include signed alleys and named lanes with
      // no subtype. Yard access, parking aisles and driveways are local detail.
      if (
        type === 'service' &&
        ((f.tags.service && f.tags.service !== 'alley') ||
          (f.tags.access && !['yes', 'public', 'permissive'].includes(f.tags.access)))
      )
        continue;
      if (!water && z < (majorRoad ? 13.85 : 15)) continue;
      const size = water ? clamp(z - 3, 10, 13) : clamp(Math.floor(z) - (majorRoad ? 4 : 6), 9, 13);
      const l = length(f.p) * px;
      if (l < 9) continue;
      if (size !== currentSize) {
        currentSize = size;
        textStyle(size, 400, water);
        measured.clear();
      }
      let ww = measured.get(name);
      if (ww === undefined) {
        ww = ctx.measureText(name).width;
        measured.set(name, ww);
      }
      if (l < ww + 9) continue;
      const n = Math.max(1, Math.round(l / (water ? 486 : 327)));
      const cap = Math.min(250, n);
      for (let j = 0; j < cap; j++) {
        const d = ((j + 0.5) * l) / cap;
        const p = project(along(f.p, d / px));
        if (!inside(p, view)) continue;
        const a = project(along(f.p, (d - ww * 0.49) / px)),
          b = project(along(f.p, (d + ww * 0.49) / px));
        if (dist(a, b) < ww * 0.91 || dist(lerp(a, b, 0.5), p) > size * 0.53) continue;
        let angle = Math.atan2(b[1] - a[1], b[0] - a[0]);
        if (angle > Math.PI / 2) angle -= Math.PI;
        if (angle < -Math.PI / 2) angle += Math.PI;
        const key = (water ? 'river/' : 'road/') + name;
        if (!reserveLineLabel(key, Math.max(water ? 335 : 215, ww + 65), ...p, ww, size, 1.4, angle)) continue;
        ctx.save();
        ctx.translate(...p);
        ctx.rotate(angle);
        label(
          name,
          0,
          0.3,
          water ? C['water-text'] : majorRoad ? '#37342b' : '#333',
          water ? 2.2 : 2,
          water ? '#d8f3fbc7' : '#ffffffc8'
        );
        ctx.restore();
      }
    }
  }
  if (z >= 12) pathLabels(rivers, true);
  const priorities = { station: 14, entrance: 13, hospital: 12, pharmacy: 10, bus_stop: 8, parking: 4, bench: 1 };
  const minimumZoom = { station: 12, entrance: 17, bench: 18 };
  const exits = new Map();
  const stationNames = new Map();
  // Filter before sorting and compute each stable tie-breaker only once.
  const ordered = [];
  if (layers.pois !== false && z >= 12) {
    for (const f of pois) {
      const marker = poiSymbol(f.tags),
        ico = marker[0],
        worship = f.tags.amenity === 'place_of_worship';
      if (f.stationId && ico === 'entrance' && z >= minimumZoom.entrance) exits.set(f.stationId, here(f));
      const firstZoom = minimumZoom[ico] ?? (worship ? 14 : f.tags.shop ? 16 : 15);
      if (!ico || z < firstZoom) continue;
      const p = here(f);
      if (!inside(p, view)) continue;
      ordered.push({ f, marker, p, score: worship ? 12 : priorities[ico] || 5, sortKey: hash(f.id) });
    }
    ordered.sort((a, b) => b.score - a.score || a.sortKey - b.sortKey);
  }
  function businesses(high) {
    let fontSet = false;
    for (const { f, marker, p, score } of ordered) {
      if (score >= 9 !== high) continue;
      const [ico, col] = marker,
        [x, y] = p,
        worshipSite = f.tags.amenity === 'place_of_worship';
      const size = ico === 'station' ? 13 : ico === 'bench' ? 9 : z >= 17 ? 14 : 12;
      if (!reserve(x, y, size, size, z >= 17 ? 2.4 : z >= 16 ? 4.5 : 8.5)) continue;
      const im = iconImage(marker);
      if (im && im.complete && im.naturalWidth) {
        ctx.save();
        ctx.shadowColor = '#fff';
        ctx.shadowBlur = 2.4;
        ctx.drawImage(im, x - size / 2, y - size / 2, size, size);
        ctx.restore();
      } else {
        ctx.fillStyle = col;
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 1.15;
        ctx.beginPath();
        ctx.arc(x, y, ico === 'station' ? 5 : 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      }
      const name = f.tags.name;
      if (
        !name ||
        (ico === 'entrance' && stationNames.get(f.stationId) === name) ||
        z < (ico === 'station' ? 13 : worshipSite ? 15 : ico === 'bus_stop' ? 17 : f.tags.shop ? 17 : 16.4)
      )
        continue;
      const fs = z > 18 ? 11 : 10;
      if (!fontSet) {
        textStyle(fs, 400);
        fontSet = true;
      }
      const ww = ctx.measureText(name).width;
      // Prefer a label above the station if its lower position would hide
      // the street entrance. The original position remains a fallback.
      const dy = size * 0.5 + fs * 0.5 + (z < 16 ? 11 : 6);
      const exit = ico === 'station' && exits.get(f.id);
      const above =
        exit &&
        inside(exit, view) &&
        Math.abs(exit[0] - x) < ww / 2 + 11 &&
        Math.abs(exit[1] - y - dy) < fs / 2 + 11;
      for (const sign of above ? [-1, 1] : [1, -1]) {
        const cy = y + sign * dy;
        if (reserve(x, cy, ww, fs, 0.9)) {
          // Keep the entrance symbol, and use its name as a fallback
          // when the linked station label was hidden or off screen.
          if (ico === 'station' && inside([x, cy], [0, 0, w, h])) stationNames.set(f.id, name);
          label(name, x, cy, f.tags.shop ? C['shop-text'] : col, 2.4, '#ffffffe6');
          break;
        }
      }
    }
  }
  businesses(true);
  if (z >= 13 && layers.roads !== false)
    for (const cls of roadOrder.slice(z >= 17 ? 4 : 5).reverse()) pathLabels(roads['g' + cls] || []);
  if (z >= 16 && layers.roads !== false) drawDirections(ctx, roads, px, project, w, h, reserve);
  businesses(false);
  if (z >= 17 && layers.buildings !== false) {
    textStyle(10, 400);
    for (const f of addresses) {
      const [x, y] = here(f),
        text = f.tags['addr:housenumber'];
      if (reserve(x, y, text.length * 5.9, 9, 2.25)) label(text, x, y, '#666', 2.2, '#fff9');
    }
  }
}

// Survey colours for the Outer Isles. Draw submerged cuts and ground works
// before the carried levels. Keep points and names above every deck.
function drawIslands(ctx, fs, project, px, z, layers) {
  const fills = {
    tarn: '#69b1c7', plaza: '#eae4d9', stack: '#928b78', hall: '#d5bca9', deck: '#e6decd', tidal: '#84c0bfad', fill: '#d6d0bd',
    crater: '#7abaca', lava: '#706364b5', spring: '#49bcb5', hazard: '#ea633a36',
    cirque: '#d8ebf2ac', plateau: '#d8dfa458', scar: '#c89069a3', debris: '#c1a489b9', tundra: '#aac2b6a6',
    fan: '#d8ac71b0', grove: '#7db188', well: '#65b6c9', quarry: '#c5aea38a', crop: '#cacc88',
    apron: '#cfcdc7', hospital: '#f3dbdc', stadium: '#dbcdc0', pitch: '#86bb89', minster: '#eadbc2',
    refinery: '#e1c8c3', steelworks: '#d7c3bb', logistics: '#d7c7ca', source: '#80bbcc',
    farmyard: '#e9d7b8', paddock: '#b3cc96'
  };
  const rail = { M2: '#c1800e', T3: '#218665', A5: '#5364ba', F1: '#9b4539', C4: '#963e73' };
  const contour = { fault: '#ae4b37', dune: '#c4944e', scarp: '#866650', rim: '#855a49',
    gully: '#a46835', ridge: '#8e715f', siding: '#656465', wall: '#806a5a', pipe: '#8e706a' };
  const rank = f => f.kind === 'point' ? 25 : f.isle.role === 'service' ? 20 :
    f.isle.role === 'plaza' ? -22 : f.kind === 'area' && !f.tags.building && f.isle.role !== 'deck' ? -20 :
    4 * Number(f.tags.layer || 0) + (f.kind === 'area' ? (f.tags.building ? 2 : 0) : 1);
  const labels = [], used = [];
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const stroke = (colour, width, dash = []) => {
    ctx.strokeStyle = colour;
    ctx.lineWidth = width;
    ctx.setLineDash(dash);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  for (const f of fs.slice().sort((a, b) => rank(a) - rank(b))) {
    const t = f.tags, r = f.isle.role, width = Math.max(1.5, px * (f.isle.width || 1));
    const buried = t.tunnel || +t.layer < 0;
    const ink = '#584e46', dash = buried ? [5, 4] : [];
    ctx.beginPath();
    ctx.moveTo(...project(f.p[0]));
    for (let i = 1; i < f.p.length; i++) ctx.lineTo(...project(f.p[i]));
    if (f.kind === 'area') {
      ctx.closePath();
      ctx.fillStyle = buried ? '#b1a7b6bd' : fills[r] || '#dccbb1';
      ctx.fill();
      stroke(r === 'hazard' ? '#bd4a2c' : t.water ? '#5895a6' : r === 'crop' ? '#808a55' : '#7464549c',
        r === 'hazard' ? 1.8 : .87, r === 'hazard' ? [6, 4] : dash);
    } else if (f.kind === 'line') {
      if (r === 'service') {
        stroke('#fffff8', 4.3);
        stroke(rail[t.ref] || '#62567c', 2.8, t.aerialway ? [8, 3] : []);
        for (const j of f.isle.towers) {
          ctx.fillStyle = '#56344c';
          const [x, y] = project(f.p[j]);
          ctx.fillRect(x - 2, y - 2, 4, 4);
        }
      } else if (t.highway) {
        const foot = t.highway === 'footway' || t.highway === 'steps';
        stroke(buried ? '#736279' : t.bridge ? '#7d6c57' : '#a4937f', width + (t.bridge ? 2.4 : 1.4), dash);
        stroke(r === 'arch' ? '#b5987b' : buried ? '#dad1da' : foot ? '#fff3d2' : '#fffffd', width, dash);
        if (f.isle.loop) stroke(buried ? '#ac5748' : '#0f887d', Math.max(1.34, width * .39), dash);
        else if (r === 'stairs') stroke('#bf673d', width, [1.3, 3]);
        else if (foot && !buried) stroke('#ca7657', 1.24, [2.1, 3.1]);
      } else if (r === 'channel') stroke('#418eb5', width, dash);
      else stroke(t.barrier === 'hedge' ? '#577e46' : contour[r] || ink,
        r === 'wall' ? Math.max(1.7, px * .75) : 1.42, r === 'fault' || r === 'gully' ? [5, 3] : []);
    } else if (r !== 'island') {
      const [x, y] = project(f.p[0]), stop = r === 'station', view = r === 'visit';
      if (r === 'parking' && z >= 16) {
        ctx.fillStyle = '#36699d';
        ctx.fillRect(x - 6, y - 6, 12, 12);
        ctx.fillStyle = 'white';
        ctx.font = 'bold 10px sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('P', x, y + .6);
        continue;
      }
      const size = view ? z < 14 ? 3 : 6 : stop ? 5 : r === 'tank' ? Math.max(3, px * (f.isle.radius || 6)) : 2.25;
      ctx.moveTo(x + size, y);
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fillStyle = view ? '#ad462d' : stop ? rail[t.ref] || '#455890' :
        ['palm','cypress','orchard'].includes(r) ? '#578454' : r === 'door' ? '#385f54' : '#89786f';
      ctx.fill();
      stroke('#fffcf3', view || stop ? 1.9 : .75);
      if (view && z >= 14) {
        ctx.fillStyle = 'white';
        ctx.fillRect(x - 1.4, y - 1.4, 2.8, 2.8);
      }
    }
    if (layers.labels === false || !t.name) continue;
    const big = r === 'island' && z >= 11 && z < 15;
    const main = r === 'visit' && z >= 14 || r === 'station' && z >= 15;
    if (big || main || z >= 17 && (r === 'hall' || r === 'road') || z >= 14 && ['crater','source','lava','quarry'].includes(r)) {
      const pos = f.kind === 'area' ? centroid(f.p) : f.kind === 'line' ? along(f.p, length(f.p) / 2) : f.p[0];
      const [x, y] = project(pos);
      labels.push({ x, y: y - (f.kind === 'point' ? 17 : 0), main, big,
        text: (r === 'station' ? t.ref + ' · ' : '') + t.name, role: r });
    }
  }
  ctx.textBaseline = 'middle';
  ctx.textAlign = 'center';
  for (const a of labels.sort((a,b) => Number(b.big) - Number(a.big) || Number(b.main) - Number(a.main))) {
    ctx.font = (a.big ? 'bold 15' : a.main ? '600 12' : '11') + 'px "Noto Sans", sans-serif';
    const half = ctx.measureText(a.text).width / 2 + 5;
    const b = [a.x - half, a.y - 9, a.x + half, a.y + 9];
    if (used.some(q => hits(q, b))) continue;
    used.push(b);
    ctx.lineWidth = 3;
    ctx.strokeStyle = '#fffff2e8';
    ctx.strokeText(a.text, a.x, a.y);
    ctx.fillStyle = a.role === 'visit' ? '#843924' : a.role === 'station' ? '#383568' : '#374740';
    ctx.fillText(a.text, a.x, a.y);
  }
  ctx.restore();
}

// Preserve the cadastral footprint. The two washes meet on the longer
// axis of the surveyed rectangle, even if a terrace wall or a tagged
// church entrance has introduced extra collinear points.
function drawShireRoofPlan(ctx, f, project, px, z) {
  const ps = f.p.filter((p, i) => segDist2(p, f.p.at(i - 1), f.p[(i + 1) % f.p.length]) > 0.004 ** 2);
  if (ps.length !== 4 || f.holes?.length) return;
  if (dist(ps[0], ps[1]) < dist(ps[0], ps[3])) ps.push(ps.shift());
  const [a, b, c, d] = ps.map(project);
  const l = lerp(a, d, 0.5), r = lerp(b, c, 0.5);
  const tags = f.tags;
  ctx.save();
  const fill = (ring, color) => {
    ctx.beginPath();
    ctx.moveTo(...ring[0]);
    for (let i = 1; i < ring.length; i++) ctx.lineTo(...ring[i]);
    ctx.closePath();
    ctx.fillStyle = color;
    ctx.fill();
  };
  const lit = (l[0] - a[0]) * 0.56 + l[1] - a[1] > 0;
  fill([a, b, c, d], tags['roof:colour']);
  fill([a, b, r, l], lit ? '#fff1d884' : '#f5e1ce45');
  fill([d, c, r, l], lit ? '#f5e1ce45' : '#fff1d884');
  ctx.lineWidth = 0.71;
  ctx.strokeStyle = '#674c37a6';
  ctx.beginPath();
  ctx.moveTo(...l);
  ctx.lineTo(...r);
  ctx.stroke();
  if (z >= 18.1) {
    ctx.translate(...l);
    ctx.rotate(Math.atan2(r[1] - l[1], r[0] - l[0]));
    if (tags.building === 'church') {
      if (ps[1][0] < ps[0][0]) {
        ctx.translate(dist(l, r), 0);
        ctx.scale(-1, 1);
      }
      const s = Math.min(dist(a, d) * 0.68, px * 6.2);
      ctx.fillStyle = '#d4c2a8';
      ctx.fillRect(0.8 * px, -s / 2, s, s);
      ctx.strokeRect(0.8 * px, -s / 2, s, s);
      ctx.fillStyle = '#897969';
      ctx.fillRect(1.1 * px, -s / 2 + 0.3 * px, s - 0.6 * px, s - 0.6 * px);
    } else if (tags['roof:material'] === 'thatch') {
      ctx.fillStyle = '#f5d495b8';
      ctx.fillRect(0, -0.32 * px, dist(l, r), 0.64 * px);
    }
  }
  ctx.restore();
}
