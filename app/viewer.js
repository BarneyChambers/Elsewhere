// UI and interactions. The procedural engine has no dependency on this file.
const $ = id => document.getElementById(id);
const all = selector => Array.from(document.querySelectorAll(selector));
const glyphs = {
  ...landmarkGlyphs,
  plus: 'M4 12h16M12 4v16',
  minus: 'M4 12h16',
  x: 'M6 6l12 12M18 6 6 18',
  dice: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2M7.5 7.5h.2M16.3 7.5h.2M7.5 16.5h.2M16.3 16.5h.2M12 12h.2',
  enter: 'M20 5v10H4m6-6-6 6 6 6',
  download: 'M12 3v12m-5-5 5 5 5-5M4 15v4a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-4',
  layers: 'm12 3 10 5-10 5L2 8zM2 12l10 5 10-5M2 16l10 5 10-5',
  globe: 'M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0M2 12h20M12 2c-5.2 4-5.2 16 0 20M12 2c5.2 4 5.2 16 0 20',
  compass: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-6-4-2.6 5.4L8 16l2.6-5.4z',
  home: 'm3 10 9-7 9 7M5 9v11h5v-6h4v6h5V9',
  link: 'M10 13a5 5 0 0 0 7.1 0l3-3A5 5 0 0 0 13 3l-1.8 1.8m2.8 6.2a5 5 0 0 0-7.1 0l-3 3A5 5 0 0 0 11 21l1.8-1.8',
  drive:
    'M3 10l2.6-6h12.8l2.6 6M3 10h18a1 1 0 0 1 1 1v6H2v-6a1 1 0 0 1 1-1ZM5 13.5h2m10 0h2M4 17v2.5h3V17m10 0v2.5h3V17',
  walk: 'M15 4a1.7 1.7 0 1 1-3.4 0A1.7 1.7 0 1 1 15 4ZM5.5 12.5l1-3.5 5-2 2.5 1 2 3.5 3.5 1M12 7.5l-1.5 6 4.5 3 1 5M10.5 14l-1.8 4-4 3',
  cycle:
    'M9 16a4 4 0 1 1-8 0 4 4 0 1 1 8 0Zm14 0a4 4 0 1 1-8 0 4 4 0 1 1 8 0ZM5 16l4-8h6l-4 8H5Zm6 0L8 5H6m8-1h2l3 12',
  wheelchair:
    'M11 4a1.65 1.65 0 1 1-3.3 0A1.65 1.65 0 1 1 11 4ZM9 8l1 6h6l3 6 2-1M10 10h5m-9 1a5.5 5.5 0 1 0 8 6',
  train:
    'M4 15V6a3 3 0 0 1 3-3h10a3 3 0 0 1 3 3v9a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3ZM4 11h16M12 4v7m-4 4h1m6 0h1M9 18l-3 3m9-3 3 3',
  route:
    'M8 6a3 3 0 1 1-6 0 3 3 0 0 1 6 0Zm14 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0ZM8 6h9a3 3 0 1 1 0 6H7a3 3 0 1 0 0 6h9',
  expand: 'M3 9V3h6m6 0h6v6M3 15v6h6m6 0h6v-6',
  collapse: 'M3 9h6V3m6 0v6h6M3 15h6v6m6 0v-6h6',
  search: 'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  pin: 'M20 10c0 6-8 12-8 12S4 16 4 10a8 8 0 0 1 16 0Zm-5 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-13-3a3 3 0 0 1 6 .4c0 2-3 2.1-3 4.3M12 17h.1',
  reset: 'M3 11a9 9 0 1 1 2 7M3 5v6h6',
  right: 'm9 6 6 6-6 6',
  tree: 'M12 2 5 11h3l-5 7h18l-5-7h3L12 2Zm0 16v4',
  type: 'M4 7V4h16v3M12 4v16m-4 0h8',
  building: 'M4 21V6h10v15M14 11h6v10M2 21h20M8 10h2M8 14h2M8 18h2',
  road: 'M8 3 3 21m13-18 5 18M12 5v3m0 5v5',
  water: 'M3 8q3-3 6 0t6 0 6 0M3 13q3-3 6 0t6 0 6 0M3 18q3-3 6 0t6 0 6 0',
  terrain: 'M2 19 9 6l4 7 3-6 6 12ZM6 12l3 1 2-2m2 2 3 6',
  town: 'M3 21h18M6 21V9l6-4 6 4v12M10 21v-6h4v6M12 5V2m0 0h5'
};
function iconSVG(name, size = 19) {
  return (
    '<svg width="' +
    size +
    '" height="' +
    size +
    '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="' +
    (name === 'dice' ? 2.1 : 1.8) +
    '" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' +
    glyphs[name] +
    '"/></svg>'
  );
}
for (const el of all('[data-icon]'))
  el.innerHTML = iconSVG(el.dataset.icon, ['pin', 'help'].includes(el.dataset.icon) ? 16 : 19);

const map = $('map'),
  vp = $('viewport'),
  ctx = map.getContext('2d', { alpha: false });
const hostFrame = window.frameElement?.dataset?.atlas === '1' ? window.frameElement : null;
const state = { seed: 'Halcyon', x: 0, y: -165, z: 15.65 };
const defaultLayers = {
  languages: false,
  boundaries: true,
  terrain: true,
  waterways: true,
  land: true,
  buildings: true,
  roads: true,
  pois: true,
  labels: true
};
const layers = { ...defaultLayers };
const recentMaps = new RecentMaps((navigator.deviceMemory <= 4 ? 24 : 80) * 1024 ** 2);
let worldProgress = null, pendingRestore;
const reduced = window.matchMedia('(prefers-reduced-motion:reduce)').matches;
const ratio = () => Math.min(window.devicePixelRatio || 1, 2);
let cameraHash, requestedPlace, tourLink, requestedTraffic;
function readLink() {
  const query = location.hash.slice(1) || hostFrame?.dataset.viewport || '';
  const params = new URLSearchParams(query);
  let selected;
  if (Array.from(params.keys()).some(k => /^(?:seed$|ew(?:[0-9]|world))/i.test(k))) {
    try {
      selected = readViewSeed(query);
    } catch {
      return false;
    }
  }
  cameraHash = location.hash;
  // Only restore a place that the world worker finds in a known tour.
  // The URL never supplies a worker command or a feature to render.
  requestedTraffic=params.get('traffic')==='1';
  const tour = params.get('tour');
  const feature = params.get('feature');
  requestedPlace =
    ['levels', 'landforms', 'infrastructure', 'heritage', 'shires', 'isles', 'geomorphology'].includes(tour) && feature && feature.length <= 200
      ? { tour, feature }
      : null;
  if (requestedPlace?.tour === 'infrastructure' && ['court', 'sports', 'garden'].includes(params.get('gate')))
    requestedPlace.gate = params.get('gate');
  tourLink = null;
  if (selected !== undefined) state.seed = selected;
  for (const k of ['x', 'y', 'z']) if (params.has(k) && Number.isFinite(+params.get(k))) state[k] = +params.get(k);
  state.x = clamp(state.x, -(2 ** 39), 2 ** 39);
  state.y = clamp(state.y, -(2 ** 39), 2 ** 39);
  state.z = clamp(state.z, 4, 19);
}
function writeLink() {
  // A link or history navigation updates location before hashchange runs.
  // An older queued paint must not replace the new destination in between.
  if (location.hash !== cameraHash) return;
  const hash = shareViewLink('', state, active === 'streets', tourLink);
  if (hash === cameraHash) return;
  try {
    history.replaceState(null, '', hash);
    cameraHash = location.hash;
  } catch {}
}
const initialLinkValid = readLink() !== false;
let lookupWorld,
  terrainWorker,
  shot,
  extraShot,
  pending,
  latest,
  id = 0,
  paintId = 0,
  lastUpdate = 0,
  fly = 0,
  zTarget = state.z,
  active = '',
  picked = null,
  canyonCursor = null,
  islePoint = null,
  riverPoint = null,
  riverLine = null,
  routeMode = false,
  travelMode = 'drive',
  routeSnap = 80,
  waypoints = [],
  upperLanes = [],
  journey,
  routeId = 0;
let tourRows = null,
  tourKind = 'districts',
  tourId = 0,
  landmarkRows = null,
  landmarkId = 0;
let placeMode = 'explore',
  nearbyId = 0,
  nearbyTimer,
  nearbyRows = [],
  nearbyPins = [],
  nearbyFocus = -1,
  nearbyKey = '',
  nearbyOrigin = null;
let cursor = null,
  updateTimer,
  noticeTimer,
  spinTimer,
  saveId;
