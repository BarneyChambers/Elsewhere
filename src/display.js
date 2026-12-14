import { contains, polygon, LRU, simplify } from './math.js';
import { seaMask } from './terrain.js';
import { terrainRaster } from './relief.js';
import { develop } from './blocks.js';

// At neighbourhood zoom most visible features are ordinary buildings. They
// all use one paint style, and only a click or a search needs their tags.
// Keep a compact copy of each block and transfer fresh viewport buffers.
// Float64 coordinates preserve the original geometry even far from the origin.
const ATTRS = 11;
const lotKeys = new Set([
  'building',
  'building:levels',
  'roof:shape',
  'house',
  'addr:city',
  'addr:street',
  'addr:housenumber',
  'building:material',
  'roof:material'
]);
function compactBlock(block, town, corridors, w) {
  const rest = [],
    values = [],
    attributes = [];
  const stem = block.id + '/lot';
  for (const f of develop(block, town, corridors, 15, w)) {
    const t = f.tags;
    if (!t.building || !f.id.startsWith(stem) || f.holes || Object.keys(t).some(k => !lotKeys.has(k))) {
      rest.push(f);
      continue;
    }
    // Each record has a length and bounds before its unclosed coordinate ring.
    values.push(5 + f.p.length * 2, ...f.box);
    for (const p of f.p) values.push(p[0], p[1]);
    attributes.push(
      stem,
      f.id.slice(stem.length),
      t.building,
      t['building:levels'],
      t['roof:shape'],
      t.house,
      t['addr:city'],
      t['addr:street'],
      t['addr:housenumber'],
      t['building:material'],
      t['roof:material']
    );
  }
  const data = new Float64Array(values);
  return { rest, data, attributes, weight: data.byteLength + attributes.length * 10 + rest.length * 740 + 384 };
}

// Bound estimated retained bytes as well as block count. A block of sheds and
// a long terrace have very different costs. The full-detail LRU is separate.
export class DisplayCache extends LRU {
  constructor(scale) {
    super(Math.ceil(30000 * scale));
    this.bytes = 0;
    this.max = Math.round(144 * 1024 * 1024 * scale);
  }
  clear() {
    super.clear();
    this.bytes = 0;
  }
  read(block, town, corridors, w) {
    let value = this.map.get(block.id);
    if (value) this.map.delete(block.id);
    else {
      value = compactBlock(block, town, corridors, w);
      this.bytes += value.weight;
    }
    this.map.set(block.id, value);
    return value;
  }
  trim() {
    // Evict after scanning, so an oversize window cannot evict every block
    // it is about to reuse just because the scan starts at the same edge.
    while (this.map.size > 1 && (this.bytes > this.max || this.map.size > this.cap)) {
      const id = this.map.keys().next().value;
      this.bytes -= this.map.get(id).weight;
      this.map.delete(id);
    }
  }
}
function packBlocks(blocks, b) {
  let numbers = 0,
    fields = 0;
  for (const block of blocks) {
    numbers += block.data.length;
    fields += block.attributes.length;
  }
  if (!fields) return null;
  const strings = [undefined],
    dictionary = new Map([[undefined, 0]]);
  const data = new Float64Array(numbers),
    props = new Uint32Array(fields);
  let cursor = 0,
    pos = 0;
  for (const block of blocks) {
    const { data: d, attributes: attr } = block;
    for (let i = 0, k = 0; i < d.length; i += d[i], k += ATTRS) {
      if (d[i + 3] < b[0] || d[i + 4] < b[1] || d[i + 1] > b[2] || d[i + 2] > b[3]) continue;
      const end = i + d[i];
      for (let n = i; n < end; n++) data[cursor++] = d[n];
      for (let j = k; j < k + ATTRS; j++) {
        const s = attr[j];
        let id = dictionary.get(s);
        if (id === undefined) {
          id = strings.length;
          dictionary.set(s, id);
          strings.push(s);
        }
        props[pos++] = id;
      }
    }
  }
  return { data: data.subarray(0, cursor), props: props.subarray(0, pos), strings, count: pos / ATTRS };
}
function restoreBuilding(batch, i, k) {
  const { data: d, props, strings } = batch,
    field = n => strings[props[k + n]],
    ps = [];
  for (let j = i + 5; j < i + d[i]; j += 2) ps.push([d[j], d[j + 1]]);
  const tags = { building: field(2), 'building:levels': field(3), 'roof:shape': field(4) };
  if (field(9)) tags['building:material'] = field(9);
  if (field(10)) tags['roof:material'] = field(10);
  if (field(5)) tags.house = field(5);
  if (field(7)) {
    tags['addr:street'] = field(7);
    tags['addr:housenumber'] = field(8);
    tags['addr:city'] = field(6);
  }
  return polygon(field(0) + field(1), ps, tags);
}
export function* visibleBuildings(batch, b = null) {
  if (!batch) return;
  const { data: d } = batch;
  for (let i = 0, k = 0; i < d.length; i += d[i], k += ATTRS) {
    if (b && (d[i + 3] < b[0] || d[i + 4] < b[1] || d[i + 1] > b[2] || d[i + 2] > b[3])) continue;
    yield restoreBuilding(batch, i, k);
  }
}
export function buildingAt(batch, p) {
  for (const f of visibleBuildings(batch, [...p, ...p])) if (contains(p, f.p)) return f;
  return null;
}
export function* streetMatches(batch, test) {
  if (!batch) return;
  const { data: d, props, strings } = batch;
  for (let i = 0, k = 0; i < d.length; i += d[i], k += ATTRS) {
    const street = strings[props[k + 7]];
    if (street && test(strings[props[k + 8]] + ' ' + street)) yield restoreBuilding(batch, i, k);
  }
}
export function displayQuery(w, b, z) {
  const blocks = z >= 14 && z < 16 ? [] : null;
  const junctionRoads = z >= 10 && z < 12 ? new Set() : null;
  let fs;
  try {
    fs = w.query(b, z, { display: true, compact: blocks, junctionRoads });
  } finally {
    if (blocks) w.displayBlocks.trim();
  }
  if (z < 12) {
    const tolerance = (100000 / 2 ** z) * 0.42;
    fs = fs.map(f => {
      if (f.kind !== 'line' || f.p.length < 5) return f;
      // An interior bend may be a side street's exact point of attachment.
      if (f.tags.boundary || junctionRoads?.has(f.source || f.id)) return f;
      const p = simplify(f.p, tolerance);
      return p.length >= 2 ? { ...f, p } : f;
    });
  }
  return { fs, houses: blocks ? packBlocks(blocks, b) : null };
}
export function displayRelief(w, b, z) {
  return terrainRaster(w, b, z, seaMask(w, Math.floor(z)));
}
export function displayTransfer(view) {
  const transfer = [];
  if (view?.relief) transfer.push(view.relief.data.buffer);
  if (view?.houses) transfer.push(view.houses.data.buffer, view.houses.props.buffer);
  return transfer;
}
