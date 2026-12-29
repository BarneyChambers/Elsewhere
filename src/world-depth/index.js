import { GENERATOR_ID } from '../revision.js';
import { admitSeed } from './admit.js';
import { buildRoleIndex, resolveRole } from './resolve.js';
import { draw01, rankCandidates } from './random.js';

export { draw01, rankCandidates };

// Version 1 register expansion retained for compatibility.
const floor = [
  21,5,22,9,39,20,7,342,35,127,227,25,40,10,130,202,31,100,42,39,
  2,33,45,3,17,40,13,501,15,20,5,112,7,125,456,34,27,45,6,311,
  45,99,8,33,7,35,31,23,4,15,1128,412,24,12,18,36,36,24,24,24,
  24,24,24,36,36,36,30,24,24,24,61,307,9,6,42,126,57,14,19,25,
  14,2,281,12,26,621,15,17,71,24,4,74,130,17,11,10,24,5,56,17,
  17,18,11,122,103,72,23,14,146,5,274,14,17,10,75,24,34,35,255,9,
  5,480,8,129,11,41,5,15,15,5,6,28,8,18,42,20,12,2,15,14
];
const episodeSizes = [
  1,3,1,1,6,13,1,3,2,1,4,1,4,7,4,2,3,6,13,16,5,1,17,5,9,6,1,4,4,1,3,4,
  2,1,4,4,3,2,2,4,3,1,2,3,1,4,5,4,4,3,3,2,2,10,3,9,5,3,4,4,4,3,2,2,
  3,2,2,6,2,3,3,1,1,2,11,4,4,8,3,10,4,3,15,8,3,4,5,1,3,5,3,8,3,5,3,1,
  3,2,2,1,1,1,1,2,1,1,3,2,4,6,3,8,9,1,1,1,1,6,1,5,6,4,8,5,2,3,3,2,3
];

function fail(code, field, role) {
  const error = Error(code);
  error.code = code;
  error.field = field;
  if (role !== undefined) error.role = role;
  throw error;
}

function own(value, key) {
  return value !== null && typeof value === 'object'
    ? Object.getOwnPropertyDescriptor(value, key)?.value : undefined;
}

