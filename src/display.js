import { contains, polygon, LRU, simplify, bounds } from './math.js';
import { seaMask } from './terrain.js';
import { terrainRaster } from './relief.js';
import { blockCacheKey, develop } from './blocks.js';

// At neighbourhood zoom most visible features are ordinary buildings. They
// all use one paint style, and only a click or a search needs their tags.
// Keep a compact copy of each block and transfer fresh viewport buffers.
// Float64 coordinates preserve the original geometry even far from the origin.
const ATTRS = 15;
const lotKeys = new Set([
  'building',
  'building:levels',
  'roof:shape',
  'house',
  'addr:city',
  'addr:street',
  'addr:housenumber',
  'building:material',
  'roof:material',
  'roof:height',
  'elsewhere:fabric',
  'elsewhere:dwelling',
  'elsewhere:district'
]);
function compactBlock(block, town, corridors, w) {
  const values = [],
    attributes = [];
  const stem = block.id + '/lot';
  function lot(suffix, ring, t) {
    for (const k in t) if (!lotKeys.has(k)) return false;
    const b = bounds(ring);
    values.push(5 + ring.length * 2, b[0], b[1], b[2], b[3]);
    for (const p of ring) values.push(p[0], p[1]);
    attributes.push(
      stem,
      suffix,
      t.building,
      t['building:levels'],
      t['roof:shape'],
      t.house,
      t['addr:city'],
      t['addr:street'],
      t['addr:housenumber'],
      t['building:material'],
      t['roof:material'],
      t['roof:height'],
      t['elsewhere:fabric'],
      t['elsewhere:dwelling'],
      t['elsewhere:district']
    );
    return true;
  }
  const rest = develop(block, town, corridors, 15, w, lot);
  const data = new Float64Array(values);
  return { rest, data, attributes, weight: data.byteLength + attributes.length * 4 + rest.length * 740 + 384 };
}

// Bound estimated retained bytes as well as block count. A block of sheds and
// a long terrace have very different costs. The full-detail LRU is separate.
export class DisplayCache extends LRU {
  constructor(scale) {
    super(Math.ceil(30000 * scale));
    this.dictionary = new Map();
    this.clear();
    this.max = Math.round(144 * 1024 * 1024 * scale);
  }
  clear() {
    super.clear();
    this.dictionary.clear();
    this.slots = [null];
    this.free = 0;
    this.bytes = 0;
  }
  read(block, town, corridors, w) {
    const key = blockCacheKey(block, town, corridors);
    let value = this.map.get(key);
    if (value) this.map.delete(key);
    else {
      value = compactBlock(block, town, corridors, w);
      this.bytes += value.weight;
      // Store each field once across the resident blocks. Zero means absent.
      // Empty slots link to the next free index, never to an evicted string.
      const fields = value.attributes;
      if (fields.length) value.attributes = new Uint32Array(fields.length);
      for (let i = 0; i < fields.length; i++) {
        const s = fields[i];
        if (s === undefined) continue;
        let item = this.dictionary.get(s);
        if (!item) {
          const index = this.free || this.slots.length;
          if (this.free) this.free = this.slots[index];
          const bytes = 128 + (typeof s === 'string' ? 2 * s.length : 0);
          item = { index, value: s, refs: 0, bytes };
          this.slots[index] = item;
          this.dictionary.set(s, item);
          this.bytes += bytes;
        }
        item.refs++;
        value.attributes[i] = item.index;
      }
    }
    this.map.set(key, value);
    return value;
  }
  trim() {
    // Evict after scanning, so an oversize window cannot evict every block
    // it is about to reuse just because the scan starts at the same edge.
    while (this.map.size > 1 && (this.bytes > this.max || this.map.size > this.cap)) {
      const id = this.map.keys().next().value;
      const block = this.map.get(id);
      this.bytes -= block.weight;
      for (const index of block.attributes) {
        if (!index) continue;
        const item = this.slots[index];
        if (--item.refs === 0) {
          this.dictionary.delete(item.value);
          this.slots[index] = this.free;
          this.free = index;
          this.bytes -= item.bytes;
        }
      }
      this.map.delete(id);
    }
    // A single oversize export must not leave a large, mostly vacant table
    // attached to every future viewport. Only resident blocks need remapping.
    if (this.slots.length > 4096 && this.slots.length > 4 * this.dictionary.size) {
      const slots = [null];
      for (const item of this.dictionary.values()) {
        item.index = slots.length;
        slots.push(item);
      }
      for (const { attributes } of this.map.values()) {
        for (let i = 0; i < attributes.length; i++) {
          if (attributes[i]) attributes[i] = this.slots[attributes[i]].index;
        }
      }
      this.slots = slots;
      this.free = 0;
    }
  }
}
function packBlocks(blocks, b, slots) {
  let numbers = 0,
    fields = 0;
  for (const block of blocks) {
    numbers += block.data.length;
    fields += block.attributes.length;
  }
  if (!fields) return null;
  const strings = [undefined],
    lookup = new Uint32Array(slots.length);
  // Assign viewport IDs in visible order, even after cropping or eviction.
  // Store ID + 1 so zero is unseen and the first string remains undefined.
  lookup[0] = 1;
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
        const key = attr[j];
        const id = lookup[key] || (lookup[key] = strings.push(slots[key].value));
        props[pos++] = id - 1;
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
  if (field(11)) tags['roof:height'] = field(11);
  if (field(12)) tags['elsewhere:fabric'] = field(12);
  if (field(13)) tags['elsewhere:dwelling'] = field(13);
  if (field(14)) tags['elsewhere:district'] = field(14);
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
  let fs,
    houses = null;
  try {
    fs = w.query(b, z, { display: true, compact: blocks, junctionRoads });
    // Materialise the packet before trim can release field IDs.
    if (blocks) houses = packBlocks(blocks, b, w.displayBlocks.slots);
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
  return { fs, houses };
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