// Start generation immediately. Glyphs and symbols only gate drawing.
let readyFonts;
const workersURL = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }));
const worldAt = ([u, v]) => [
  state.x + (u - map.clientWidth / 2) * metersPerPixel(state.z),
  state.y + (v - map.clientHeight / 2) * metersPerPixel(state.z)
];
const screen = ([x, y]) => [
  (x - state.x) / metersPerPixel(state.z) + map.clientWidth / 2,
  (y - state.y) / metersPerPixel(state.z) + map.clientHeight / 2
];
const viewportBox = () => [...worldAt([0, 0]), ...worldAt([map.clientWidth, map.clientHeight])];
function notify(msg, timeout = 3300) {
  const el = $('notice');
  el.textContent = msg;
  el.hidden = false;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (el.hidden = true), timeout);
}
function measure(m) {
  return m >= 1000 ? Number((m / 1000).toFixed(2)).toLocaleString('en-GB') + ' km' : Math.round(m) + ' m';
}
function updateHUD() {
  if (!lookupWorld) return;
  const z = state.z,
    m = metersPerPixel(z),
    v = map.clientWidth < 620 ? 74 : 103;
  const d = 10 ** Math.floor(Math.log10(v * m)),
    step = ([5, 2, 1].find(i => i * d <= v * m) || 1) * d;
  $('scale').querySelector('b').style.width = Math.max(18, Math.round(step / m)) + 'px';
  $('scale').querySelector('span').textContent = measure(step);
  $('zoom').textContent = 'Z ' + z.toFixed(1);
  const pos = cursor ? worldAt(cursor) : [state.x, state.y];
  $('where').textContent =
    'X ' +
    Math.round(pos[0]).toLocaleString('en-GB') +
    '   Y ' +
    Math.round(pos[1]).toLocaleString('en-GB') +
    ' m';
  $('plus').disabled = z >= 19;
  $('minus').disabled = z <= 4;
  if (shot?.outline) {
    $('district').textContent = 'Preview';
    $('district').title = 'Street details are loading';
    $('language').hidden = true;
    return;
  }
  if (performance.now() - lastUpdate > 130 || !lastUpdate) {
    const point = [state.x, state.y];
    const towns =
      z < 9
        ? []
        : lookupWorld.placesIn(centerBox(point, 24900), 0).filter(t => t.metro && dist(t.p, point) < 23400);
    if (!towns.length && z >= 12)
      towns.push(
        ...lookupWorld
          .placesIn(centerBox(point, 6880))
          .filter(t => dist(t.p, point) < t.r * 1.32)
          .sort((a, b) => dist2(a.p, point) - dist2(b.p, point))
      );
    const country = lookupWorld.countryAt(...point);
    const biome = lookupWorld.terrainAt(...point);
    const region = lookupWorld.region(...point);
    $('district').textContent =
      towns[0]?.name || country?.name || (biome.ocean ? seaLabelAt(lookupWorld, point) || 'Open sea' : region);
    $('district').title = country ? country.name + ' · ' + country.capital.name + ' · ' + region : biome.name;
    const lang = lookupWorld.languageAt(...point);
    $('language').textContent = lang.code.toUpperCase();
    $('language').title = lang.name + ' · ' + lang.native;
    $('language').hidden = z < 8 || biome.ocean;
    const village = !biome.water && isShire(towns[0]);
    const surface = biome.water ? word(biome.water) : village ? 'English village' : biome.name;
    $('biome').querySelector('span').textContent = surface;
    $('biome').querySelector('i').style.background = biome.water ? '#8acada' : village ? '#779448' : biome.color;
    // Computing the graded surface can build a whole street plan. Narrow
    // layouts hide this tooltip, so skip that query until it is visible.
    if ($('biome').offsetWidth) $('biome').title = biome.seafloor
      ? surface + ' · ' + (-biome.bedElevation).toFixed(2) + ' m deep · ' + biome.seafloor.join(' · ')
      : biome.ocean
      ? surface
      : (village ? 'English countryside · ' + biome.name : surface) +
        ' · ' +
        (z >= 12 && !biome.water ? Math.round(lookupWorld.groundAt(...point)) : biome.elevation) +
        ' m elevation · ' +
        Math.round(biome.moisture * 100) +
        '% moisture index';
    lastUpdate = performance.now();
  }
}
function resize() {
  const r = ratio(),
    w = vp.clientWidth,
    h = vp.clientHeight;
  map.style.width = w + 'px';
  map.style.height = h + 'px';
  map.width = Math.round(w * r);
  map.height = Math.round(h * r);
  ctx.setTransform(r, 0, 0, r, 0, 0);
  requestPaint();
  schedule(0, true, !shot && !pending);
}
function paintOverlay() {
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  function trace(ps) {
    ctx.beginPath();
    ps.forEach((p, i) => {
      const q = screen(p);
      i ? ctx.lineTo(...q) : ctx.moveTo(...q);
    });
  }
  if (active === 'places' && nearbyRows.length) {
    const origins = nearbyRows.map(row => screen(row.p));
    nearbyPins = nearbyPinPositions(origins);
    nearbyPins.forEach((pin, i) => {
      if (!pin || pin === origins[i]) return;
      ctx.beginPath();
      ctx.moveTo(...origins[i]);
      ctx.lineTo(...pin);
      ctx.strokeStyle = 'white';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = i === nearbyFocus ? '#ac3f1b' : '#096855';
      ctx.lineWidth = i === nearbyFocus ? 2.5 : 1.5;
      ctx.stroke();
    });
    function mapPin(i) {
      const [x, y] = nearbyPins[i],
        selected = i === nearbyFocus;
      ctx.beginPath();
      ctx.arc(x, y, selected ? 15 : 11, 0, Math.PI * 2);
      ctx.fillStyle = selected ? '#ac3f1b' : '#096855';
      ctx.strokeStyle = '#fff';
      ctx.lineWidth = 2;
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = 'white';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 11px "Noto Sans"';
      ctx.fillText(i + 1, x, y + 0.5);
    }
    nearbyPins.forEach((pin, i) => {
      if (pin && i !== nearbyFocus) mapPin(i);
    });
    if (nearbyPins[nearbyFocus]) mapPin(nearbyFocus);
  }
  if (picked?.tags.place === 'country') {
    // Frame the displaced country name. A point marker would cover the
    // capital on islands where the two share a physical anchor.
    const label = shot?.placeLabels?.find(item => item.feature.id === picked.id);
    if (label) {
      const { x, y, z, w, h } = shot.cam,
        scale = metersPerPixel(z) / metersPerPixel(state.z);
      const [u, v] = screen([x, y]),
        [a, b, c, d] = label.box;
      ctx.beginPath();
      ctx.roundRect(
        u + (a - w / 2) * scale - 3,
        v + (b - h / 2) * scale - 2,
        (c - a) * scale + 6,
        (d - b) * scale + 4,
        6
      );
      ctx.strokeStyle = '#ffffffd6';
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.strokeStyle = '#0d6b5b';
      ctx.lineWidth = 2;
      ctx.stroke();
    }
  } else if (picked) {
    const f = riverLine || picked;
    if (f.kind === 'point') {
      ctx.beginPath();
      ctx.arc(...screen(f.p[0]), f.landmark ? 15 : 10, 0, Math.PI * 2);
    } else if (riverLine) {
      // Avoid drawing sub-pixel bends on every pan. The original course
      // remains available for a return to street level.
      if (f.zoom !== Math.floor(state.z)) {
        f.zoom = Math.floor(state.z);
        f.path = f.zoom >= 14 ? f.p : simplify(f.p, metersPerPixel(f.zoom) * 0.25);
      }
      trace(f.path);
    } else trace(f.p);
    if (f.kind === 'area') {
      ctx.closePath();
      for (const ring of f.holes || []) {
        ring.forEach((p, i) => {
          const q = screen(p);
          i ? ctx.lineTo(...q) : ctx.moveTo(...q);
        });
        ctx.closePath();
      }
    }
    if (f.kind !== 'line') {
      ctx.fillStyle = f.surface === 'campus' || f.landmark ? '#0e987c08' : '#0e987c36';
      ctx.fill('evenodd');
    }
    if (riverLine) {
      ctx.strokeStyle = '#ffffffed';
      ctx.lineWidth = 6;
      ctx.stroke();
    }
    ctx.strokeStyle = riverLine ? '#137b9d' : f.landmark ? '#116556a3' : '#0d6b5b';
    ctx.lineWidth = f.landmark ? 1.65 : 3;
    ctx.stroke();
    if (riverLine) {
      for (const end of [false, true]) {
        const [x, y] = screen(end ? f.p.at(-1) : f.p[0]);
        ctx.beginPath();
        ctx.arc(x, y, 5.4, 0, Math.PI * 2);
        ctx.strokeStyle = '#fff';
        ctx.lineWidth = 3;
        ctx.stroke();
        ctx.fillStyle = end ? '#0a7391' : '#26644e';
        ctx.fill();
        if (!end) {
          ctx.beginPath();
          ctx.arc(x, y, 2, 0, Math.PI * 2);
          ctx.fillStyle = '#fff';
          ctx.fill();
        }
      }
    }
    if (f.waterscape && surveyStage && layers.waterways !== false)
      drawWaterscapes(ctx, shot.fs.filter(q => q.waterscape?.id === f.waterscape.id && enabledOnMap(q, layers)), screen, 1 / metersPerPixel(state.z), surveyStage);
    if (shot && f.isle?.number === 58 && layers.waterways !== false) {
      for (const band of shot.fs) {
        if (band.isle?.role !== 'tidal' || surveyStage < band.isle.inundation) continue;
        ctx.beginPath();
        for (const p of band.p) ctx.lineTo(...screen(p));
        ctx.closePath();
        ctx.fillStyle = '#3989b1d9';
        ctx.fill();
      }
    }
    if (f.canyon) paintCanyonCut(ctx, f.canyon);
    const pin = canyonCursor || riverPoint || airportPoint || islePoint;
    if (pin) {
      ctx.beginPath();
      ctx.arc(...screen(pin), 6, 0, Math.PI * 2);
      ctx.lineWidth = 2.5;
      ctx.strokeStyle = '#fff';
      ctx.fillStyle = airportPoint ? '#da831a' : '#07566a';
      ctx.fill();
      ctx.stroke();
    }
  }
  if (journey) {
    trace(journey.p);
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 8;
    ctx.stroke();
    const colours = { walk:'#08735e', wheelchair:'#5349a4', cycle:'#9b3170', drive:'#1475ed',
      rail:'#154d9a', ferry:'#087ea4' };
    for (const leg of journey.legs || [journey]) {
      const mode = leg.mode || travelMode, walk = mode === 'walk' || mode === 'wheelchair';
      trace(leg.p);
      ctx.strokeStyle = leg.fixture ? '#a25c00' : colours[mode];
      ctx.lineWidth = walk ? 4.3 : 5.1;
      if (walk) ctx.setLineDash([3.2, 7.4]);
      ctx.stroke();
      if (walk) ctx.setLineDash([]);
    }
    for (const leg of journey.legs || []) if (leg.fixture) {
      ctx.beginPath();
      ctx.arc(...screen(leg.from.p), 12.5, 0, Math.PI * 2);
      ctx.fillStyle = '#924808';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = '#fff';
      ctx.stroke();
      ctx.fillStyle = '#fff';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = 'bold 12px "Noto Sans"';
      ctx.fillText(leg.code + (leg.to.level>leg.from.level?'↑':'↓'), ...screen(leg.from.p));
    }
    for (const leg of journey.legs || []) if (leg.role === 'ride' || leg.role === 'park') {
      for (const stop of leg.parking ? [leg.parking] : [leg.from, leg.to]) {
        ctx.beginPath();
        ctx.arc(...screen(stop.p), leg.parking ? 9 : 5.2, 0, Math.PI * 2);
        ctx.fillStyle = leg.parking ? colours[leg.mode] : '#fff';
        ctx.fill();
        ctx.lineWidth = leg.parking ? 2.4 : 3;
        ctx.strokeStyle = leg.parking ? '#fff' : colours[leg.mode];
        ctx.stroke();
        if (leg.parking) {
          ctx.fillStyle = '#fff';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.font = 'bold 11px "Noto Sans"';
          ctx.fillText('P', ...screen(stop.p));
        }
      }
    }
  }
  // Display the snapped ends, but keep the two original clicks for rerouting.
  const markers = journey ? [journey.p[0], journey.p.at(-1)] : waypoints;
  for (let i = 0; i < markers.length; i++) {
    const p = screen(markers[i]);
    ctx.fillStyle = i ? '#c95244' : '#0c6555';
    ctx.strokeStyle = '#fff';
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(...p, 11.7, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = 'white';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = 'bold 12px "Noto Sans"';
    ctx.fillText(i ? 'B' : 'A', ...p);
  }
  if (active === 'export' && $('format').value !== 'png') {
    const b = exportBounds(),
      [x, y] = screen(b.slice(0, 2)),
      [r, s] = screen(b.slice(2));
    ctx.beginPath();
    ctx.rect(0, 0, map.clientWidth, map.clientHeight);
    ctx.rect(x, y, r - x, s - y);
    ctx.fillStyle = '#20312838';
    ctx.fill('evenodd');
    ctx.strokeStyle = '#0a695a';
    ctx.lineWidth = 2;
    ctx.setLineDash([8, 5]);
    ctx.strokeRect(x, y, r - x, s - y);
  }
  ctx.restore();
}
function paint() {
  paintId = 0;
  const w = map.clientWidth,
    h = map.clientHeight;
  ctx.fillStyle = '#f2efe9';
  ctx.fillRect(0, 0, w, h);
  for (const q of [extraShot, shot])
    if (q) {
      const dz = 2 ** (state.z - q.cam.z),
        center = screen([q.cam.x, q.cam.y]);
      const width = q.cam.w * dz,
        height = q.cam.h * dz;
      if (dz < 0.08 || dz > 16) continue;
      const x = center[0] - width * 0.5,
        y = center[1] - height * 0.5;
      ctx.drawImage(q.canvas, x, y, width, height);
    }
  paintOverlay();
  updateHUD();
  embedded?.sync();
}
function requestPaint() {
  if (!paintId) paintId = requestAnimationFrame(paint);
}
function rasterize(q) {
  const { cam, fs } = q,
    r = ratio(),
    canvas = q.canvas || document.createElement('canvas');
  canvas.width = Math.round(cam.w * r);
  canvas.height = Math.round(cam.h * r);
  const g = canvas.getContext('2d', { alpha: false });
  g.scale(r, r);
  q.placeLabels = cam.z < 11 ? [] : null;
  const options = { layers, houses: q.houses, relief: q.relief, world: lookupWorld, placeLabels: q.placeLabels };
  if (q.houses?.count > 6200 && canvas.width * canvas.height < 12500000) {
    const prev = shot?.base,
      old = shot?.cam;
    if (q !== shot && prev && old.z === cam.z && prev.width === canvas.width && prev.height === canvas.height) {
      const m = metersPerPixel(cam.z),
        dx = ((old.x - cam.x) * r) / m,
        dy = ((old.y - cam.y) * r) / m;
      const integer = n => Math.abs(n - Math.round(n)) < 1e-5;
      if (
        integer(dx) &&
        integer(dy) &&
        Math.abs(dx) < canvas.width * 0.82 &&
        Math.abs(dy) < canvas.height * 0.82
      ) {
        options.reuse = {
          canvas: prev,
          dx: Math.round(dx) / r,
          dy: Math.round(dy) / r,
          width: canvas.width / r,
          height: canvas.height / r
        };
      }
    }
    options.captureBase = image => {
      const base = document.createElement('canvas');
      base.width = image.width;
      base.height = image.height;
      base.getContext('2d', { alpha: false }).drawImage(image, 0, 0);
      q.base = base;
    };
  } else q.base = null;
  renderMap(g, fs, cam, options);
  q.canvas = canvas;
  q.scale = r;
  return q;
}
function showMap(next) {
  extraShot = shot ? { cam: shot.cam, canvas: shot.canvas } : null;
  recentMaps.put(shot);
  shot = next;
  requestPaint();
  if (active === 'places') refreshPlaces();
}
function stopMapRequest() {
  if (mapWorker) endJob();
  latest = null;
  if (pending) pending.obsolete = true;
  clearTimeout(spinTimer);
  $('progress').hidden = true;
  map.setAttribute('aria-busy', 'false');
}
function schedule(ms = 56, force = false, immediate = false) {
  clearTimeout(updateTimer);
  if (!lookupWorld) return;
  // A completed nearby view can be restored without the normal drag debounce.
  const tolerance = metersPerPixel(state.z) * 1e-5;
  if (ms && recentMaps.frames.some(({ frame: { cam } }) => cam.z === state.z &&
      Math.abs(cam.x - state.x) <= tolerance && Math.abs(cam.y - state.y) <= tolerance)) ms = 0;
  const update = () => {
    writeLink();
    if (!mapWorker) {
      map.setAttribute('aria-busy', 'false');
      return;
    }
    const w = map.clientWidth,
      h = map.clientHeight,
      z = state.z,
      m = metersPerPixel(z);
    if (!w || !h) return;
    const border =
      z < 8 || (z >= 12 && z < 15) ? clamp(Math.round(w * 0.068), 62, 149) : clamp(Math.round(w * 0.16), 120, 262);
    const cam = { x: state.x, y: state.y, z, w: w + border * 2, h: h + border * 2 };
    if (
      !force &&
      shot &&
      !shot.preview &&
      Math.abs(shot.cam.z - z) < 0.012 &&
      Math.floor(shot.cam.z) === Math.floor(z) &&
      shot.scale === ratio() &&
      shot.cam.w >= cam.w &&
      shot.cam.h >= cam.h &&
      Math.abs(shot.cam.x - state.x) < m * border * 0.43 &&
      Math.abs(shot.cam.y - state.y) < m * border * 0.43
    ) {
      // A drag can reverse before the worker responds. Keep the current
      // raster and discard the dependent request as well as its successor.
      stopMapRequest();
      if (active === 'places' && nearbyRows.length) refreshPlaces();
      return;
    }
    const cached = recentMaps.take(cam, ratio(), m * 1e-5);
    if (cached) {
      stopMapRequest();
      showMap(cached);
      return;
    }
    const bounds = centerBox([cam.x, cam.y], (cam.w / 2 + 80) * m, (cam.h / 2 + 80) * m);
    // Fill an empty large view with the arterial network first. A pan or
    // another zoom while that runs can supersede the expensive second pass.
    const outline = !readyFonts && !shot && z >= 14 && z < 16 && w <= 620;
    const preview = !outline && !shot && z >= 14 && z < 16 &&
      (bounds[2] - bounds[0]) * (bounds[3] - bounds[1]) > 46e6;
    latest = { cmd: preview ? 'preview' : 'map', id: ++id, bounds, seed: state.seed, z, cam, outline };
    loadNext();
  };
  // A first draw has no gesture to debounce. Let the workers start while
  // the main thread loads type and symbols and populates the district strip.
  if (immediate) update();
  else updateTimer = setTimeout(update, ms);
}
function stillVisible(request) {
  if (request.obsolete) return false;
  const { cam } = request,
    m = metersPerPixel(cam.z);
  return (
    Math.abs(cam.z - state.z) < 0.65 &&
    Math.abs(cam.x - state.x) < cam.w * 0.48 * m &&
    Math.abs(cam.y - state.y) < cam.h * 0.48 * m
  );
}
function finishRequest() {
  endJob();
  clearTimeout(spinTimer);
  $('progress').hidden = true;
  pending = null;
  if (!latest) map.setAttribute('aria-busy', 'false');
  loadNext();
}
function loadNext() {
  if (!latest || pending || !mapWorker) return;
  watchJob();
  pending = latest;
  map.setAttribute('aria-busy', 'true');
  latest = null;
  clearTimeout(spinTimer);
  spinTimer = setTimeout(() => ($('progress').hidden = false), 180);
  // At wide zooms the relief raster can take as long as all the features.
  // Start both in the page's origin so the offline file works in Chrome too.
  if (shot && !shot.preview && shot.cam.z === pending.z) pending.base = shot.id;
  if (terrainWorker !== null && navigator.hardwareConcurrency >= 4) {
    try {
      if (!terrainWorker) {
        const helper = new Worker(workersURL, { name: 'Elsewhere terrain' });
        terrainWorker = helper;
        helper.onerror = helper.onmessageerror = event => {
          event.preventDefault();
          if (terrainWorker !== helper) return;
          helper.terminate();
          terrainWorker = null;
          if (pending) worker.postMessage({ cmd: 'cancelTerrain', id: pending.id });
        };
      }
      const { port1, port2 } = new MessageChannel();
      terrainWorker.postMessage({ ...pending, cmd: 'terrain', lakeStage: lookupWorld.lakeStage }, [port2]);
      worker.postMessage(pending, [port1]);
      return;
    } catch {
      terrainWorker?.terminate();
      terrainWorker = null;
    }
  }
  worker.postMessage(pending);
}
function createWorker() {
  if (!beginWorker()) return false;
  mapWorker.onmessage = async ({ data: q, target }) => {
    if (q.cmd === 'map' || q.cmd === 'preview') await readyFonts;
    if (target !== mapWorker || q.seed !== state.seed) return;
    if (interrupted.get(q.cmd)?.id === q.id) interrupted.delete(q.cmd);
    if (q.error && q.cmd === 'map' && q.id === pending?.id) {
      if (pending.obsolete || latest) finishRequest();
      else failMap();
      return;
    }
    if (q.error) {
      console.error(q.stack);
      notify(q.error, 6400);
    }
    if (q.cmd==='formationSearch') {receiveFormation(q);return;}
    if (q.cmd==='streets') { streetView.receive(q); return; }
    if (q.cmd === 'preview' && q.id === pending?.id) {
      if (latest || !stillVisible(pending)) {
        finishRequest();
        return;
      }
      pending.cmd = 'map';
      worker.postMessage(pending);
      if (!q.error) {
        shot = rasterize({ cam: pending.cam, ...q.payload, preview: true });
        requestPaint();
      }
      return;
    }
    if (q.cmd === 'map' && q.id === pending?.id) {
      if (!q.error && stillVisible(pending)) {
        if (q.payload.base != null) {
          // An intervening jump can discard the base shot. Retry from
          // scratch rather than resolving references to another camera.
          if (q.payload.base !== shot?.id) {
            delete pending.base;
            worker.postMessage(pending);
            return;
          }
          resolveMapPatch(shot.fs, q.payload.fs);
          delete q.payload.base;
        }
        showMap(rasterize({ id: q.id, cam: pending.cam, ...q.payload }));
      }
      finishRequest();
    }
    if (q.cmd === 'landmarks' && q.id === landmarkId && active === 'places') {
      landmarkRows = q.payload || [];
      refreshPlaces();
    }
    if (q.cmd === tourKind && tourRows === 'loading' && q.id === tourId && active === 'places') {
      tourRows = q.payload || [];
      if (tourLink) {
        const place = tourRows.find(a => a.feature.id === tourLink.feature);
        if (place) return visitTourPlace(place);
        closePanel();
        notify('This place is unavailable. Showing the saved map view.');
        return;
      }
      refreshPlaces();
    }
    if (q.cmd === 'airport' && q.id === airRequest && active === 'inspect') showAirport(q.payload);
    if (q.cmd === 'nearby' && q.id === nearbyId && active === 'places') showNearby(q.payload || [], q.error);
    if (q.cmd === 'route' && q.id === routeId) showRoute(q.payload);
  };
  return true;
}
function resetCamera() {
  jumpTo(0, -165, 15.65);
}
function stopZoom() {
  cancelAnimationFrame(fly);
  fly = 0;
  zTarget = state.z;
}
function jumpTo(x, y, z) {
  const fromPanel = active && keyboardNavigation;
  closePanel();
  setRoute(false);
  focusMap(x, y, z);
  if (fromPanel) focusControl(map);
}
function focusMap(x, y, z) {
  stopZoom();
  lastUpdate = 0;
  state.x = clamp(x, -(2 ** 39), 2 ** 39);
  state.y = clamp(y, -(2 ** 39), 2 ** 39);
  state.z = zTarget = clamp(z, 4, 19);
  cursor = null;
  if (
    shot &&
    (!inside([x, y], centerBox([shot.cam.x, shot.cam.y], shot.cam.w * metersPerPixel(shot.cam.z))) ||
      Math.abs(shot.cam.z - z) > 2.4)
  ) {
    recentMaps.put(shot);
    shot = extraShot = null;
  }
  requestPaint();
  schedule(0, true);
}
function loadSeed(seed, reset = true, progress, lakeStage) {
  lastUpdate = 0;
  const next = viewSeed(seed);
  if (!next) {
    fileError(new Error('Invalid world seed.'));
    return;
  }
  // A bad fragment can delay the first load of a verified portable save.
  // Restore it once, only on its own seed and never over an explicit import.
  if (!lookupWorld && pendingRestore?.seed === next && progress === undefined && lakeStage === undefined) {
    progress = pendingRestore.progress;
    lakeStage = pendingRestore.lakeStage;
  }
  pendingRestore = undefined;
  if (reset) cameraHash = location.hash;
  if (progress !== undefined || lookupWorld?.seed !== next) worldProgress = progress ?? null;
  fileError(null);
  // restoreView can already have applied the new camera and seed.
  const seedChanged = lookupWorld && lookupWorld.seed !== next;
  if (seedChanged) switchTrailEditor(lookupWorld.seed, next);
  state.seed = next;
  if (seedChanged) {
    geoResults = null;
    geoRequest++;
  }
  $('seed').value = state.seed;
  $('apply').hidden = true;
  recentMaps.clear();
  lookupWorld = new World(state.seed, { cacheScale: 0.3,
    lakeStage: lakeStage ?? (seedChanged ? 'current' : lookupWorld?.lakeStage) });
  embedded?.worldChanged();
  document.title = lookupWorld.home.name + ' · Elsewhere';
  shot = extraShot = null;
  interrupted.clear();
  createWorker();
  finishExport();
  if (reset) resetCamera();
  else {
    stopZoom();
    cursor = null;
    map.setAttribute('aria-busy', 'true');
    closePanel();
    setRoute(false);
    schedule(0, true);
    requestPaint();
  }
  if (!reset && requestedPlace?.tour==='geomorphology') {
    const id=requestedPlace.feature;
    requestedPlace=null;
    visitFormation(state.seed,id);
  } else if (!reset && requestedPlace) {
    panel('places');
    startTour(requestedPlace.tour, requestedPlace);
  }
  requestedPlace = null;
  if(requestedTraffic && !reset)panel('streets');
  requestedTraffic=false;
}
function randomize() {
  const n = crypto.getRandomValues(new Uint32Array(2));
  const a = pick(
    [
      'Copper',
      'Juniper',
      'Briar',
      'Reed',
      'Linden',
      'Ash',
      'Delta',
      'Amber',
      'Flint',
      'Marble',
      'Cedar',
      'Tamar',
      'Laurel',
      'Quartz',
      'Wren',
      'Haven',
      'Iris',
      'Indigo',
      'Aster',
      'Rowan',
      'Pine',
      'Ember',
      'Elm',
      'Willow',
      'Sable',
      'Slate',
      'Pearl',
      'Silver',
      'Ivory'
    ],
    n[0]
  );
  loadSeed(a + '-' + n[1].toString(36).slice(0, 5));
}
function zoomTo(z, at = [map.clientWidth / 2, map.clientHeight / 2]) {
  if (!Number.isFinite(z)) return;
  const p = worldAt(at);
  zTarget = clamp(z, 4, 19);
  cancelAnimationFrame(fly);
  const from = state.z,
    t = performance.now();
  function frame() {
    const progress = reduced ? 1 : clamp((performance.now() - t) / 175),
      v = 1 - (1 - progress) ** 3;
    state.z = from + (zTarget - from) * v;
    const q = worldAt(at);
    state.x += p[0] - q[0];
    state.y += p[1] - q[1];
    requestPaint();
    if (progress < 1) fly = requestAnimationFrame(frame);
    else {
      fly = 0;
      state.z = zTarget;
      schedule(0);
    }
  }
  frame();
}
function forgetTourLink() {
  if (!tourLink) return;
  tourLink = null;
  writeLink();
}
function closePanel(restore = false) {
  forgetTourLink();
  if (active === 'places') clearNearby();
  const closingStreets=active==='streets';
  if (closingStreets) streetView.stop();
  if (active) $(active).hidden = true;
  active = '';
  if (closingStreets)writeLink();
  airRequest = 0;
  airportPoint = null;
  $('airfield').hidden = true;
  picked = null;
  canyonCursor = null;
  islePoint = null;
  riverPoint = null;
  riverLine = null;
  clearSurvey();
  $('profile-range').oninput = null;
  for (const el of all('[data-panel]')) el.setAttribute('aria-expanded', 'false');
  closedPanel(restore === true);
  requestPaint();
}
function panel(id) {
  if (id === active) {
    closePanel(true);
    return;
  }
  const trigger = document.activeElement;
  closePanel();
  if (id === 'places') {
    landmarkRows = null;
    landmarkId++;
    tourRows = null;
    tourId++;
    placeMode = 'explore';
    $('search').value = '';
    $('places').scrollTop = 0;
    $('east').value = viewNumber(state.x);
    $('south').value = viewNumber(state.y);
    refreshPlaces();
  }
  if (id === 'export') exportInfo();
  $(id).hidden = false;
  active = id;
  if (id==='streets') { streetView.open(); writeLink(); }
  for (const el of all('[data-panel]')) el.setAttribute('aria-expanded', String(el.dataset.panel === id));
  openedPanel(id, trigger);
  requestPaint();
}
function el(tag, cls, text) {
  const q = document.createElement(tag);
  if (cls) q.className = cls;
  if (text) q.textContent = text;
  return q;
}
function word(s) {
  return String(s)
    .replaceAll('_', ' ')
    .replace(/^./, c => c.toUpperCase());
}
function nameOf(f) {
  const t = f.tags;
  if (t.aeroway || t['disused:aeroway']) return airTitle(f);
  return (
    t.name ||
    (t['addr:housenumber'] ? t['addr:housenumber'] + ' ' + t['addr:street'] : t.ref) ||
    word(
      t.building ||
        t.shop ||
        t.leisure ||
        t.amenity ||
        t.highway ||
        t.natural ||
        t.landuse ||
        t.aeroway ||
        t.waterway ||
        t.railway ||
        'Feature'
    )
  );
}
function startTour(cmd, target = null) {
  tourKind = cmd;
  tourLink = target;
  placeMode = 'explore';
  $('search').value = '';
  tourRows = 'loading';
  worker.postMessage({ cmd, seed: state.seed, id: ++tourId, origin: [state.x, state.y] });
  refreshPlaces();
  $('places').scrollTop = 0;
}
function visitTourPlace(site) {
  const gate = site.feature.campus?.kind === 'building' ? tourLink?.gate : null;
  const rows = tourRows,
    query = $('search').value,
    tour = tourKind,
    { p, z } = site;
  // Reframe for the receiving device. A phone's inspector covers the bottom half.
  const lift = map.clientWidth <= 710 ? map.clientHeight * 0.24 * metersPerPixel(z) : 0;
  jumpTo(p[0], p[1] + lift, z);
  inspectFeature(site.feature, () => {
    panel('places');
    placeMode = 'explore';
    tourKind = tour;
    tourRows = rows;
    $('search').value = query;
    refreshPlaces();
  });
  tourLink = { tour, feature: site.feature.id };
  if (gate) {
    const start = $('station-stops').querySelector('.campus-origin select');
    if (start && Array.from(start.options).some(o => o.value === gate)) {
      start.value = gate;
      start.onchange();
    }
  }
  writeLink();
}
function visitRelatedPlace(id) {
  if (!tourLink || !Array.isArray(tourRows)) return false;
  const site = tourRows.find(a => a.feature.id === id);
  if (!site) return false;
  visitTourPlace(site);
  return true;
}
function shireTourButton() {
  const button = el('button', 'small wide', 'English villages');
  button.id = 'shires-tour';
  button.insertAdjacentHTML('afterbegin', iconSVG('tree', 16));
  button.onclick = () => startTour('shires');
  return button;
}
function refreshPlaces() {
  const q = searchText($('search').value),
    list = $('place-list');
  const mountainTour = tourKind === 'climbs',
    infrastructureTour = tourKind === 'infrastructure' || tourKind === 'heritage' || tourKind === 'shires' || tourKind === 'isles',
    landformTour = tourKind === 'landforms',
    levelTour = tourKind === 'levels',
    wildernessTour = tourKind === 'wilderness';
  const inTour = placeMode === 'explore' && (landmarkRows !== null || tourRows !== null);
  const mode = placeMode === 'explore' && !inTour && q && categoryOf(q) ? 'nearby' : placeMode;
  $('search').placeholder = inTour
    ? landmarkRows !== null
      ? 'Landmark, city or type'
      : landformTour
        ? 'Landform or river'
        : levelTour || infrastructureTour
          ? 'Place or structure'
          : wildernessTour
            ? 'Peak or landscape'
            : mountainTour
              ? 'Road name or number'
              : 'Neighbourhood or street style'
    : {
        countries: 'Country, capital or language',
        languages: 'Language or region',
        biomes: 'Landscape',
        nearby: 'Name or shop type'
      }[mode] || 'Town, street or shop type';
  for (const el of all('[data-mode]')) el.setAttribute('aria-pressed', String(el.dataset.mode === mode));
  $('nearby-options').hidden = mode !== 'nearby';
  $('jump').hidden = mode !== 'explore';
  if (mode === 'nearby') {
    requestNearby(q);
    return;
  }
  clearNearby();
  list.replaceChildren();
  if(mode==='geomorphology') return browseGeomorphology(list,q);
  const items = new Set();
  function row(name, subtitle, p, z, ico, site) {
    const key = site?.id || name;
    if (items.has(key)) return;
    items.add(key);
    const btn = el('button', 'place'),
      a = el('i'),
      desc = el('span');
    if (site?.feature?.isle) {
      a.textContent = String(site.feature.isle.number).padStart(3, '0');
      a.classList.add('isle-id');
      btn.title = subtitle;
    } else a.innerHTML = iconSVG(ico, 17);
    const headline = el('strong', null, name);
    headline.dir = 'auto';
    desc.append(headline, el('small', null, subtitle));
    btn.append(a, desc);
    btn.insertAdjacentHTML('beforeend', iconSVG('right', 15));
    if (site?.capital) {
      btn.classList.add('country-entry');
      btn.onclick = () => {
        if (!layers.boundaries || layers.languages) {
          layers.boundaries = true;
          layers.languages = false;
          $('toggles').querySelector('input[name="boundaries"]').checked = true;
          $('toggles').querySelector('input[name="languages"]').checked = false;
          refreshLayers();
        }
        jumpTo(...p, z);
        inspectFeature(
          point(
            site.id,
            p,
            { place: 'country', name: site.name, ['name:' + site.language]: site.name },
            { capital: site.capital }
          ),
          () => {
            panel('places');
            placeMode = 'countries';
            refreshPlaces();
          }
        );
      };
    } else if (site?.tour) {
      btn.onclick = () => visitTourPlace(site);
    } else if (site) {
      btn.classList.add('landmark-entry');
      btn.dataset.kind = site.type;
      btn.onclick = () => visitLandmark(site);
    } else btn.onclick = () => jumpTo(...p, z);
    list.append(btn);
  }
  function wildernessButton() {
    const button = el('button', 'small wide', 'Wilderness');
    button.id = 'wilderness-tour';
    button.insertAdjacentHTML('afterbegin', iconSVG('tree', 16));
    button.onclick = () => startTour('wilderness');
    return button;
  }
  if (mode === 'countries') {
    const here = [state.x, state.y];
    const back = el('button', 'small wide', 'Back to all places');
    back.onclick = () => $('places').querySelector('[data-mode=explore]').click();
    list.append(back, el('div', 'eyebrow', 'Countries and capitals near this view'));
    const nations = lookupWorld.countriesIn(centerBox(here, 2150000));
    const current = lookupWorld.countryAt(...here);
    if (current && !nations.some(q => q.id === current.id)) nations.push(current);
    nations.sort(
      (a, b) => Number(b.id === current?.id) - Number(a.id === current?.id) || dist2(here, a.p) - dist2(here, b.p)
    );
    for (const a of nations) {
      const lang = languageList.find(l => l.code === a.language);
      if (q && !searchText([a.name, a.capital.name, a.language, lang?.name].join(' ')).includes(q)) continue;
      row(a.name, a.capital.name + ' · ' + lang.name, a.p, map.clientWidth > 650 ? 5.8 : 4.8, 'globe', a);
    }
    if (!items.size)
      list.append(
        el('p', null, q ? 'No matching country or capital nearby.' : 'No capitals within this part of the ocean.')
      );
    return;
  }
  if (mode === 'biomes') {
    if (!q) {
      const locate = el('button', 'small wide', 'Survey map centre');
      locate.id = 'survey-centre';
      locate.onclick = () => surveyAt([state.x, state.y]);
      list.append(locate);
    }
    if (!q || 'wilderness'.includes(q)) list.append(wildernessButton());
    if (!q || 'english countryside village'.includes(q) || categoryOf(q) === 'english_village')
      list.append(shireTourButton());
    list.append(el('div', 'eyebrow', 'Explore land cover'));
    for (const a of lookupWorld.biomeDestinations()) {
      if (q && !searchText(a.name).includes(q)) continue;
      row(
        a.name,
        a.biome === 'ocean'
          ? 'Ocean basin'
          : a.elevation + ' m · ' + Math.round(a.moisture * 100) + '% moisture index',
        a.p,
        a.z,
        'terrain'
      );
      const badge = list.lastElementChild.querySelector('i');
      if (badge) {
        badge.style.background = a.color;
        badge.style.color = '#244940';
      }
    }
    if (!items.size && !list.querySelector('#wilderness-tour, #shires-tour'))
      list.append(el('p', null, 'No matching landscape.'));
    return;
  }
  if (mode === 'languages') {
    if (!q) {
      const atlas = el('button', 'small wide', layers.languages ? 'Hide region overlay' : 'View language regions');
      atlas.onclick = () => {
        layers.languages = !layers.languages;
        $('toggles').querySelector('input[name="languages"]').checked = layers.languages;
        if (layers.languages) jumpTo(state.x, state.y, 4.85);
        else {
          refreshLayers();
          refreshPlaces();
        }
      };
      list.append(atlas);
    }
    list.append(el('div', 'eyebrow', 'Jump to a language region'));
    for (const a of lookupWorld.languageDestinations()) {
      if (q && !searchText([a.name, a.region, a.language.code].join(' ')).includes(q)) continue;
      row(a.language.name, a.language.native + ' · ' + a.name, a.p, a.z, 'town');
    }
    if (!items.size) list.append(el('p', null, 'No matching region in this seed.'));
    return;
  }
  if (!inTour && q === 'wilderness') {
    list.append(wildernessButton());
    return;
  }
  if (!q || inTour) {
    if (landmarkRows !== null) {
      const back = el('button', 'small wide', 'Back to all places');
      back.onclick = () => {
        landmarkId++;
        landmarkRows = null;
        $('search').value = '';
        refreshPlaces();
      };
      list.append(back);
      if (landmarkRows === 'loading') {
        list.append(el('p', null, 'Finding landmarks in this world…'));
        return;
      }
      const byCity = new Map();
      for (const a of landmarkRows) {
        if (q && !searchText([a.name, a.city, categoryLabel(a.type)].join(' ')).includes(q)) continue;
        if (!byCity.has(a.cityId)) byCity.set(a.cityId, []);
        byCity.get(a.cityId).push(a);
      }
      if (!byCity.size) list.append(el('p', null, q ? 'No matching landmarks.' : 'No landmarks found.'));
      for (const group of byCity.values()) {
        const head = el('div', 'eyebrow', group[0].city);
        head.dir = 'auto';
        list.append(head);
        for (const a of group) {
          const description =
            categoryLabel(a.type) +
            ' · ' +
            (a.type === 'observation_tower'
              ? a.feature.tags.height + ' m tall · Lift to deck at ' + a.feature.viewing.height + ' m'
              : 'Built ' + a.feature.tags.start_date);
          row(a.name, description, a.p, a.z, a.type, a);
        }
      }
      return;
    }
    const open = tourRows !== null,
      loading = tourRows === 'loading';
    const tour = el(
      'button',
      'small wide',
      loading
        ? infrastructureTour
          ? tourKind === 'shires' ? 'Finding English villages…' : tourKind === 'isles' ? 'Charting the Outer Isles…' : tourKind === 'heritage' ? 'Finding historic places…' : 'Finding facilities…'
          : landformTour
            ? 'Finding landforms…'
            : levelTour
              ? 'Surveying levels…'
              : wildernessTour
                ? 'Finding remote forests…'
                : mountainTour
                  ? 'Finding passes…'
                  : 'Finding streets…'
        : open
          ? 'Back to all places'
          : 'Explore city neighbourhoods'
    );
    tour.id = 'district-tour';
    tour.disabled = loading;
    tour.onclick = () => {
      if (open) {
        tourRows = null;
        $('search').value = '';
      } else {
        startTour('districts');
        return;
      }
      refreshPlaces();
      $('places').scrollTop = 0;
    };
    if (!open) {
      const atlas = el('div', 'tours');
      const icons = el('button', 'small', 'Landmarks');
      icons.id = 'landmark-tour';
      icons.insertAdjacentHTML('afterbegin', iconSVG('museum', 17));
      icons.onclick = () => {
        landmarkRows = 'loading';
        worker.postMessage({ cmd: 'landmarks', seed: state.seed, id: ++landmarkId, origin: [state.x, state.y] });
        refreshPlaces();
        $('places').scrollTop = 0;
      };
      tour.setAttribute('aria-label', 'Explore city neighbourhoods');
      tour.title = 'Explore city neighbourhoods';
      tour.textContent = 'Neighbourhoods';
      tour.insertAdjacentHTML('afterbegin', iconSVG('road', 16));
      const countries = el('button', 'small', 'Countries & capitals');
      countries.id = 'country-tour';
      countries.insertAdjacentHTML('afterbegin', iconSVG('globe', 16));
      countries.onclick = () => {
        placeMode = 'countries';
        refreshPlaces();
        $('places').scrollTop = 0;
      };
      const mountains = el('button', 'small', 'Mountain roads');
      mountains.id = 'mountain-tour';
      mountains.insertAdjacentHTML('afterbegin', iconSVG('terrain', 16));
      mountains.onclick = () => startTour('climbs');
      const levels = el('button', 'small', 'City levels');
      levels.id = 'levels-tour';
      levels.insertAdjacentHTML('afterbegin', iconSVG('layers', 16));
      levels.onclick = () => startTour('levels');
      const landforms = el('button', 'small', 'Landforms');
      landforms.id = 'landforms-tour';
      landforms.insertAdjacentHTML('afterbegin', iconSVG('terrain', 16));
      landforms.onclick = () => startTour('landforms');
      const infrastructure = el('button', 'small', 'Infrastructure');
      infrastructure.id = 'infrastructure-tour';
      infrastructure.insertAdjacentHTML('afterbegin', iconSVG('building', 16));
      infrastructure.onclick = () => startTour('infrastructure');
      const heritage = el('button', 'small', 'Heritage');
      heritage.id = 'heritage-tour';
      heritage.insertAdjacentHTML('afterbegin', iconSVG('building', 16));
      heritage.onclick = () => startTour('heritage');
      const isles = el('button', 'small wide', 'Outer Isles');
      isles.id = 'isles-tour';
      isles.insertAdjacentHTML('afterbegin', iconSVG('terrain', 16));
      isles.onclick = () => startTour('isles');
      const geo=el('button','small wide','Geomorphology');
      geo.id='geomorphology-tour';
      geo.insertAdjacentHTML('afterbegin',iconSVG('terrain',16));
      geo.onclick=openGeomorphology;
      atlas.append(geo,icons, tour, mountains, countries, wildernessButton(), levels, landforms, infrastructure, heritage, shireTourButton(), isles);
      list.append(atlas);
    } else list.append(tour);
    if (open) {
      if (loading) return;
      if (levelTour || landformTour || infrastructureTour) {
        let lastGroup;
        for (const a of tourRows) {
          if (a.related) continue;
          if (
            q &&
            !searchText(
              [a.group || '', a.name, a.description, a.feature.isle?.hint, a.feature.isle?.number?.toString().padStart(3, '0'), a.feature.split ? 'raised garden hillside stairs' : ''].join(
                ' '
              )
            ).includes(q)
          )
            continue;
          const group = a.group || 'City levels';
          if (group !== lastGroup) list.append(el('div', 'eyebrow', group));
          lastGroup = group;
          row(a.name, a.description, a.p, a.z, a.icon, { ...a, tour: tourKind });
        }
        if (!items.size)
          list.append(el('p', null, q ? 'No matching places.' : 'No suitable sites found in this sample.'));
        return;
      }
      if (wildernessTour) {
        list.append(el('div', 'eyebrow', 'Wilderness'));
        for (const a of tourRows) {
          if (q && !searchText([a.name, a.landscape].join(' ')).includes(q)) continue;
          // Keep the summit on screen in portrait and keep the viewport
          // inside the region examined by the worker at any aspect ratio.
          const [x0, y0, x1, y1] = a.bounds,
            width = map.clientWidth,
            height = map.clientHeight;
          const scale = Math.min((x1 - x0) / width, (y1 - y0) / height);
          const z = Math.max(12, Math.log2(metersPerPixel(0) / scale) + 0.04);
          const rx = width * metersPerPixel(z) * 0.5,
            ry = height * metersPerPixel(z) * 0.5;
          const centre = [clamp(a.peak[0], x0 + rx, x1 - rx), clamp(a.peak[1], y0 + ry, y1 - ry)];
          row(a.name, a.landscape + ' · ' + a.elevation.toLocaleString('en-GB') + ' m', centre, z, 'tree');
        }
        if (!items.size)
          list.append(el('p', null, q ? 'No matching peaks.' : 'No remote forests found in this sample.'));
        else list.append(el('p', null, 'Select a summit to explore the surrounding valleys.'));
        return;
      }
      list.append(el('div', 'eyebrow', mountainTour ? 'Mountain roads' : tourRows[0]?.city || 'This city'));
      for (const a of tourRows) {
        if (q && !searchText([a.name, a.description, a.layout].join(' ')).includes(q)) continue;
        row(a.name, a.description, a.p, a.z, mountainTour ? 'terrain' : a.layout === 'garden' ? 'tree' : 'road');
      }
      if (!items.size)
        list.append(
          el(
            'p',
            null,
            mountainTour
              ? q
                ? 'No matching roads.'
                : 'No accessible passes found in this sample.'
              : q
                ? 'No matching neighbourhoods.'
                : 'No districts found in this city.'
          )
        );
      else if (mountainTour) list.append(el('p', null, 'Select a road on the map to trace the terrain under it.'));
      return;
    }
    list.append(el('div', 'eyebrow', 'Explore this seed'));
  }
  if (q)
    for (const a of lookupWorld.biomeDestinations())
      if (searchText(a.name).includes(q)) row(a.name, 'Biome', a.p, a.z, 'terrain');
  if (q)
    for (const a of lookupWorld.languageDestinations())
      if (searchText(a.region).includes(q)) row(a.name, a.region, a.p, a.z, 'town');
  for (const a of lookupWorld.destinations())
    if (!q || searchText(a.name).includes(q) || searchText(a.region).includes(q))
      row(
        a.name,
        a.region,
        a.p,
        a.z +
          (a.z < 14 ? clamp(Math.log2(Math.min(map.clientWidth / 1440, map.clientHeight / 840)), -1.31, 0.54) : 0),
        a.icon
      );
  if (!q) list.append(el('div', 'eyebrow', 'Nearby'));
  else if (shot) {
    if (shot.houses && items.size < 10)
      for (const f of streetMatches(shot.houses, name => searchText(name).includes(q))) {
        row(nameOf(f), word(f.tags.building), centroid(f.p), 17.3, 'building');
        if (items.size >= 10) break;
      }
    for (const f of shot.fs)
      if (items.size < 10 && (f.tags.name || f.tags['addr:street']) && searchText(nameOf(f)).includes(q)) {
        const p = f.kind === 'line' ? along(f.p, length(f.p) / 2) : f.kind === 'point' ? f.p[0] : centroid(f.p);
        row(
          nameOf(f),
          word(f.tags.highway || f.tags.amenity || f.tags.shop || f.tags.building || f.tags.place || 'Feature'),
          p,
          f.tags.place === 'country' ? 5.8 : f.tags.place === 'state' ? 8 : f.tags.place ? 14.5 : 17.3,
          f.capital ? 'globe' : 'pin',
          f.capital
            ? { id: f.id, name: f.tags.name, language: lookupWorld.languageAt(...p).code, capital: f.capital }
            : null
        );
      }
  }
  const near = lookupWorld
    .placesIn(centerBox([state.x, state.y], 45000))
    .sort((a, b) => dist2(a.p, [state.x, state.y]) - dist2(b.p, [state.x, state.y]));
  const maxRows = items.size + 8;
  for (const a of near) {
    if (items.size >= maxRows) break;
    if (!searchText(a.name).includes(q)) continue;
    row(
      a.name,
      word(a.tags.place) + ' · ' + measure(dist([state.x, state.y], a.p)),
      a.p,
      a.t === 2 ? 15.3 : 14.7,
      'pin'
    );
  }
  if (!items.size)
    list.append(
      el(
        'p',
        null,
        'No match in this view or within the nearby towns. Try another name or jump to coordinates below.'
      )
    );
}
function visitLandmark(a, back) {
  const origin = [state.x, state.y, state.z],
    saved = landmarkRows,
    savedQuery = $('search').value;
  const w = map.clientWidth,
    h = map.clientHeight,
    compact = w <= 710;
  const centre = a.centre || a.feature.design?.centre || a.p;
  const span = a.span || 242 * (a.feature.design?.scale || 1);
  const available = compact ? Math.min(w - 32, h * 0.48) : Math.min(w - 409, h - 90);
  const z = clamp(Math.log2((100000 * available) / (span * 1.1)), 15.4, 18.65);
  // Frame the full grounds in the unobstructed part of the viewport.
  const m = metersPerPixel(z);
  jumpTo(centre[0] + (compact ? 0 : 151 * m), centre[1] + (compact ? 0.21 * h * m : 0), z);
  inspectFeature(
    a.feature,
    back ||
      (() => {
        jumpTo(...origin);
        panel('places');
        landmarkRows = saved;
        $('search').value = savedQuery;
        refreshPlaces();
      })
  );
}
function hitTest(p) {
  if (!shot) return null;
  if (shot.placeLabels) {
    const { x, y, w, h, z } = shot.cam,
      m = metersPerPixel(z),
      pixel = [(p[0] - x) / m + w / 2, (p[1] - y) / m + h / 2];
    const label = shot.placeLabels.find(item => inside(pixel, item.box));
    if (label) return label.feature;
  }
  const m = metersPerPixel(state.z),
    limit = centerBox(p, m * 11);
  let best = Infinity,
    found = null;
  for (const f of shot.fs) {
    const t = f.tags;
    if (!hits(f.box, limit) || !enabledOnMap(f, layers)) continue;
    if (
      t.entrance ||
      ((!layers.boundaries || layers.languages) && (t.place === 'country' || t.place === 'state' || t.boundary)) ||
      (t.place && !f.delta && (!layers.labels || shot.placeLabels)) ||
      (f.landmark && !layers.pois && (!layers.buildings || f.kind === 'point')) ||
      (t.building && !layers.buildings) ||
      ((t.landuse || t.leisure || t.natural === 'wood' || t.boundary === 'protected_area') && !layers.land)
    )
      continue;
    let score = Infinity;
    if (f.landmark && layers.pois && dist(p, f.focus) / m <= 13) score = -1;
    else if (f.kind === 'point') {
      const d = dist(p, f.p[0]) / m;
      if (d < 10.5) score = (t.place ? 5 : 0) + d;
      // The lip, changing width of the falling water and pool open the
      // same survey, ahead of the stream that runs through them.
      if (f.fall && fallSection(f.fall, ...p)?.bankDistance <= 2 * m) score = Math.min(score, 9);
    } else if (f.kind === 'line') {
      for (let i = 1; i < f.p.length; i++) {
        const ds = segDist2(p, f.p[i - 1], f.p[i]);
        const half = f.delta ? f.width / 2 : (f.isle?.width ?? 0) / 2;
        if (ds <= Math.max(m * 5.7, half) ** 2)
          score = Math.min(score, 13 + Math.sqrt(ds) / Math.max(m, half / 5.7));
      }
      // The cliff face between a rim and the channel is selectable even
      // in a crop with neither edge. Keep paths and the river in front.
      if (
        f.canyon?.part === 'rim' &&
        score === Infinity &&
        contains(p, f.p.concat(f.canyon.axis.slice().reverse()))
      )
        score = 23;
    } else if (contains(p, f.p) && !f.holes?.some(h => contains(p, h))) {
      score = f.waterscape ? 18 + Math.log(Math.max(1, Math.abs(area(f.p)))) / 2 : f.landmark ? 7 : t.building || (f.yard && f.yard.type !== 'lot') ? 11 : f.yard ? 24 : 30 + Math.log(Math.max(1, Math.abs(area(f.p))));
    }
    if (f.transit && f.kind === 'line' && !['access', 'transfer', 'boarding'].includes(f.transit.kind)) score -= 2;
    if (score < best) {
      best = score;
      found = f;
    }
  }
  if (best > 11 && shot.houses && layers.buildings) return buildingAt(shot.houses, p) || found;
  return found;
}
function selectFeature(p) {
  const f = hitTest(p);
  if (!f) {
    if (active) closePanel();
    else surveyAt(p);
    return;
  }
  const parent =
    (['column', 'pier'].includes(f.transit?.kind) && shot.fs.find(q => q.id === f.transit.route)) ||
    (f.propertyId && shot.fs.find(q => q.id === f.propertyId && q.split)) ||
    (f.site && shot.fs.find(q => q.id === f.site && q.landmark));
  inspectFeature(parent || f, null, p);
}
function inspectFeature(f, back = null, selection = null) {
  closePanel();
  panel('inspect');
  picked = f;
  $('return-results').hidden = !back;
  $('return-results').onclick = back;
  $('picked').textContent = nameOf(f);
  const size =
    f.kind === 'area' ? Math.abs(area(f.p)) - (f.holes || []).reduce((a, h) => a + Math.abs(area(h)), 0) : 0;
  const description =
    f.kind === 'area'
      ? Math.round(size).toLocaleString('en-GB') + ' m²'
      : f.kind === 'line'
        ? measure(length(f.p))
        : 'Point';
  const landmark = Boolean(f.landmark);
  const split = f.split;
  const transit = f.transit && !['column', 'pier'].includes(f.transit.kind) ? f.transit : null;
  $('station-stops').setAttribute('aria-label', 'Monorail stops');
  $('station-stops').hidden = true;
  $('station-stops').replaceChildren();
  $('inspect').scrollTop = 0;
  const channel = f.waterscape ? (['thread', 'bank'].includes(f.waterscape.part) ? f.id : null) : f.canyon
    ? f.canyon.channel
    : f.fall
      ? f.channel
      : f.tags.waterway || f.tags.water === 'river'
        ? f.id
        : null;
  const river = channel && !f.isle ? lookupWorld.riverProfile(channel) : null;
  const hillside =
    !f.isle && f.kind === 'line' && (f.pass ||
    (['unclassified', 'tertiary', 'secondary', 'primary', 'trunk', 'residential', 'motorway'].includes(f.tags.highway) &&
    length(f.p) > 120 && !f.tags.tunnel && !f.tags.bridge))
      ? lookupWorld.roadProfile(f)
      : null;
  const profile = river || (hillside && (hillside.pass || hillside.max - hillside.min >= 15) ? hillside : null);
  const aviation = inspectAirport(f);
  const village = isShire(f) && (f.tags.place || f.tags.building || f.tags['bridge:material']);
  const illustrated = !!(
    village || landmark || split || transit || f.formation || f.fall || f.canyon || f.waterscape || f.karst || f.delta ||
    f.isle || f.port || f.campus || f.hydro || f.polder || f.abbey || f.ghost || f.yard
  );
  $('inspect').classList.toggle('has-facts', illustrated || !!profile || aviation);
  $('tag-group').hidden = false;
  // Keep the local section above the wider catchment. A label hit can be
  // hundreds of metres from its lip on the regional map.
  if (illustrated) $('inspect').insertBefore($('illustration'), $(f.fall || f.canyon ? 'profile' : 'tag-group'));
  if (f.fall && (!selection || !inside(selection, f.box))) selection = f.p[0];
  showSurvey(profile, f.canyon?.sectionOrigin || selection, f);
  const nation = f.tags.place === 'country' && f.capital;
  $('kind').textContent =
    f.tags.amenity === 'ferry_terminal'
      ? categoryLabel(f.tags.ferry === 'no' ? 'landing_stage' : 'ferry_terminal')
      : nation
        ? 'Capital · ' + nation.name + ' · ' + nation.population.toLocaleString('en-GB') + ' people'
        : f.tags.capital === 'yes'
          ? 'National capital · ' + f.countryName
          : landmark
            ? categoryLabel(f.landmark) + ' · ' + f.city
            : river
              ? (f.tags.waterway === 'waterfall'
                  ? 'Waterfall · ' + f.tags.height + ' m drop'
                  : river.intermittent
                    ? 'Intermittent ' + river.water
                    : word(river.water)) +
                ' · ' +
                measure(river.metres) +
                ' section'
              : description + ' · generated feature';
  $('illustration').hidden = !illustrated;
  $('tag-group').open = !landmark && !profile && !aviation && !split && !transit;
  if (village && !split) {
    $('tag-group').open = false;
    inspectShire(f, description);
  } else if (f.formation) {
    $('tag-group').open=false;
    inspectFormation(f,selection);
  } else if (f.isle) {
    $('tag-group').open = false;
    inspectIsland(f);
  } else if (f.campus) {
    $('tag-group').open = false;
    inspectUniversity(f);
  } else if (f.yard) {
    $('tag-group').open = false;
    inspectUtility(f);
  } else if (f.ghost) {
    $('tag-group').open = false;
    inspectGhost(f);
  } else if (f.abbey) {
    $('tag-group').open = false;
    inspectAbbey(f);
  } else if (f.polder) {
    $('tag-group').open = false;
    inspectLowland(f);
  } else if (f.hydro) {
    $('tag-group').open = false;
    inspectHydro(f);
  } else if (f.port) {
    $('tag-group').open = false;
    inspectFreight(f);
  } else if (f.fall) {
    $('tag-group').open = false;
    inspectWaterfall(f, river);
  } else if (f.waterscape) {
    $('tag-group').open = false;
    inspectWaterscape(f);
  } else if (f.canyon) {
    $('tag-group').open = false;
    inspectCanyon(f, selection);
  } else if (f.delta) {
    $('tag-group').open = false;
    inspectDelta(f);
  } else if (f.karst) {
    $('tag-group').open = false;
    inspectKarst(f);
  } else if (transit) {
    inspectInterchange(f);
  } else if (landmark || split) {
    if (split) {
      $('kind').textContent = 'Split-level home · ' + description + ' footprint';
      drawSplitSection($('elevation'), f, lookupWorld);
    } else drawArchitecture($('elevation'), f);
    $('architectural-facts').replaceChildren();
    const facts = split
      ? [
          ['Front door', split.front.toFixed(1) + ' m'],
          ['Rear door', split.rear.toFixed(1) + ' m'],
          ['Garden', split.garden.toFixed(1) + ' m']
        ]
      : [
          ['Built', f.tags.start_date],
          ['Height', f.tags.height + ' m']
        ];
    if (!split) {
      if (size) facts.push(['Footprint', description]);
      else facts.push(['Material', word(f.tags.material)]);
    }
    for (const [key, value] of facts) {
      const item = el('div');
      item.append(el('small', null, key), el('b', null, value));
      $('architectural-facts').append(item);
    }
  }
  showOpeningHours(f.tags, back && selectedOpeningTime());
  const list = $('tags');
  list.replaceChildren();
  for (const [k, v] of Object.entries(f.tags)) {
    if (k === shireKey && isShire(f)) {
      list.append(el('dt', null, 'Landscape'), el('dd', null, 'English countryside'));
      continue;
    }
    if (k === 'elsewhere:district') {
      const plan = districtFor(f.tags);
      if (plan) {
        list.append(el('dt', null, 'Neighbourhood'), el('dd', null, districtNames[plan.district]));
        list.append(el('dt', null, 'Building form'), el('dd', null, word(plan.form)));
        list.append(el('dt', null, 'Height to eaves'), el('dd', null, buildingHeight(f.tags).toFixed(1) + ' m'));
        continue;
      }
    }
    if (k === 'elsewhere:dwelling') {
      const brief = householdBrief(f.tags);
      list.append(el('dt', null, 'Interior materials'), el('dd', null, brief.craft));
      list.append(el('dt', null, 'Service wall'), el('dd', null, brief.riser < 0 ? 'Left of entrance' : 'Right of entrance'));
      continue;
    }
    if (k === 'elsewhere:fabric') {
      const d = fabricFor(f.tags);
      for (const key of ['type', 'tradition', 'year', 'plan', 'foundation', 'structure', 'window', 'portal', 'balcony', 'ornament', 'outlet']) {
        if (d[key] === 'none' || d[key] === 'inherited') continue;
        const dd = el('dd', null, String(d[key]).replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase());
        const id = fabricCatalog[key]?.[d[key]];
        if (Number.isInteger(id)) {
          const link = el('a', null, ' AAT ' + id);
          link.href = 'https://vocab.getty.edu/aat/' + id;
          link.target = '_blank';
          link.rel = 'noopener noreferrer';
          dd.append(link);
        }
        list.append(el('dt', null, key === 'year' ? 'Estimated year' : key), dd);
      }
      if (d.renovated) list.append(el('dt', null, 'Alterations'), el('dd', null, 'Repaired facade'));
      continue;
    }
    list.append(el('dt', null, k), el('dd', null, v));
  }
  $('centre').textContent = nation
    ? 'Visit ' + nation.name
    : profile || f.canyon
      ? 'Visit selected point'
      : 'Centre on feature';
  $('centre').onclick = () => {
    if (nation) {
      jumpTo(...nation.p, nation.population > 1500000 ? 11.7 : 13.4);
      return;
    }
    const pos =
      canyonCursor ||
      islePoint ||
      riverPoint ||
      f.arrival ||
      f.focus ||
      f.design?.centre ||
      (f.kind === 'point' ? f.p[0] : f.kind === 'area' ? centroid(f.p) : along(f.p, length(f.p) / 2));
    jumpTo(
      ...pos,
      f.tags.place === 'state'
        ? 8.3
        : f.tags.boundary
          ? Math.min(11, state.z + 1.5)
          : f.tags.place
            ? 15
            : Math.max(17.25, state.z)
    );
  };
}
function buildToggles() {
  const panel = $('toggles');
  for (const [id, title, icon] of [
    ['terrain', 'Biome colours & relief', 'terrain'],
    ['land', 'Land use & greenery', 'tree'],
    ['waterways', 'Rivers & streams', 'water'],
    ['boundaries', 'Countries & borders', 'globe'],
    ['roads', 'Roads & railways', 'road'],
    ['buildings', 'Buildings', 'building'],
    ['labels', 'Labels', 'type'],
    ['pois', 'Points of interest', 'pin'],
    ['languages', 'Language regions', 'compass']
  ]) {
    const label = el('label'),
      box = el('input');
    box.type = 'checkbox';
    box.checked = layers[id];
    box.name = id;
    label.innerHTML = iconSVG(icon, 17);
    label.append(title, box);
    panel.append(label);
    box.onchange = () => {
      layers[id] = box.checked;
      refreshLayers();
    };
  }
  for (const [label, col] of [
    ['Motorway', '#e892a2'],
    ['Woodland', '#add19e'],
    ['Primary road', '#fcd6a4'],
    ['Water', '#aad3df'],
    ['Residential', '#e0dfdf'],
    ['Park', '#c8facc'],
    ['Industry', '#ebdbe8'],
    ['Airport', '#bbc'],
    ['Military area', '#efb4ac'],
    ['Buildings', '#d9d0c9'],
    ['Desert', '#f5e8d4'],
    ['Boreal forest', '#a4d7c8'],
    ['Highland', '#c7d9ba'],
    ['Ice', '#fcfdff']
  ]) {
    const e = el('span'),
      swatch = el('b');
    swatch.style.background = col;
    e.append(swatch, label);
    $('legend').append(e);
  }
  for (const [key, text] of [
    ['P', 'Places'],
    ['L', 'Layers'],
    ['E', 'Export'],
    ['R', 'Random seed'],
    ['D', 'Route'],
    ['S', 'Survey'],
    ['Enter', 'Pick centre'],
    ['T', 'Live streets'],
    ['M', 'Map only'],
    ['Home', 'Start'],
    ['Esc', 'Close']
  ]) {
    const item = el('span');
    item.append(el('kbd', null, key), text);
    $('shortcuts').append(item);
  }
}
function refreshLayers() {
  recentMaps.clear();
  extraShot = null;
  if (shot) rasterize(shot);
  requestPaint();
}
function setRoute(on) {
  routeMode = on;
  airportTrip = null;
  waypoints = [];
  upperLanes = [];
  $('upper-from').checked = $('upper-to').checked = false;
  journey = null;
  $('route').classList.toggle('on', on);
  $('route').setAttribute('aria-pressed', String(on));
  $('directions').hidden = !on;
  $('reset-route').hidden = true;
  map.classList.toggle('routing', on);
  if (!on) {
    $('floor-start').value = $('floor-end').value = '0';
    $('floor-toggle').setAttribute('aria-expanded','false');
  }
  if (on) closePanel();
  updateRoute();
}
function parkingSelected() {
  return travelMode === 'cycle' && $('journey-park').checked;
}
function floorSelection() {
  if (travelMode !== 'walk' && travelMode !== 'wheelchair') return;
  const startLevel = Number($('floor-start').value), endLevel = Number($('floor-end').value);
  if (startLevel || endLevel) return { startLevel,endLevel };
}
// Remember the actual visible lane while the user picks each point. The
// second point can be in a different viewport. The worker rechecks both.
function upperLaneAt(p) {
  for (const f of shot?.fs || []) {
    if (f.transit?.kind !== 'viaduct' || !enabledOnMap(f,layers)) continue;
    for (let i = 1; i < f.p.length; i++)
      if (segDist2(p,f.p[i-1],f.p[i]) <= 1.95 ** 2) return f.id;
  }
}
function selectedUpperRoads() {
  if (travelMode !== 'drive') return;
  const roads = {};
  if (upperLanes[0] && $('upper-from').checked) roads.from = upperLanes[0];
  if (upperLanes[1] && $('upper-to').checked) roads.to = upperLanes[1];
  if (roads.from || roads.to) return roads;
}
function updateRoute() {
  updateTarget();
  journey = null;
  routeId = ++id;
  const floors = floorSelection();
  $('directions').classList.toggle('indoor',!!floors);
  const toggle = $('floor-toggle');
  toggle.hidden = travelMode !== 'walk' && travelMode !== 'wheelchair';
  toggle.textContent = floors ? [floors.startLevel,floors.endLevel].map(l=>l===0?'G':l>0?'+1':'−1').join('→') : 'Floors ↕';
  $('floor-options').hidden = toggle.hidden || toggle.getAttribute('aria-expanded') !== 'true';
  const driving = travelMode === 'drive';
  $('upper-from').parentElement.hidden = !driving || !upperLanes[0];
  $('upper-to').parentElement.hidden = !driving || !upperLanes[1];
  $('journey-options').hidden = !floors && travelMode !== 'transit' && travelMode !== 'cycle' &&
    !(driving && upperLanes.some(Boolean));
  $('journey-level').parentElement.hidden = travelMode !== 'transit';
  $('journey-bike').parentElement.hidden = travelMode !== 'transit';
  $('journey-park').parentElement.hidden = travelMode !== 'cycle';
  $('journey-toggle').hidden = true;
  setJourneyDetails(false);
  for (const button of all('[data-travel]'))
    button.setAttribute('aria-pressed', String(button.dataset.travel === travelMode));
  const msg = $('route-status');
  if (!waypoints.length)
    msg.textContent = {
      walk:'Choose a starting path or street', drive:'Choose a starting road',
      cycle:'Choose a starting cycleway or street', wheelchair:'Choose a starting pavement',
      transit:$('journey-bike').checked ? 'Choose where to start cycling' : 'Choose where to start walking'
    }[travelMode];
  else if (waypoints.length === 1) msg.textContent = 'Now choose the destination';
  else {
    const problem = routeLimit(...waypoints, { mode: travelMode, floors, parking: parkingSelected() });
    if (problem) {
      msg.textContent = problem;
      requestPaint();
      return;
    }
    msg.textContent = 'Finding a route…';
    worker.postMessage({
      cmd: 'route',
      id: routeId,
      seed: state.seed,
      start: waypoints[0],
      end: waypoints[1],
      mode: travelMode,
      floors,
      upperRoads: selectedUpperRoads(),
      parking: parkingSelected(),
      parkBike: travelMode === 'transit' && $('journey-bike').checked,
      access: $('journey-level').checked ? 'wheelchair' : 'walk',
      maxSnap: routeSnap
    });
  }
  requestPaint();
}
function pickRoute(p) {
  if (document.body.classList.contains('clean')) return;
  if (state.z < 12) {
    notify('Zoom to level 12 or closer to choose a street.');
    return;
  }
  if (waypoints.length > 1) setRoute(true);
  const floors = floorSelection();
  // The very same coordinates can represent two different storeys.
  if (waypoints.length && dist2(waypoints[0], p) < 0.01 ** 2 && !selectedUpperRoads()?.from &&
      (!floors || floors.startLevel === floors.endLevel)) {
    $('route-status').textContent = 'Choose a different destination. Move the map or pick another point.';
    return;
  }
  const range = floors ? 1.2 : travelMode === 'transit' ? 64 : parkingSelected() ? 6.2 : 28;
  if (waypoints.length && dist(waypoints[0], p) > range * 1000) {
    notify('Choose an end point within ' + range + ' km.');
    return;
  }
  if (!waypoints.length) routeSnap = clamp(metersPerPixel(state.z) * 24, 30, 160);
  upperLanes.push(upperLaneAt(p));
  waypoints.push(p);
  $('reset-route').hidden = false;
  updateRoute();
}
function setJourneyDetails(open) {
  $('journey-toggle').setAttribute('aria-expanded', String(open));
  $('journey-legs').hidden = !open;
  if (open && journey?.upperRoads) revealRoute(journey.p);
}
function showJourneyDetails(path) {
  const notes = path.roadbook ? roadInstructions(path.roadbook,measure) : journeyInstructions(path,measure);
  const toggle = $('journey-toggle');
  $('journey-options').hidden = false;
  toggle.hidden = false;
  toggle.textContent = notes.lines + ' · ' + notes.changes;
  toggle.setAttribute('aria-label', toggle.textContent);
  toggle.title = path.roadbook ? 'Show signs, speed limits and gradients' : 'Show directions and connecting paths';
  const list = $('journey-legs').querySelector('ol');
  list.replaceChildren();
  for (const [i, step] of notes.steps.entries()) {
    const item = document.createElement('li'), button = document.createElement('button');
    if (step.signed || path.legs?.[i]?.role === 'ride' || path.legs?.[i]?.fixture) button.className = 'service';
    button.textContent = step.title;
    button.title = 'Show this point on the map';
    if (step.detail) {
      const detail = document.createElement('small');
      detail.textContent = step.detail;
      button.append(detail);
    }
    button.onclick = () => {
      setJourneyDetails(false);
      toggle.focus();
      focusMap(...step.p, path.mode === 'indoor' ? 19 : 17.5);
    };
    item.append(button);
    list.append(item);
  }
  const gap = path.snap[1] > 4 ? 'Last path ends ' + measure(path.snap[1]) + ' from your point' : '';
  $('journey-wait').textContent = [notes.wait, gap].filter(Boolean).join(' · ');
}
function showRoute(path) {
  if (!routeMode || waypoints.length !== 2) return;
  const msg = $('route-status');
  if (usableRoute(path)) {
    journey = path;
    if (airportTrip) fitAirportTrip(path.p);
    const minutes = Math.max(1, Math.round(path.seconds / 60));
    const duration =
      minutes < 60
        ? minutes + ' min'
        : Math.floor(minutes / 60) + ' h' + (minutes % 60 ? ' ' + (minutes % 60) + ' min' : '');
    const label = { walk:'on foot', drive:'by road', cycle:path.parking ? 'cycling and walking' : 'by bicycle', wheelchair:'step-free',
      transit:'by transit' }[travelMode];
    msg.textContent = measure(path.metres) + ' ' + label + ' · ~' + duration;
    if (path.legs || path.roadbook?.steps.length) showJourneyDetails(path);
    if (!airportTrip) revealRoute(path.p);
  } else if (selectedUpperRoads()) {
    msg.textContent = 'No route on U1 here. Choose a point on the upper lane or use the street.';
  } else if (floorSelection()) {
    msg.textContent = 'No public route on these floors. Pick points within 4 m of a passage.';
  } else {
    msg.textContent = {
      walk:'No walking route. Try a nearby path.', drive:'No driving route. Try a nearby road.',
      cycle:parkingSelected() ? 'No ride to a stand within a 600 m walk.' : 'No cycling route. Try a nearby cycleway.',
      wheelchair:'No step-free route. Try a level path.',
      transit: $('journey-bike').checked ? 'No connection via bicycle parking.' :
        $('journey-level').checked ? 'No service with step-free paths.' :
        'No rail or ferry connection. Try nearer a station or port.'
    }[travelMode];
  }
  requestPaint();
}
function exportBounds() {
  const m = Number($('extent').value);
  return m ? centerBox([state.x, state.y], m / 2) : viewportBox();
}
function exportInfo() {
  const format = $('format').value,
    b = exportBounds(),
    png = format === 'png',
    large = !png && ((b[2] - b[0]) * (b[3] - b[1]) > 21e6 || b[2] - b[0] > 13000 || b[3] - b[1] > 13000);
  $('crop').hidden = png;
  $('description').textContent = large
    ? 'The current view is too wide for a detailed browser export. Zoom in or choose a fixed area.'
    : {
        osm: 'Nodes, ways and relations for local tools. This fictional area is placed at a synthetic geographic anchor. Never upload it to OpenStreetMap.',
        geojson: 'A WGS84 feature collection with OSM tags and a synthetic geographic anchor.',
        game: 'Full detail in game metres. X increases east, Y increases south. Includes IDs, tags and polygon holes.',
        streets: 'A road graph with nodes, directed connections, lengths and estimated travel times in seconds.',
        png: 'The current map at screen resolution, with the visible layers and no controls.'
      }[format];
  $('save').disabled = large || !!saveId;
  requestPaint();
}
function saving(status) {
  if (!status) saveId = 0;
  for (const k of ['save', 'format', 'extent']) $(k).disabled = status;
  $('save').querySelector('span').textContent = status ? 'Preparing file…' : 'Download';
  if (!status && active === 'export') exportInfo();
}
function download(blob, format) {
  const name = format === 'game' ? 'features' : 'map';
  const a = el('a');
  a.href = URL.createObjectURL(blob);
  a.download =
    'Elsewhere-' +
    name +
    (format === 'trail' ? '-trail' : format === 'streets' ? '-roads' : format === 'json' || format === 'html' ? '-world' : '') +
    '.' +
    (['game', 'streets', 'trail'].includes(format) ? 'json' : format);
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
  notify('Ready · ' + a.download);
}
// Recreate a fresh document using the original viewer, styles and licences.
// Only the inert state field varies. Never serialize the live interface.
function portableCopy(text) {
  const safe = text.replaceAll('<', '\\u003c');
  const html = viewerTemplate
    .replace('/*CSS*/', () => viewerStyle)
    .replace('>null</script>', () => '>' + safe + '</script>')
    .replace('/*APP*/', () => viewerScript);
  return new Blob([html], { type: 'text/html;charset=utf-8' });
}
$('save-html').onclick = () => worldFile('html');
$('save-json').onclick = () => worldFile('json');
$('open-json').onclick = () => $('world-file').click();
$('world-file').onchange = e => {
  const file = e.target.files[0];
  if (file) worldFile('open', file);
};
$('world-version').textContent = VERSION + ' · ' + GENERATOR_ID.slice(0, 8);
let trailStops = [], trailRecipes = [];
// Keep drafts private to this tab. The camera can already contain the new
// seed when restoring a view, so always save under the outgoing world.
const trailDrafts = new Map();
function switchTrailEditor(previous, next) {
  const title = $('trail-title').value;
  const pending = $('trail-stop').value;
  if (trailStops.length || trailRecipes.length || pending || title !== 'My field trip')
    trailDrafts.set(previous, { title, pending, stops: trailStops, recipes: trailRecipes });
  const draft = trailDrafts.get(next);
  trailDrafts.delete(next);
  trailStops = draft?.stops ?? [];
  trailRecipes = draft?.recipes ?? [];
  $('trail-title').value = draft?.title ?? 'My field trip';
  $('trail-stop').value = draft?.pending ?? '';
  showTrailStops();
}
function showTrailStops() {
  $('trail-stops').replaceChildren();
  trailStops.forEach(({ title, p }, i) => {
    const line = el('li'), controls = el('div', 'row');
    const go = el('button', null, title), remove = el('button', null, 'Remove');
    go.title = 'View ' + p.join(', ');
    go.onclick = () => jumpTo(...p, 17);
    remove.onclick = () => { trailStops.splice(i, 1); showTrailStops(); };
    controls.append(go, remove);
    line.append(controls);
    $('trail-stops').append(line);
  });
  $('trail-add').disabled = trailStops.length >= 16;
  $('trail-info').textContent = trailStops.length + '/16 stops · ' + trailRecipes.length +
    ' recipes · Drafts stay with each seed in this tab. Download before reloading or closing.';
}
$('trail-add').onclick = () => {
  if (trailStops.length >= 16) return;
  let number = trailStops.length + 1;
  while (trailStops.some(stop => stop.title === 'Stop ' + number)) number++;
  const title = $('trail-stop').value.trim() || 'Stop ' + number;
  trailStops.push({ title, p: [state.x, state.y].map(Math.round) });
  $('trail-stop').value = '';
  showTrailStops();
};
$('trail-save').onclick = () => {
  try {
    const pack = checkTrail({ format: trailFormat, seed: state.seed, generator: GENERATOR_ID,
      title: $('trail-title').value.trim(), stops: trailStops, recipes: trailRecipes }, state.seed, GENERATOR_ID);
    download(new Blob([JSON.stringify(pack, null, 2)], { type: 'application/json' }), 'trail');
  } catch (e) { $('trail-info').textContent = e.message; }
};
$('trail-open').onclick = () => $('trail-file').click();
$('trail-file').onchange = async e => {
  const file = e.target.files[0];
  if (!file) return;
  e.target.value = '';
  try {
    if (file.size > trailLimit) throw Error('The trail file is too large.');
    const pack = readTrail(await file.text(), state.seed, GENERATOR_ID);
    $('trail-title').value = pack.title;
    trailStops = pack.stops;
    trailRecipes = pack.recipes;
    showTrailStops();
  } catch (error) { $('trail-info').textContent = error.message; }
};
showTrailStops();
$('version-label').textContent = 'Elsewhere ' + VERSION + ' · local JavaScript generator';
function saveMap() {
  if (saveId) return;
  const fmt = $('format').value;
  if (fmt === 'png') {
    const b = viewportBox(),
      cam = shot?.cam,
      m = cam && metersPerPixel(cam.z);
    if (
      !shot ||
      shot.preview ||
      (pending && !pending.obsolete) ||
      latest ||
      Math.abs(cam.z - state.z) > 0.012 ||
      Math.floor(cam.z) !== Math.floor(state.z) ||
      b[0] < cam.x - (cam.w * m) / 2 ||
      b[1] < cam.y - (cam.h * m) / 2 ||
      b[2] > cam.x + (cam.w * m) / 2 ||
      b[3] > cam.y + (cam.h * m) / 2
    ) {
      notify('Wait for this view to finish drawing.');
      return;
    }
    const job = beginExport();
    try {
      const canvas = document.createElement('canvas'),
        g = canvas.getContext('2d');
      canvas.width = map.width;
      canvas.height = map.height;
      g.scale(ratio(), ratio());
      renderMap(
        g,
        shot.fs,
        { x: state.x, y: state.y, z: state.z, w: map.clientWidth, h: map.clientHeight },
        { layers, houses: shot.houses, relief: shot.relief, world: lookupWorld }
      );
      canvas.toBlob(blob => completeExport(job, fmt, blob), 'image/png');
    } catch {
      failExport();
    }
    return;
  }
  exportArea(fmt);
}
const contacts = new Map();
let drag = null;
const local = e => {
  const b = map.getBoundingClientRect();
  return [e.clientX - b.left, e.clientY - b.top];
};
function startDrag() {
  const pts = [...contacts.values()],
    pinch = pts.length > 1;
  if (!pts.length) return;
  const p = pinch ? lerp(pts[0], pts[1], 0.5) : pts[0];
  drag = {
    p,
    world: worldAt(p),
    z: state.z,
    moved: pinch || drag?.moved,
    pin: pinch ? Math.max(12, dist(...pts)) : null
  };
}
map.addEventListener('pointerdown', e => {
  if (e.button !== 0) return;
  stopZoom();
  map.setPointerCapture(e.pointerId);
  contacts.set(e.pointerId, local(e));
  startDrag();
  map.classList.add('panning');
});
map.addEventListener('pointermove', e => {
  cursor = local(e);
  if (!contacts.has(e.pointerId)) {
    updateHUD();
    return;
  }
  contacts.set(e.pointerId, cursor);
  const pts = [...contacts.values()],
    pinch = pts.length > 1;
  const p = pinch ? lerp(pts[0], pts[1], 0.5) : pts[0];
  if (!drag.moved && dist(p, drag.p) < 3) return;
  drag.moved = true;
  if (pinch && drag.pin)
    state.z = zTarget = clamp(drag.z + Math.log2(Math.max(12, dist(...pts)) / drag.pin), 4, 19);
  const m = metersPerPixel(state.z);
  state.x = drag.world[0] - (p[0] - map.clientWidth / 2) * m;
  state.y = drag.world[1] - (p[1] - map.clientHeight / 2) * m;
  if (active === 'export') exportInfo();
  requestPaint();
  schedule(48);
  if (!pending && shot && dist([shot.cam.x, shot.cam.y], [state.x, state.y]) > 150 * m) schedule(0);
});
function release(e) {
  if (!contacts.has(e.pointerId)) return;
  contacts.delete(e.pointerId);
  if (contacts.size) {
    startDrag();
    return;
  }
  map.classList.remove('panning');
  if (!drag.moved && e.type === 'pointerup' && e.detail < 2) {
    const point = local(e), p = worldAt(point);
    const pin = active === 'places' ? nearbyPins.findIndex(q => q && dist2(q, point) < 15 ** 2) : -1;
    if (pin !== -1) openNearby(nearbyRows[pin]);
    else if (routeMode) pickRoute(p);
    else if (e.shiftKey) surveyAt(p);
    else if (active==='streets')streetView.select(p);
    else if (active && active !== 'inspect') closePanel();
    else selectFeature(p);
  }
  drag = null;
  schedule(0);
}
map.addEventListener('pointerup', release);
map.addEventListener('pointercancel', release);
map.addEventListener('pointerleave', () => {
  cursor = null;
  updateHUD();
});
map.addEventListener(
  'wheel',
  e => {
    e.preventDefault();
    const delta = e.deltaY * (e.deltaMode === 1 ? 32 : e.deltaMode === 2 ? 480 : 1);
    zoomTo(zTarget - clamp(delta * (Math.abs(delta) < 24 ? 0.012 : 0.008), -1.35, 1.35), local(e));
  },
  { passive: false }
);
map.addEventListener('dblclick', e => {
  closePanel();
  zoomTo(state.z + 1, local(e));
});
// Native maxlength can turn a rejected paste into a valid, different seed.
$('seed').removeAttribute('maxlength');
$('seed').onpaste = e => {
  if (!/[\r\n]/.test(e.clipboardData?.getData('text/plain') || '')) return;
  e.preventDefault();
  fileError(new Error('Use one line for a world seed.'));
};
$('seed-form').onsubmit = e => {
  e.preventDefault();
  const seed = viewSeed($('seed').value);
  if (!seed) {
    fileError(new Error('Use a seed of 1–80 UTF-16 units with no line breaks or outer spaces.'));
    return;
  }
  loadSeed(seed);
  focusControl(map);
};
$('seed').oninput = () => {
  $('apply').hidden = $('seed').value === state.seed;
};
$('random').onclick = randomize;
$('plus').onclick = () => zoomTo(Math.floor(zTarget + 0.002) + 1);
$('minus').onclick = () => zoomTo(Math.ceil(zTarget - 0.002) - 1);
$('home').onclick = $('brand').onclick = resetCamera;
$('link').onclick = () => {
  if (!lookupWorld) {
    $('seed').focus();
    return;
  }
  writeLink();
  const source = window.frameElement?.dataset?.link || location.href;
  const url = shareViewLink(source, state, active === 'streets', tourLink);
  $('share-url').value = url;
  $('share-status').textContent = url.startsWith('#') ?
    'This local link is a fragment. Paste it after the viewer address or into New game.' :
    'Open this link with the same version of Elsewhere.';
  $('share-view').showModal();
  $('share-url').select();
};
$('share-copy').onclick = async () => {
  const url = $('share-url').value;
  try {
    await navigator.clipboard.writeText(url);
    if ($('share-view').open && $('share-url').value === url) $('share-view').close();
    notify('View link copied');
  } catch {
    if (!$('share-view').open || $('share-url').value !== url) return;
    $('share-status').textContent = 'Copy the selected text with Ctrl+C or the Copy command.';
    $('share-url').focus();
    $('share-url').select();
  }
};
$('route').onclick = () => chooseRoute(!routeMode);
$('journey-toggle').onclick = () => setJourneyDetails($('journey-legs').hidden);
$('journey-level').onchange = updateRoute;
$('journey-park').onchange = updateRoute;
$('upper-from').onchange = $('upper-to').onchange = updateRoute;
$('floor-start').onchange = $('floor-end').onchange = updateRoute;
$('floor-toggle').onclick = () => {
  const open = $('floor-options').hidden;
  $('floor-toggle').setAttribute('aria-expanded',String(open));
  $('floor-options').hidden = !open;
};
$('journey-bike').onchange = updateRoute;
for (const button of all('[data-travel]'))
  button.onclick = () => {
    if (keyboardNavigation) focusControl(map);
    if (travelMode === button.dataset.travel) return;
    travelMode = button.dataset.travel;
    if (airportTrip) {
      const { arrival, from } = airportTrip;
      const approach = travelMode === 'drive' ? 'drive' : 'walk';
      waypoints = [from?.[approach] || arrival.gate, arrival[approach] || arrival.walk];
    }
    updateRoute();
  };
$('reset-route').onclick = () => chooseRoute(true);
$('cancel-route').onclick = () => chooseRoute(false);
function cleanView(on) {
  closePanel();
  document.body.classList.toggle('clean', on);
  $('restore').hidden = !on;
  resize();
  focusControl(on || routeMode ? map : $('clean'));
}
$('clean').onclick = () => cleanView(true);
$('restore').onclick = () => cleanView(false);
for (const el of all('[data-panel]')) el.onclick = () => panel(el.dataset.panel);
for (const el of all('.close')) el.onclick = () => closePanel(true);
$('biome').onclick = () => {
  if (active !== 'places') panel('places');
  $('places').querySelector('[data-mode=biomes]').click();
};
$('language').onclick = () => {
  if (active !== 'places') panel('places');
  $('places').querySelector('[data-mode=languages]').click();
};
for (const button of all('[data-mode]'))
  button.onclick = () => {
    forgetTourLink();
    landmarkRows = tourRows = null;
    landmarkId++;
    tourId++;
    placeMode = button.dataset.mode;
    $('search').value = '';
    refreshPlaces();
    $('places').scrollTop = 0;
    if (map.clientWidth > 650) $('search').focus();
  };
for (const [type, label] of [
  ['cafe', 'Cafés'],
  ['restaurant', 'Restaurants'],
  ['shop', 'Shops'],
  ['landmark', 'Landmarks'],
  ['pharmacy', 'Pharmacies'],
  ['supermarket', 'Groceries'],
  ['weapons', 'Gun shops'],
  ['aerodrome', 'Airports'],
  ['military', 'Military areas']
]) {
  const button = el('button', null, label);
  button.dataset.category = type;
  button.onclick = () => {
    placeMode = 'nearby';
    $('search').value = button.classList.contains('on') ? '' : label;
    refreshPlaces();
  };
  $('categories').append(button);
}
$('air-kind').onchange = () => {
  const menu = $('air-kind');
  $('search').value = menu.value === 'aerodrome' ? 'Airports' : menu.selectedOptions[0].textContent;
  refreshPlaces();
};
$('radius').onchange = refreshPlaces;
for (const key of ['open-only', 'open-day', 'open-time']) $(key).onchange = refreshPlaces;
$('search').oninput = refreshPlaces;
$('search').onkeydown = e => {
  if (e.key === 'Enter' && !e.isComposing)
    ($('place-list').querySelector('button.place') || $('wilderness-tour'))?.click();
};
$('jump').onsubmit = e => {
  e.preventDefault();
  jumpTo(Number($('east').value), Number($('south').value), state.z);
};
$('reset-layers').onclick = () => {
  for (const box of all('#toggles input')) box.checked = layers[box.name] = true;
  refreshLayers();
};
$('format').onchange = $('extent').onchange = exportInfo;
$('save').onclick = saveMap;
window.addEventListener('keydown', e => {
  if ($('share-view').open) return;
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing || e.defaultPrevented) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (e.repeat) return;
    if (active) closePanel(true);
    else if (document.body.classList.contains('clean')) cleanView(false);
    else if (routeMode) chooseRoute(false);
    else focusControl(map);
    return;
  }
  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName) || centreKeys(e)) return;
  if (active && (e.key.startsWith('Arrow') || e.key === 'Home')) return;
  const m = metersPerPixel(state.z),
    step = (e.shiftKey ? 478 : 115) * m;
  const actions = {
    p: () => panel('places'),
    t: () => panel('streets'),
    l: () => panel('layers'),
    e: () => panel('export'),
    '?': () => panel('help'),
    d: () => {
      if (document.body.classList.contains('clean')) {
        cleanView(false);
        if (routeMode) return;
      }
      chooseRoute(!routeMode);
    },
    s: () => surveyAt([state.x, state.y]),
    r: randomize,
    m: () => cleanView(!document.body.classList.contains('clean')),
    home: resetCamera,
    '+': $('plus').onclick,
    '=': $('plus').onclick,
    '-': $('minus').onclick,
    arrowleft: () => (state.x -= step),
    arrowright: () => (state.x += step),
    arrowup: () => (state.y -= step),
    arrowdown: () => (state.y += step)
  };
  const command = actions[e.key.toLowerCase()];
  if (command) {
    e.preventDefault();
    command();
    if (!active && (e.key.startsWith('Arrow') || ['Home', '+', '=', '-'].includes(e.key))) {
      focusControl(map);
      cursor = null;
      readPosition();
    }
    if (e.key.startsWith('Arrow')) {
      stopZoom();
      requestPaint();
      schedule(52);
    }
  }
});
window.addEventListener('resize', resize);
window.addEventListener('hashchange', () => {
  if (location.hash === cameraHash) return;
  if (readLink() !== false) loadSeed(state.seed, false);
});
const streetView=createStreetView();
// Show arterial roads and rivers on narrow screens while the workers build
// the full map. Use the same streets and coordinates as the detailed view.
function outlineView(world, q) {
  const center = [q.cam.x, q.cam.y];
  const home = world.home;
  const city = dist(home.p, center) < 15000 ? home :
    findSites(world, centerBox(center, 24900), 0)
      .filter(t => t.metro && dist(t.p, center) < 23400)
      .sort((a, b) => dist2(a.p, center) - dist2(b.p, center))[0];
  const fs = [];
  if (city?.metro) {
    fs.push(point(city.id, city.p, city.tags, { region: city.k, regional: true }));
    const { network, districts } = metroLayout(world, city, true);
    for (const group of [network, districts])
      for (const feature of group) if (hits(feature.box, q.bounds)) fs.push(feature);
  }
  fs.push(...world.riversIn(q.bounds, 10));
  return { fs, relief: world.terrainRaster(q.bounds, 10) };
}

