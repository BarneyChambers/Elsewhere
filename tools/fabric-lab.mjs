// Reproduce a parcel from a numeric seed without generating a continent.
// The parcel makes the same calls to regionalHouse and designLot as develop.
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { pathToFileURL } from 'node:url';
import { add, normal, pick, polygon, rectangle, roll } from '../src/math.js';
import { regionalHouse } from '../src/architecture.js';
import { courtVoid } from '../src/courts.js';
import { recordDwelling } from '../src/dwellings.js';
import { designLot, fabricConcepts, fabricFor, joinFabric } from '../src/fabric.js';

export const readArchive = name =>
  JSON.parse(gunzipSync(readFileSync(new URL('../architecture/' + name + '.json.gz', import.meta.url))));

export function studyParcel(seed, overrides = {}) {
  const r = i => roll(seed, i + 99);
  const choose = (list, i) => pick(list, seed, i + 99);
  const climate = {
    heat: r(0), wet: r(1), wealth: r(2), craft: r(3), density: r(4), year: 1710 + 315 * r(5),
    lang: choose(['en', 'id', 'ar', 'fr', 'ja', 'hi', 'pt', 'ur', 'tr', 'es', 'bn', 'zh', 'sv', 'ru'], 6),
    slope: r(7) < 0.16, coast: r(8) < 0.18, garden: r(9) < 0.28, rural: r(10) < 0.64, historic: r(11) < 0.34,
    ...overrides.context
  };
  const use = overrides.use ?? (r(12) < 0.76 ? 'house' : choose(['apartments', 'commercial', 'retail', 'industrial', 'warehouse'], 13));
  const levels = overrides.levels ?? (use === 'house' ? (r(14) < 0.56 ? 1 : 2)
    : use === 'apartments' || use === 'commercial' ? 3 + Math.floor(r(14) * 6) : 1 + (seed & 1));
  const attached = use === 'house' && !climate.rural && climate.density > 0.63;
  const enclosed = use === 'apartments' && r(15) < 0.26;
  const w = overrides.width ?? (enclosed ? 27 : attached ? 5 : 6.2) + r(16) * (attached ? 3 : 9);
  const h = overrides.depth ?? (enclosed ? 28 : 7.4) + r(17) * 8;
  const origin = overrides.origin ?? [0, 0], u = overrides.u ?? [1, 0], v = normal(u);
  const center = add(origin, v, h / 2);
  const local = { type: choose(['rows', 'timber', 'stone', 'villas', 'courts', 'verandas'], 18) };
  const tags = { building: use, 'building:levels': String(levels),
    'building:material': choose(['wood', 'brick', 'plaster', 'stone'], 19),
    'roof:shape': choose(['gabled', 'hipped', 'pyramidal', 'half-hipped', 'flat'], 20),
    'roof:material': choose(['metal', 'slate', 'roof_tiles'], 21) };
  const envelope = rectangle(center, u, w, h);
  const holes = enclosed ? [rectangle(center, u, w * 0.38, h * 0.43).reverse()]
    : courtVoid(climate, seed, origin, u, v, w, h, attached, tags);
  const base = !holes && use === 'house' ? regionalHouse(local, seed, origin, u, v, w, h, attached, envelope) : envelope;
  const p = designLot(climate, seed, tags, origin, u, v, w, h, attached, base, holes, true);
  recordDwelling(climate, seed, tags);
  if (attached) {
    tags.house = 'terraced';
    joinFabric(tags);
  }
  const f = polygon('study/lot' + seed + '-0', p, tags, holes ? { holes } : undefined);
  return { f, seed, origin, u, w, h, context: climate, design: fabricFor(tags) };
}

// A concept request includes all narrower matches, including secondary
// parents. Resolve each filter separately. A conjunction across two branches
// is satisfied only when the same generated building carries both.
export function taxonomyIndex(ontology = readArchive('ontology')) {
  const children = new Map(ontology.concepts.map(c => [c.id, []]));
  for (const c of ontology.concepts) for (const id of c.parents) children.get(id)?.push(c.id);
  function descendants(root) {
    if (!children.has(root)) throw RangeError('Unknown Getty concept ' + root);
    const found = new Set([root]);
    for (const id of found) for (const child of children.get(id)) found.add(child);
    return found;
  }
  return { descendants };
}

export function* studyMatches(ids, { seed = 0, trials = 100000, ...options } = {}) {
  const tree = taxonomyIndex();
  const sets = ids.map(id => tree.descendants(String(id)));
  for (let i = seed; i < seed + trials; i++) {
    const parcel = studyParcel(i, options);
    const actual = fabricConcepts(parcel.design);
    if (sets.every(set => actual.some(id => set.has(id)))) yield parcel;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const ids = process.argv.slice(2);
  const result = studyMatches(ids).next().value;
  if (!result) throw Error('No compatible match in this sample. Check the coverage manifest.');
  console.log(JSON.stringify(result, null, 2));
}