function freeze(value) {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

const text = value => typeof value === 'string' && value.trim().length > 0;
const ascending = (a, b) => a < b ? -1 : a > b ? 1 : 0;
const digits = (n, width) => String(n).padStart(width, '0');
const unit = (group, n) => 'T' + digits(group, 3) + '-' + digits(n, 4);
function series(count, issue) {
  for (let n = 1; n <= count; n++) issue(n);
}

function catalogue() {
  const names = ['U028', 'U100', 'U129', 'U157', 'U229'];
  const aliasOf = Object.create(null), belongsTo = Object.create(null);
  for (const [prefix, width, count] of [
    ['DS', 2, 28], ['F', 3, 664], ['cast.', 2, 10], ['contact.', 2, 20], ['mission.', 2, 35]
  ]) series(count, n => names.push(prefix + digits(n, width)));
  floor.forEach((count, i) => series(count, n => names.push(unit(i + 1, n))));
  for (const [prefix, width, group] of [
    ['DV', 2, 44], ['EV', 3, 124], ['EVP', 3, 28], ['R', 2, 26], ['TR', 2, 27], ['W', 3, 119]
  ]) {
    series(floor[group - 1], n => {
      const role = prefix + digits(n, width);
      names.push(role);
      aliasOf[role] = unit(group, n);
    });
  }
  for (const [mirror, group, offset] of [
    [10, 11, 0], [83, 86, 0], [117, 119, 114], [118, 119, 61], [125, 44, 5],
    [126, 71, 0], [133, 1, 0], [137, 112, 1], [138, 28, 265]
  ]) series(floor[mirror - 1], n => { aliasOf[unit(mirror, n)] = unit(group, n + offset); });
  let ordinal = 0;
  for (let group = 53; group <= 70; group++) {
    series(floor[group - 1], n => { aliasOf[unit(122, ++ordinal)] = unit(group, n); });
  }
  series(15, n => { aliasOf[unit(128, n)] = unit(52 + n, 1); });
  for (const [group, parent] of [[19, 140], [23, 139], [42, 44], [135, 29]]) {
    series(floor[group - 1], n => { belongsTo[unit(group, n)] = unit(parent, Math.ceil(n / 3)); });
  }
  for (const [group, parent, modulus] of [[32, 123, 8], [134, 14, 10]]) {
    series(floor[group - 1], n => { belongsTo[unit(group, n)] = unit(parent, 1 + (n - 1) % modulus); });
  }
  series(8, n => { belongsTo[unit(43, n)] = unit(44, n === 1 ? 14 : n + 5); });
  function children(group, parent, start, counts) {
    let n = 0;
    counts.forEach((count, i) => series(count, () => { belongsTo[unit(group, ++n)] = unit(parent, start + i); }));
    if (n !== floor[group - 1]) fail('invalid_catalogue', 'belongsTo');
  }
  children(28, 124, 1, episodeSizes);
  children(41, 44, 7, [6, 6, 6, 6, 7, 7, 7]);
  const roles = names.sort();
  if (roles.length !== 11597 || roles.some((role, i) => role === roles[i - 1]) ||
      Object.keys(aliasOf).length !== 2017 || Object.keys(belongsTo).length !== 912) {
    fail('invalid_catalogue', 'roles');
  }
  return freeze({ version: 1, roles, aliasOf, belongsTo });
}

const required = catalogue();
const baseline = Object.create(null);
for (const role of required.roles) baseline[role] = true;
Object.freeze(baseline);

export function roleRequirements() {
  return required;
}

// The case data marks individual unit ordinals for manual coverage. Keep
// this membership distinct from alias identity and parent relationship.
// Each family stores flat [first ordinal, run length] pairs. Missing families
// have no manual units. The source is A/data/units.json, field manual.
const manualUnits = freeze({
  T001: [2,1,4,3,9,3,15,1,19,2],
  T002: [1,5],
  T003: [1,22],
  T004: [1,9],
  T005: [1,39],
  T006: [1,20],
  T007: [1,7],
  T008: [4,1,16,1,21,1,35,1,38,1,51,1,60,1,62,1,91,1,96,1,117,1,134,1,141,1,151,1,159,1,161,1,168,1,188,1,192,1,196,1,199,2,205,1,212,1,214,1,224,1,261,1,271,2,274,1,280,1,310,1,314,1,333,1,336,1],
  T009: [1,35],
  T010: [1,127],
  T011: [4,1,12,1,21,1,31,1,35,1,40,1,48,1,63,1,75,1,91,1,94,1,102,1,109,2,122,1,128,1,157,1,178,1,190,1,217,3,221,1],
  T012: [1,25],
  T013: [1,40],
  T014: [1,10],
  T015: [1,130],
  T016: [1,202],
  T017: [1,31],
  T018: [1,100],
  T019: [1,42],
  T020: [1,39],
  T021: [1,2],
  T022: [1,33],
  T023: [1,45],
  T024: [1,3],
  T025: [1,17],
  T026: [1,40],
  T027: [1,13],
  T028: [1,2,5,3,13,2,26,2,30,1,32,2,37,2,42,1,46,1,49,1,53,1,55,1,58,1,64,1,77,1,81,1,93,1,98,2,103,1,106,1,111,2,116,1,121,1,127,1,130,2,136,2,141,1,145,2,149,1,153,1,155,2,160,1,164,4,169,1,171,1,175,1,178,2,181,1,184,2,189,1,194,1,198,1,200,4,205,1,208,1,210,1,212,1,222,1,225,1,234,1,239,1,242,1,246,1,249,3,254,2,257,1,259,1,261,2,264,1,266,4,273,4,278,3,282,3,286,1,288,1,297,1,301,1,305,1,313,1,316,1,322,1,326,1,330,1,333,1,335,1,348,1,356,1,359,1,363,1,368,2,372,2,377,1,380,1,388,1,391,2,396,1,399,2,403,1,405,1,407,5,413,6,420,1,424,1,429,2,432,2,441,1,444,1,450,6,460,2,465,2,472,2,476,1,484,1,489,3,494,1,497,3],
  T029: [1,15],
  T030: [1,20],
  T031: [1,5],
  T032: [20,2,23,1,41,1,45,1,57,2,72,1,79,2,107,1,110,1],
  T033: [1,7],
  T034: [4,1,14,1,24,1,33,1,43,1,45,2,67,1,80,1,98,1,103,1,105,1,113,1],
  T035: [23,1,25,1,30,1,37,1,49,1,56,1,75,1,79,1,102,2,106,1,110,1,118,1,140,1,147,2,155,1,174,1,183,1,206,1,209,2,250,1,256,1,261,1,266,1,272,1,280,1,287,1,290,1,307,1,310,1,325,1,333,1,340,1,342,1,354,2,368,1,392,1,394,1,397,1,428,2,436,1,452,1],
  T036: [1,34],
  T037: [1,27],
  T038: [1,45],
  T039: [1,6],
  T040: [1,1,5,1,23,1,32,1,40,1,58,1,66,3,76,1,83,1,91,1,113,1,118,1,130,1,134,1,151,1,156,1,159,1,190,1,193,1,200,1,215,1,226,1,252,1,267,1,280,1,284,1,293,1,295,1,300,1,307,1],
  T041: [1,45],
  T042: [1,99],
  T043: [1,8],
  T044: [1,33],
  T045: [1,7],
  T046: [1,35],
  T047: [1,31],
  T048: [1,23],
  T049: [1,4],
  T050: [1,15],
  T051: [15,1,22,1,32,1,52,1,57,1,68,1,92,1,97,1,102,1,109,1,138,1,145,1,157,1,164,1,168,1,204,1,209,1,218,1,222,1,242,1,261,1,265,1,271,1,280,1,289,1,296,1,331,1,340,1,346,1,370,1,403,1,415,1,417,1,423,1,447,1,452,1,483,1,495,1,513,5,544,1,558,2,574,1,579,1,586,1,595,1,613,1,637,2,641,1,652,1,660,1,663,1,669,1,679,1,693,1,705,1,712,1,714,2,727,1,740,2,751,1,760,1,776,1,789,1,802,1,809,1,813,2,821,1,827,2,841,1,847,1,853,1,862,1,888,1,892,1,907,1,914,2,942,1,950,1,953,2,961,1,978,1,987,1,990,1,994,1,997,1,999,1,1011,1,1013,1,1025,2,1029,1,1058,2,1067,1,1091,1,1095,1,1110,2,1113,1,1119,1,1126,1],
  T052: [11,1,13,1,16,1,19,1,28,1,45,1,61,1,63,4,69,2,98,1,106,1,119,1,127,2,142,1,150,1,152,1,156,1,161,1,165,1,171,1,181,1,186,1,207,1,217,2,228,1,256,1,267,1,273,1,282,1,284,1,292,1,300,1,346,1,368,1,385,1,401,1],
  T053: [1,24],
  T054: [1,12],
  T055: [1,18],
  T056: [1,36],
  T057: [1,36],
  T058: [1,24],
  T059: [1,24],
  T060: [1,24],
  T061: [1,24],
  T062: [1,24],
  T063: [1,24],
  T064: [1,36],
  T065: [1,36],
  T066: [1,36],
  T067: [1,30],
  T068: [1,24],
  T069: [1,24],
  T070: [1,24],
  T071: [1,61],
  T072: [1,1,5,2,11,1,16,1,21,1,26,1,31,1,36,1,38,2,41,1,46,1,51,1,56,1,61,1,66,1,71,1,76,1,79,1,81,1,86,1,90,3,96,1,101,1,106,1,111,1,116,1,121,1,123,2,126,1,131,1,135,2,141,1,146,1,151,1,156,1,161,1,166,1,171,1,176,1,181,2,186,1,191,1,196,1,199,1,201,1,203,2,206,1,211,2,215,2,221,1,226,1,231,1,236,1,240,2,246,1,251,1,256,1,261,1,266,2,271,1,276,1,281,1,286,1,291,1,296,2,300,2,306,1],
  T073: [1,9],
  T074: [1,6],
  T075: [2,4,14,1,16,1,22,1,27,1,31,2],
  T076: [6,1,13,1,40,1,45,1,52,1,55,1,66,1,80,2,86,1,94,1,105,1,119,1],
  T077: [1,1,13,4,20,1,26,1,34,2,49,1],
  T078: [1,14],
  T079: [1,19],
  T080: [1,25],
  T081: [1,14],
  T082: [1,2],
  T083: [1,12,33,1,39,1,65,2,69,1,77,1,81,1,89,2,93,1,99,1,109,1,114,1,142,1,147,1,152,2,162,2,170,1,191,1,193,1,205,1,211,1,218,1,221,1,236,1,251,1],
  T084: [1,12],
  T085: [1,26],
  T086: [10,1,39,1,46,1,82,1,96,1,99,1,110,1,113,1,121,1,123,1,128,1,130,2,133,1,137,1,139,1,156,1,183,1,194,1,228,1,238,1,240,1,243,1,247,1,257,1,266,1,269,1,279,1,286,1,313,1,315,1,318,2,323,1,327,1,338,1,351,1,357,1,378,1,388,1,432,1,436,1,444,1,468,1,472,1,476,1,484,1,492,1,512,1,515,1,517,1,522,1,532,1,540,1,543,1,545,1,547,1,563,1,573,1,579,1,601,1,608,1,610,1],
  T087: [1,15],
  T088: [1,17],
  T089: [4,2,7,1,14,1,18,1,27,1,32,1,36,1,46,1,62,1],
  T090: [1,24],
  T091: [1,4],
  T092: [6,1,9,1,22,1,27,1,33,1,54,1,58,1,62,1,72,2],
  T093: [5,1,23,1,30,1,46,3,76,1,86,1,90,1,100,1,103,1,111,1,125,1],
  T094: [1,1,4,5,11,2,15,1,17,1],
  T095: [1,1,3,9],
  T096: [1,10],
  T097: [1,4,6,1,12,1,16,1,18,1,20,1,22,1],
  T098: [1,5],
  T099: [5,2,15,1,32,1,38,1,40,4,46,1],
  T100: [4,2,7,2,11,5,17,1],
  T101: [1,2,6,4,11,3,15,1],
  T102: [2,3,6,1,9,1,12,2,15,1,17,2],
  T103: [1,2,4,8],
  T104: [5,1,8,1,10,1,22,1,27,1,51,1,53,1,80,1,83,1,92,1,97,1,111,1,117,1],
  T105: [10,1,19,1,21,1,28,1,33,1,36,1,40,1,58,1,64,1,69,1,73,1],
  T106: [4,1,15,1,25,1,39,1,48,1,54,1,57,1,62,1,68,1,71,1],
  T107: [3,1,5,1,7,1,9,1,11,2,14,2,17,1,23,1],
  T108: [1,2,4,1,6,5,12,2],
  T109: [15,1,27,1,30,1,33,1,36,1,53,1,67,1,75,2,105,1,111,1,119,1,123,1,139,1,143,1],
  T110: [1,5],
  T111: [1,274],
  T112: [1,14],
  T113: [1,2,4,2,8,2,11,2,14,1,16,1],
  T114: [1,10],
  T115: [1,75],
  T116: [1,2,8,1,13,2,16,2,19,1,22,1,24,1],
  T117: [1,34],
  T118: [1,35],
  T119: [1,255],
  T120: [1,9],
  T121: [1,5],
  T122: [1,480],
  T123: [1,8],
  T124: [1,129],
  T125: [1,11],
  T126: [1,41],
  T127: [1,5],
  T128: [1,15],
  T129: [1,15],
  T130: [1,5],
  T131: [1,6],
  T132: [1,28],
  T133: [1,8],
  T134: [1,18],
  T135: [1,42],
  T136: [1,20],
  T137: [1,12],
  T138: [1,2],
  T139: [1,15],
  T140: [1,14]
});
let register;

// Preserve the public expanded roleRequirements() API. This lossless view
// also exposes the core roles and original family minima for direct checks.
export function worldRequirements() {
  if (register) return register;
  const targets = Object.create(null), manual = [];
  const units = new Set();
  floor.forEach((count, i) => {
    const family = 'T' + digits(i + 1, 3);
    targets[family] = count;
    series(count, n => units.add(unit(i + 1, n)));
    const runs = manualUnits[family] ?? [];
    let previous = 0;
    for (let j = 0; j < runs.length; j += 2) {
      const first = runs[j], length = runs[j + 1];
      if (!Number.isInteger(first) || !Number.isInteger(length) || length < 1 ||
          first <= previous || first + length - 1 > count) fail('invalid_catalogue', 'manual');
      series(length, n => manual.push(unit(i + 1, first + n - 1)));
      previous = first + length - 1;
    }
  });
  const { version, aliasOf, belongsTo } = required;
  const roles = required.roles.filter(name => !units.has(name) && !Object.hasOwn(aliasOf, name));
  if (manual.length !== 4741 || roles.length !== 762 || units.size !== 9864 ||
      manual.some(name => !baseline[name]) || Object.keys(manualUnits).some(id => !targets[id])) {
    fail('invalid_catalogue', 'manual');
  }
  register = freeze({ version, roles, targets, aliasOf, belongsTo, manual });
  return register;
}

function field(row, key, role) {
  const value = own(row, key);
  if (!text(value)) fail('invalid_binding', key, role);
  return value;
}

function strings(values, key, role) {
  if (!Array.isArray(values)) fail('invalid_binding', key, role);
  const list = [];
  for (let i = 0; i < values.length; i++) {
    const value = own(values, i);
    if (!text(value)) fail('invalid_binding', key, role);
    list.push(value);
  }
  list.sort();
  for (let i = 1; i < list.length; i++) {
    if (list[i] === list[i - 1]) fail('duplicate_binding', key, role);
  }
  return list;
}

function point(value, key, role) {
  if (!Array.isArray(value) || value.length !== 3) fail('invalid_position', key, role);
  const result = [];
  for (let i = 0; i < 3; i++) {
    const n = own(value, i);
    if (!Number.isFinite(n)) fail('invalid_position', key, role);
    result.push(n === 0 ? 0 : n);
  }
  return result;
}

// Each start must reach every declared return along directed edges.
function checkReturns(graph, returns, siteOrder) {
  for (const site of siteOrder) {
    if (!graph[site].length) fail('missing_link', 'returnId', site);
  }
  for (const site of siteOrder) {
    const pending = returns[site];
    let remaining = Object.keys(pending).length;
    const visited = Object.create(null);
    const queue = [site];
    visited[site] = true;
    for (let i = 0; i < queue.length && remaining; i++) {
      const current = queue[i];
      if (Object.hasOwn(pending, current)) remaining--;
      for (const next of graph[current]) {
        if (visited[next]) continue;
        visited[next] = true;
        queue.push(next);
      }
    }
    if (remaining) fail('missing_link', 'returnId', site);
  }
}

function transport(rows, returns, siteOrder) {
  if (!Array.isArray(rows) || rows.length === 0) fail('missing_link', 'links');
  const links = [], ids = Object.create(null), graph = Object.create(null);
  for (const site of siteOrder) graph[site] = [];
  for (let i = 0; i < rows.length; i++) {
    const row = own(rows, i);
    const id = field(row, 'id');
    const from = own(row, 'from'), to = own(row, 'to');
    if (!text(from) || !text(to)) fail('invalid_link', 'links');
    const mode = field(row, 'mode'), metres = own(row, 'metres'), seconds = own(row, 'seconds');
    const bidirectional = own(row, 'bidirectional');
    if (ids[id]) fail('duplicate_link', 'links.id');
    if (!Object.hasOwn(graph, from) || !Object.hasOwn(graph, to)) fail('unresolved_endpoint', 'links');
    if (!Number.isFinite(metres) || metres < 0 || !Number.isFinite(seconds) || seconds < 0 ||
        typeof bidirectional !== 'boolean') fail('invalid_link', 'links');
    ids[id] = true;
    graph[from].push(to);
    if (bidirectional) graph[to].push(from);
    links.push({ id, from, to, mode, metres: metres === 0 ? 0 : metres,
      seconds: seconds === 0 ? 0 : seconds, bidirectional });
  }
  checkReturns(graph, returns, siteOrder);
  return links.sort((a, b) => ascending(a.id, b.id));
}

function addReturn(returns, siteOrder, siteId, returnId) {
  if (!Object.hasOwn(returns, siteId)) {
    returns[siteId] = Object.create(null);
    siteOrder.push(siteId);
  }
  returns[siteId][returnId] = true;
}

// The same directed validation is available before a provider publishes its manifest.
export function validateTransport(links, requirements) {
  if (!Array.isArray(requirements) || !requirements.length) fail('invalid_manifest', 'requirements');
  const returns = Object.create(null), siteOrder = [];
  for (let i = 0; i < requirements.length; i++) {
    const row = own(requirements, i);
    addReturn(returns, siteOrder, field(row, 'siteId'), field(row, 'returnId'));
  }
  for (const site of siteOrder) {
    for (const target of Object.keys(returns[site])) {
      if (!Object.hasOwn(returns, target)) fail('unresolved_endpoint', 'returnId', site);
    }
  }
  return freeze(transport(links, returns, siteOrder));
}

function checkedChoice(row, seed, role, siteId) {
  const proof = own(row, 'proof');
  const considered = strings(own(proof, 'considered'), 'considered', role);
  const rejected = strings(own(proof, 'rejected'), 'rejected', role);
  const unavailable = Object.create(null);
  for (const id of rejected) unavailable[id] = true;
  if (rejected.some(id => !considered.includes(id))) fail('invalid_candidate', 'rejected', role);
  const eligible = considered.filter(site => !unavailable[site]);
  const ranked = rankCandidates(seed, 'world.placement', role, eligible);
  if (!ranked.length) fail('unresolved_placement', 'considered', role);
  if (ranked[0] !== siteId) fail('invalid_choice', 'siteId', role);
  const repair = own(proof, 'repair');
  if (repair != null && !text(repair)) fail('invalid_choice', 'repair', role);
  return {
    source: field(proof, 'source', role), considered, rejected, choice: siteId, repair: repair ?? null,
    arrival: field(proof, 'arrival', role), use: field(proof, 'use', role), departure: field(proof, 'departure', role)
  };
}

// Providers own geometry and witness records. Copy all published data.
export function compileWorld(world) {
  const seed = admitSeed(own(world, 'seed'));
  if (own(world, 'generatorId') !== GENERATOR_ID) fail('world_mismatch', 'generatorId');
  const key = JSON.stringify([GENERATOR_ID, seed, 'world', 1]);
  const manifest = own(world, 'manifest');
  if (manifest === undefined) fail('missing_required_role', 'manifest', required.roles[0]);
  const index = Object.assign(Object.create(null), buildRoleIndex({ planKey: key, schema: 1, manifest }, { seed }));
  const extra = Object.hasOwn(world, 'requiredRoles')
    ? strings(own(world, 'requiredRoles'), 'requiredRoles') : [];
  for (const role of [...required.roles, ...extra]) {
    const original = index[role];
    if (!original) fail('missing_required_role', 'role', role);
    const expected = required.aliasOf[role] ?? (baseline[role] ? role : original.role);
    if (original.role !== expected) fail('identity_mismatch', 'aliasOf', role);
  }
  const names = Object.keys(index).sort();
  const sources = Object.create(null);
  for (let i = 0; i < manifest.length; i++) {
    const row = own(manifest, i);
    sources[own(row, 'role')] = row;
  }
  const bindings = Object.create(null), records = Object.create(null);
  const placements = [], siteOrder = [], returns = Object.create(null), occupied = Object.create(null);
  const roots = [], children = [];
  for (const role of names) {
    if (index[role].role !== role) continue;
    if (Object.hasOwn(required.belongsTo, role)) children.push(role);
    else roots.push(role);
  }
  for (const role of roots.concat(children)) {
    const identity = index[role], row = sources[role];
    const { entity: id, level, slot, source } = identity;
    if (id !== JSON.stringify([key, 'entity', role, slot])) fail('identity_mismatch', 'entity', role);
    const at = point(identity.position, 'position', role);
    const siteId = field(row, 'siteId', role);
    const binding = {
      role, id, siteId, level, slot, at,
      districtId: field(row, 'districtId', role), countyId: field(row, 'countyId', role),
      returnId: field(row, 'returnId', role), label: field(row, 'label', role),
      tags: strings(own(row, 'tags'), 'tags', role), access: strings(own(row, 'access'), 'access', role)
    };
    if (source !== undefined) binding.source = source;
    const parent = required.belongsTo[role];
    if (parent) {
      if (!bindings[parent] || own(row, 'parentId') !== bindings[parent].id) fail('identity_mismatch', 'parentId', role);
      binding.parentId = bindings[parent].id;
    } else if (Object.hasOwn(row, 'parentId')) fail('unexpected_parent', 'parentId', role);
    const placement = own(row, 'placement');
    const instance = field(placement, 'instance', role);
    if (occupied[instance]) fail('duplicate_placement', 'instance', role);
    occupied[instance] = true;
    const occupancy = field(placement, 'occupancy', role);
    const pose = point(own(placement, 'pose'), 'pose', role);
    placements.push({ role, id, siteId, instance, occupancy, pose });
    records[role] = checkedChoice(row, seed, role, siteId);
    bindings[role] = binding;
    addReturn(returns, siteOrder, siteId, binding.returnId);
  }
  for (const role of names) {
    const target = index[role].role;
    const base = bindings[target];
    if (!Object.hasOwn(returns, base.returnId)) fail('unresolved_endpoint', 'returnId', role);
    if (role === target) continue;
    bindings[role] = { ...base, role, aliasOf: target };
    records[role] = { aliasOf: target, source: records[target].source };
  }
  const links = transport(own(world, 'links'), returns, siteOrder);
  const mandatory = required.roles.concat(extra.filter(role => !baseline[role])).sort();
  const proof = { required: mandatory, records, canonicalCount: placements.length,
    aliasCount: names.length - placements.length, parentCount: Object.keys(required.belongsTo).length };
  return freeze({ key, seed, version: 1, bindings, links, placements, proof });
}

export function planReceipt(plan, role) {
  const entry = resolveRole(plan, role);
  const { key, seed, version, proof } = plan;
  return freeze({ key, seed, version, entry, required: proof.required.length,
    canonical: proof.canonicalCount, aliases: proof.aliasCount, parents: proof.parentCount,
    links: plan.links.length, placements: plan.placements.length,
    progressKey: JSON.stringify([key, 'progress', role, entry.slot]) });
}