async function startViewer() {
  let failure, lakeStage, validLink = initialLinkValid;
  const saved = $('world-state').textContent;
  if (saved !== 'null') {
    try {
      const data = await readWorldSave(saved);
      restoreView(data);
      if (location.hash) validLink = readLink() !== false;
      if (!validLink) pendingRestore = data;
      else if (data.seed === state.seed) {
        worldProgress = data.progress;
        lakeStage = data.lakeStage;
      }
    } catch (error) {
      failure = error;
    }
  }
  buildToggles();
  if (validLink) loadSeed(state.seed, false, worldProgress, lakeStage);
  else {
    // An invalid initial fragment must never silently generate the default
    // world. A corrected link or an explicit manual seed can still recover.
    const field = $('seed');
    if (field.value === field.defaultValue) field.value = '';
    field.setCustomValidity('Invalid world link. Correct the link or choose a seed.');
    field.reportValidity();
    field.setCustomValidity('');
  }
  if (failure) {
    panel('export');
    fileError(failure);
  }
  resize();
  const fonts = () => Promise.all([
    document.fonts.load('14px "Noto Sans"', 'Mā港町春节नमस्ते বাংলা العربية اردو Русский'),
    document.fonts.load('600 16px "Noto Sans"'),
    loadSymbols()
  ]).catch(console.warn);
  if (pending?.outline) {
    try {
      const view = outlineView(lookupWorld, pending);
      shot = rasterize({ cam: pending.cam, ...view, preview: true, outline: true });
    } catch (error) {
      // The full request is already running, even if a preview is unavailable.
      console.warn('Skipping initial map preview', error);
    }
  }
  // Let the small preview paint before decoding all the symbol and font
  // assets. A background tab can stop receiving animation frames entirely.
  if (shot?.outline) {
    readyFonts = new Promise(resolve => {
      const timeout = setTimeout(resolve, 250);
      requestAnimationFrame(() => requestAnimationFrame(() => {
        clearTimeout(timeout);
        resolve();
      }));
    }).then(fonts);
  } else readyFonts = fonts();
}
const embedded = hostFrame && connectAtlas(hostFrame);
bindRecovery();
bindNavigation();
startViewer();
function clearNearby() {
  returnResult = null;
  $('search-status').textContent = '';
  clearTimeout(nearbyTimer);
  nearbyId = 0;
  nearbyRows = [];
  nearbyPins = [];
  nearbyFocus = -1;
  nearbyKey = '';
  nearbyOrigin = null;
  requestPaint();
}
const savedRadii = { local: 2500, regional: 80000 };
function selectedOpeningTime() {
  if ($('hours-filter').hidden || !$('open-only').checked || !$('open-time').value) return;
  const [h, m] = $('open-time').value.split(':').map(Number);
  return { day: Number($('open-day').value), minutes: h * 60 + m };
}
function openingTimeLabel() {
  return $('open-day').selectedOptions[0].text + ' ' + $('open-time').value + ' local time';
}
function showOpeningHours(tags, time) {
  const box = $('venue-hours');
  box.hidden = !tags.opening_hours;
  box.replaceChildren();
  if (box.hidden) return;
  const status = time ? isOpenAt(tags, time) : null;
  const title = status === null ? 'Opening hours' : (status ? 'Open' : 'Closed') + ' · ' + openingTimeLabel();
  box.append(el('b', null, title));
  for (const rule of tags.opening_hours.split(';')) {
    const line = rule
      .trim()
      .replace('24/7', 'Open 24 hours a day')
      .replace(/Mo|Tu|We|Th|Fr|Sa|Su/g, day => $('open-day').options[openingDays.indexOf(day)].text)
      .replaceAll('-', '–')
      .replaceAll(',', ', ');
    box.append(el('span', null, line));
  }
}
function requestNearby(q) {
  const field = $('radius'),
    category = categoryOf(q),
    region = regionalCategory(category),
    scope = region ? 'regional' : 'local';
  if (field.dataset.scope !== scope) {
    field.dataset.scope = scope;
    const range = region ? [25000, 50000, 80000, 150000, 250000] : [500, 1000, 2500, 5000];
    field.replaceChildren(...range.map(d => new Option(measure(d), String(d))));
    field.value = String(savedRadii[scope]);
  }
  const airportQuery = Object.hasOwn(airSearch, category);
  $('air-filter').hidden = !airportQuery || category === 'airport_code';
  if (airportQuery) $('air-kind').value = category;
  const radius = (savedRadii[scope] = Number(field.value));
  $('hours-filter').hidden =
    !!category && !categorySchedules(category) && !['all', 'shop', 'food'].includes(category);
  const enabled = !$('hours-filter').hidden && $('open-only').checked;
  $('open-day').disabled = $('open-time').disabled = !enabled;
  const openAt = selectedOpeningTime();
  if (enabled && !openAt) {
    clearNearby();
    $('place-list').replaceChildren(el('p', null, 'Choose a local time to find open places.'));
    return;
  }
  const key = JSON.stringify([state.seed, state.x, state.y, q, radius, openAt]);
  if (nearbyKey === key) return;
  clearNearby();
  nearbyKey = key;
  nearbyId = ++id;
  nearbyOrigin = [state.x, state.y];
  for (const btn of all('[data-category]')) {
    const selected = btn.dataset.category === (airportQuery ? 'aerodrome' : category);
    btn.classList.toggle('on', selected);
    btn.setAttribute('aria-pressed', String(selected));
  }
  $('place-list').replaceChildren(el('p', null, 'Looking for places nearby…'));
  nearbyTimer = setTimeout(() => {
    if (active === 'places')
      worker.postMessage({
        cmd: 'nearby',
        id: nearbyId,
        seed: state.seed,
        query: q,
        origin: nearbyOrigin,
        openAt,
        radius
      });
  }, 125);
}
function showNearby(rows, error) {
  nearbyRows = rows;
  nearbyFocus = -1;
  const filtered = selectedOpeningTime();
  const list = $('place-list');
  list.replaceChildren();
  if (!rows.length)
    list.append(
      el(
        'p',
        null,
        error ||
          (filtered
            ? 'No matching places with known hours are open within ' +
              measure(+$('radius').value) +
              ' at ' +
              openingTimeLabel() +
              '. Try another time or a larger radius.'
            : 'No match within ' + measure(+$('radius').value) + '. Try a larger radius or move the map.')
      )
    );
  else
    list.append(
      el('div', 'eyebrow', filtered ? 'Open · ' + openingTimeLabel() : 'Closest matches · straight-line distance')
    );
  if (categoryOf($('search').value) === 'english_village') {
    const tour = shireTourButton();
    tour.title = 'Explore a village elsewhere in this world';
    list.append(tour);
  }
  for (const [i, a] of rows.entries()) {
    const button = el('button', 'place nearby-entry'),
      badge = el('i', null, String(i + 1)),
      desc = el('span'),
      t = a.feature.tags;
    const street = a.city || [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
    const title = el('strong', null, a.name);
    title.dir = 'auto';
    const type = a.aviation && a.type !== 'passenger_terminal' ? fieldName(a.aviation) : categoryLabel(a.type);
    const hint = a.aviation
      ? [type, a.aviation.access === 'public' ? null : word(a.aviation.access), a.aviation.code]
      : [type, street];
    desc.append(title, el('small', null, hint.filter(Boolean).join(' · ')));
    button.title = [a.name, ...hint, street && !hint.includes(street) ? street : null, t.opening_hours]
      .filter(Boolean)
      .join(' · ');
    button.append(badge, desc, el('b', null, measure(a.distance)));
    button.onclick = () => openNearby(a);
    button.onpointerenter = button.onfocus = () => {
      nearbyFocus = i;
      requestPaint();
    };
    button.onpointerleave = button.onblur = () => {
      nearbyFocus = -1;
      requestPaint();
    };
    list.append(button);
  }
  describeResults(rows, list);
  requestPaint();
}
function openNearby(a) {
  const origin = nearbyOrigin.slice(),
    z = state.z,
    q = $('search').value;
  const back = () => {
    jumpTo(...origin, z);
    panel('places');
    placeMode = 'nearby';
    $('search').value = q;
    refreshPlaces();
    rememberResult(a);
  };
  if (a.feature.landmark) {
    visitLandmark(a, back);
    return;
  }
  if (a.aviation) {
    closePanel();
    setRoute(false);
    focusAirport(a.feature.box, a.type === 'passenger_terminal' ? 17.35 : 17.05);
  } else if (a.type === 'english_village') {
    const zoom = 17.5, lift = map.clientWidth <= 710 ? map.clientHeight * 0.24 * metersPerPixel(zoom) : 0;
    jumpTo(a.p[0], a.p[1] + lift, zoom);
  } else {
    const [left, top, right, bottom] = a.feature.box;
    const width = Math.max(map.clientWidth - (map.clientWidth > 760 ? 422 : 72), 240);
    const height = Math.max(map.clientHeight - (map.clientWidth > 760 ? 120 : 342), 200);
    const scale = Math.max((right - left) / width, (bottom - top) / height);
    jumpTo(
      ...a.p,
      regionalCategory(a.type)
        ? clamp(Math.log2(100000 / scale) - 0.42, 10, 15.45)
        : a.feature.kind === 'point'
          ? 18
          : 16.7
    );
  }
  inspectFeature(a.feature, back);
  $('kind').textContent = [
    a.aviation && a.type !== 'passenger_terminal' ? word(a.aviation.size) + ' site' : categoryLabel(a.type),
    a.distance < 1 ? 'At search centre' : measure(a.distance) + ' from search centre'
  ].join(' · ');
}
