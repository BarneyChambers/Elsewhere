// Compile a reviewable graph offline. Never import this tool or the source
// catalogue in a sampling loop. Subject vocabulary is not placement evidence.
import { formationModels } from '../src/landforms.js';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const base = fileURLToPath(new URL('../', import.meta.url));
const data = name => resolve(base, 'docs/geomorphology', name);
const load = name => JSON.parse(readFileSync(data(name), 'utf8'));
const gds = load('gds.json');
const graph = load('relationships.json');
const verified = load('validation.json');
const surveyEvidence = {
  basin: [
    'closed-water',
    'closed-water',
    'geomorphology',
    'closed-water',
    'Static stages below an analytical spill. Local water balance, sediment and groundwater are proxies. No time-dependent aquifer simulation.'
  ],
  aeolian: [
    'aeolian',
    'assemblages',
    'geomorphology',
    'geomorphology',
    'Static wind flux proxy. The walking mesh samples the sand surface every two metres.'
  ],
  mass: [
    'mass-movement',
    'mass-movement',
    'geomorphology',
    'mass-movement',
    'Reconstructed cut and deposit on a surveyed slope. The local integral uses a bulking estimate. No dynamic instability forecast or time integration.'
  ],
  structure: [
    'structures',
    'structures',
    'geomorphology',
    'structures',
    'Local exposure of regional stress and inherited lithology. Displacement and erosion are analytical estimates, not measured rates.'
  ],
  vault: [
    'rock-volume',
    'vaults',
    'vaults',
    'vaults',
    'Drained rock volume with a single interval above each floor point. No active flow or continuing growth.'
  ]
};
const ranks = ['catalogued', 'modelled', 'generated', 'integrated', 'rendered', 'playable', 'validated'];
const unique = a => [...new Set(a)];
const contextual = {
  coastal: 'coastal',
  lacustrine: 'wetlands',
  fluvial: 'fluvial',
  solution: 'karst',
  eolian: 'aeolian',
  glacial: 'glacial',
  periglacial: 'glacial',
  'mass-movement': 'hillslope',
  volcanic: 'volcanic',
  structural: 'tectonic',
  slope: 'hillslope',
  erosional: 'hillslope',
  depressional: 'wetlands',
  wetlands: 'wetlands',
  water: 'fluvial',
  subaqueous: 'submarine'
};
const defaultEvidence = () => ({
  generator: null,
  atlas: null,
  renderer3d: null,
  physics: null,
  tests: [],
  examples: [],
  dependencies: []
});

function gdsPages(t) {
  return unique([
    ...(t.glossary || []),
    ...(t.elements || []),
    ...['lists', 'usage', 'excluded', 'morphometry', 'exhibits', 'variants'].flatMap(k =>
      (t[k] || []).map(r => r[0])
    )
  ]).sort((a, b) => a - b);
}

function concept(id, source) {
  const lists = source?.lists || [],
    roles = unique(lists.map(row => row[1]));
  const environments = unique(lists.map(row => row[3]).filter(Boolean));
  const groups = environments.map(e => contextual[e]);
  if (roles.some(r => r.startsWith('anthro'))) groups.push('human');
  const requirements = Object.keys(graph.requirements).filter(r => graph.requirements[r].includes(id));
  const kind = roles.length
    ? 'survey'
    : source?.morphometry || source?.elements
      ? 'descriptor'
      : source?.exhibits
        ? 'reference'
        : source
          ? 'glossary'
          : 'supplement';
  return {
    id,
    name: source?.name || id.replaceAll('-', ' '),
    kind,
    roles,
    environments,
    families: unique(groups),
    parents: [],
    subtypes: [],
    partOf: [],
    parts: [],
    associates: [],
    successors: [],
    predecessors: [],
    redirects: source?.see || [],
    source: {
      document: source ? 'USDA GDS v5' : 'Terra Omnia extension',
      pages: source ? gdsPages(source) : [],
      scope: [],
      reading: []
    },
    gds: source || null,
    processes: [],
    prerequisites: [],
    geometry: { requirements, morphology: null, scale: null },
    fidelity: 'catalogued',
    implementation: defaultEvidence(),
    limitation: 'No reviewed implementation evidence'
  };
}

function link(index, a, b, key, inverse) {
  if (!index.has(a) || !index.has(b)) throw Error('Unknown concept in ' + key + ' ' + a + ' / ' + b);
  const left = index.get(a)[key],
    right = index.get(b)[inverse];
  if (a === b) throw Error('Self link ' + a);
  if (!left.includes(b)) left.push(b);
  if (!right.includes(a)) right.push(a);
}

// These records point to existing code. Group-level tests alone do not
// warrant the final rank. Keep the physical scope and limitations visible.
function priorWork(index) {
  function record(
    ids,
    generator,
    renderer,
    tests,
    processes,
    prerequisites,
    morphology,
    scale,
    limitation,
    dependencies = []
  ) {
    for (const id of ids.split(' ')) {
      const t = index.get(id);
      if (!t) throw Error('Unknown pre-existing form ' + id);
      t.processes = processes;
      t.prerequisites = prerequisites;
      Object.assign(t.geometry, { morphology, scale });
      Object.assign(t.implementation, {
        generator: 'src/' + generator + '.js',
        atlas: 'src/world.js',
        renderer3d: renderer && 'src/' + renderer + '.js',
        tests,
        dependencies,
        inherited: true
      });
      t.limitation = limitation;
      t.fidelity = renderer ? 'rendered' : 'integrated';
    }
  }
  const pair = (src, game = src) => ['tests/' + src + '.test.js', '3D/tests/' + game + '.test.mjs'];
  record(
    'gorge slot-canyon',
    'canyons',
    'canyons',
    pair('canyons'),
    ['incision'],
    ['screened valley or narrow local cut'],
    'Long river cross sections or a confined, sinuous cleft',
    'reach',
    'Heightfield walls, no rock overhang'
  );
  record(
    'karst-tower tower-karst sinkhole swallow-hole resurgence losing-stream',
    'karst',
    'karst',
    pair('karst'),
    ['dissolution', 'stream capture'],
    ['limestone', 'downstream gradient'],
    'Steep residuals, enclosed hollows and a broken surface reach',
    'valley',
    'A flooded connection, with no player entry into the buried stream'
  );
  record(
    'karst-conduit',
    'karst',
    null,
    pair('karst'),
    ['dissolution'],
    ['limestone', 'losing stream'],
    'Buried channel axis with upstream and downstream edges',
    'reach',
    'Hydraulic route only. No accessible flooded passage'
  );
  record(
    'waterfall plunge-waterfall horsetail-waterfall tiered-waterfall curtain-waterfall drop-waterfall cascade plunge-pool',
    'falls',
    'falls',
    pair('falls'),
    ['bedrock incision', 'scour'],
    ['tributary', 'height step', 'sufficient reach'],
    'Profile-specific station drops and spreading widths with downstream pool',
    'reach',
    'No evolving undercut',
    ['knickpoint']
  );
  record(
    'knickpoint headwater-channel',
    'headwaters',
    'riverbed',
    pair('headwaters', 'fall-ground'),
    ['runoff', 'incision'],
    ['local drainage gradient'],
    'Linked upland channels and rock steps',
    'catchment',
    'Stream bed approximated between stations'
  );
  record(
    'braided-stream flood-plain oxbow-lake',
    'floodplain',
    'waterscapes',
    pair('floodplain', 'waterscapes'),
    ['overbank deposition', 'cutoff'],
    ['broad main stem'],
    'Multiple threads, low islands and isolated bend',
    'reach',
    'Selected reaches with a periodic stage'
  );
  record(
    'estuary lagoon spit tombolo tidal-flat tidal-creek',
    'tidelands',
    'waterscapes',
    pair('tidelands', 'waterscapes'),
    ['littoral transport', 'tides'],
    ['screened coast', 'marine inlet'],
    'Attached banks, lagoon and flooded strips',
    'shoreline',
    'One surveyed coastal system per world at most'
  );
  record(
    'delta distributary',
    'sediment',
    'riverbed',
    ['tests/sediment.test.js'],
    ['river deposition'],
    ['coastal outlet'],
    'Coastal lobes split by graded distributary branches',
    'shoreline',
    'No active sediment budget'
  );
  record(
    'fjord',
    'fjord',
    'fjord',
    pair('fjord'),
    ['ice erosion', 'inundation'],
    ['screened ocean margin'],
    'Drowned trough with steep shoulders',
    'valley',
    'A reserved coast with fixed ice history'
  );
  record(
    'dam reservoir',
    'hydropower',
    'hydropower',
    pair('hydropower'),
    ['impoundment'],
    ['river', 'dam site'],
    'Engineered closure and headpond',
    'reach',
    'Site-specific engineering'
  );
  record(
    'caldera caldera-lake lava-field hot-spring cirque tarn hanging-valley u-shaped-valley',
    'fire-and-ice',
    'isle-landforms',
    pair('isles'),
    ['volcanism or glacial erosion'],
    ['reserved island survey'],
    'Dedicated crater and ice-valley transects',
    'local',
    'Cinder and Rime island surveys only'
  );
}

// Terrain positions are measured on a continuous field. A bearing and
// scale describe them better than a fabricated individual survey ID.
function observedGround(index) {
  const hill = {
    ridge: 'Locally convex crest with low regional gradient and positive relative relief',
    saddle: 'Low gradient with opposite curvature signs on intersecting transects',
    spur: 'Projecting flank above its neighbours, convex across the local slope',
    footslope: 'Concave change of grade below a backslope',
    shoulder: 'Convex break of slope on the upper flank',
    backslope: 'Inclined middle slope outside the crest, foot and converging hollow',
    'valley-floor': 'Gently sloping local low between rising flanks'
  };
  const road = {
    'road-cut': 'Exposed sides of the excavated formation with rounded toe and drainage swale',
    'road-bed': 'Crowned formation tied to the surveyed longitudinal grade and road width',
    'road-embankment': 'Graded fill supporting the carriageway above natural ground',
    'engineered-slope': 'Cut and embanked batters with different runs, feathered into native ground'
  };
  for (const [id, morphology] of Object.entries({ ...hill, ...road })) {
    const t = index.get(id),
      built = !!road[id];
    t.processes = built
      ? ['mechanical grading', 'excavation', 'placement of fill']
      : ['differential weathering', 'incision', 'slope smoothing'];
    t.prerequisites = built
      ? ['surveyed surface carriageway', 'measured difference between terrain and road grade']
      : ['exposed lowland terrain', 'measured slope and curvature over a 164 m radius'];
    t.geometry = { requirements: ['surface'], morphology, scale: built ? 'road cross-section' : 'hillslope' };
    t.implementation = {
      ...defaultEvidence(),
      generator: built ? 'src/road-verge.js' : 'src/countryside.js',
      atlas: 'app/survey.js',
      renderer3d: built ? 'src/roadbed.js' : 'src/relief.js',
      physics: 'src/space.js',
      tests: ['tests/' + (built ? 'road-verge' : 'countryside') + '.test.js', '3D/tests/countryside.test.mjs']
    };
    t.limitation = built
      ? 'Graded road sections only. The soil profile does not enforce volume balance across an entire highway.'
      : 'Scale-dependent local observation, without an independent polygon or place name.';
    t.fidelity = 'rendered';
  }
}

export function registry() {
  const index = new Map(gds.terms.map(t => [t.id, concept(t.id, t)]));
  for (const [family, g] of Object.entries(graph.families)) {
    for (const id of unique([...g.scope.flat(), ...g.related])) {
      if (!index.has(id)) index.set(id, concept(id));
      const t = index.get(id);
      t.families = unique([family, ...t.families]);
      t.source.reading = unique([...t.source.reading, ...g.sources]);
      g.scope.forEach((row, i) => {
        if (row.includes(id)) t.source.scope.push([family, i + 1]);
      });
    }
  }
  for (const [root, children] of Object.entries(graph.subtypes))
    for (const child of children) link(index, root, child, 'subtypes', 'parents');
  for (const [root, children] of Object.entries(graph.parts))
    for (const child of children) link(index, root, child, 'parts', 'partOf');
  for (const group of graph.couplings)
    for (const a of group) for (const b of group) if (a !== b) link(index, a, b, 'associates', 'associates');
  for (const chain of graph.stages)
    for (let i = 1; i < chain.length; i++) link(index, chain[i - 1], chain[i], 'successors', 'predecessors');
  for (const id of Object.values(graph.requirements).flat())
    if (!index.has(id)) throw Error('Unknown geometry target ' + id);
  // A glossary item may precede its parent and grandparent by dozens of
  // pages. Resolve families to a fixed point before assigning the fallback.
  const floating = [...index.values()].filter(t => !t.families.length);
  let progress = true;
  while (progress) {
    progress = false;
    for (const t of floating) {
      const links = [...t.parents, ...t.partOf, ...t.redirects];
      const families = unique(links.flatMap(id => index.get(id)?.families || []));
      if (families.length <= t.families.length) continue;
      t.families = families;
      t.source.reading = unique(links.flatMap(id => index.get(id)?.source.reading || []));
      progress = true;
    }
  }
  for (const t of index.values()) {
    if (!t.families.length) t.families = ['reference'];
    if (!t.geometry.requirements.length && t.roles.length) t.geometry.requirements.push('surface');
  }
  priorWork(index);
  observedGround(index);
  for (const id of Object.keys(verified))
    if (!Object.hasOwn(formationModels, id)) throw Error('Orphaned validation ' + id);
  for (const model of Object.values(formationModels)) {
    const t = index.get(model.id);
    if (!t) throw Error('Unregistered survey ' + model.id);
    t.processes = model.processes;
    t.prerequisites = model.prerequisites;
    t.geometry = {
      ...t.geometry,
      morphology: model.description,
      scale: 'local',
      nominalRadii: model.dimensions.slice(0, 2),
      nominalRelief: model.dimensions[2],
      material: model.material
    };
    t.associates = unique([...t.associates, ...model.associates]);
    t.change = model.change;
    const engine = model.engine ?? model.family;
    const [generator, suite, renderer, paired, limit] = surveyEvidence[engine];
    const examples = verified[t.id];
    t.fidelity = examples ? 'validated' : 'integrated';
    t.implementation = {
      ...defaultEvidence(),
      generator: 'src/' + generator + '.js',
      atlas: 'src/form-survey.js',
      tests: ['tests/' + suite + '.test.js', ...(examples ? ['3D/tests/' + paired + '.test.mjs'] : [])],
      ...(examples && { examples, renderer3d: 'src/' + renderer + '.js', physics: 'src/space.js' })
    };
    t.limitation = limit;
  }
  for (const [id, parents, shape] of [
    ['stalactite', ['cave-chamber'], 'Roof-fed calcite pendant with narrow lower tip'],
    ['stalagmite', ['cave-chamber'], 'Floor mound tapering up beneath a drip'],
    ['cave-column', ['cave-chamber'], 'Continuous connected deposit at a fused contact'],
    ['breakdown-pile', ['collapse-chamber'], 'Asymmetric talus below a breached roof'],
    ['lava-skylight', ['lava-tube'], 'Roof loss along a cooled flow tube']
  ]) {
    const t = index.get(id),
      parent = index.get(parents[0]);
    t.processes = [id === 'breakdown-pile' || id === 'lava-skylight' ? 'roof failure' : 'drip deposition'];
    t.prerequisites = parents;
    t.geometry = { requirements: ['rock-volume'], morphology: shape, scale: 'local' };
    t.fidelity = parent.fidelity === 'validated' ? 'rendered' : 'integrated';
    t.implementation = { ...parent.implementation, dependencies: parents, examples: [], physics: null };
    t.limitation = 'Part of the parent survey. No independent distribution or growth simulation.';
  }
  for (const id of [
    'mid-ocean-ridge',
    'median-valley',
    'fracture-zone',
    'continental-shelf',
    'continental-slope',
    'shelf-break',
    'hydrothermal-vent',
    'continental-rise',
    'abyssal-plain',
    'ocean-trench',
    'submarine-canyon',
    'submarine-fan',
    'seamount',
    'guyot'
  ]) {
    const t = index.get(id);
    t.processes = ['plate motion', 'sedimentation', 'submarine volcanism'];
    t.prerequisites = ['marine domain', 'appropriate margin, stress or hotspot track'];
    const vent = id === 'hydrothermal-vent';
    if (vent) {
      t.processes = ['extension', 'hydrothermal mineral deposition'];
      t.prerequisites = ['submerged spreading axis', 'fractured basalt'];
    }
    t.geometry.morphology = vent ? 'Chimney on a mineral mound' : 'Signed bed relief with a separate water datum';
    t.geometry.scale = vent ? 'local' : 'regional';
    t.fidelity = 'playable';
    t.implementation = {
      ...defaultEvidence(),
      generator: 'src/bathymetry.js',
      atlas: 'app/soundings.js',
      renderer3d: 'src/renderer.js',
      physics: 'src/seafloor.js',
      tests: ['tests/bathymetry.test.js', 'tests/plates.test.js', '3D/tests/seafloor.test.mjs']
    };
    t.limitation = 'Analytical sea floor. No ocean transport or vent chemistry solver.';
  }
  return [...index.values()].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

export function auditRegistry(all, game = null) {
  if (!Array.isArray(all) || !all.length || all.some(t => !t || typeof t !== 'object'))
    return ['invalid registry'];
  const issues = [],
    index = new Map(all.map(t => [t.id, t])),
    seen = new Set();
  const paths = new Set(),
    families = new Set(['reference', ...Object.keys(graph.families)]);
  for (const t of all) {
    const bad = reason => issues.push(t.id + ' · ' + reason);
    const words = arr => Array.isArray(arr) && arr.every(v => typeof v === 'string' && v.trim().length > 0);
    const ev = t.implementation;
    if (seen.has(t.id)) bad('duplicate ID');
    seen.add(t.id);
    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(t.id) || !words([t.name, t.id])) bad('invalid identity');
    if (
      ![
        'families',
        'roles',
        'environments',
        'parents',
        'subtypes',
        'parts',
        'partOf',
        'associates',
        'redirects',
        'successors',
        'predecessors',
        'processes',
        'prerequisites'
      ].every(k => words(t[k])) ||
      !words(t.geometry?.requirements) ||
      !words(ev?.tests) ||
      !words(ev?.dependencies) ||
      !Array.isArray(ev?.examples) ||
      !Array.isArray(t.source?.pages) ||
      !words(t.source?.reading) ||
      !words([t.source?.document]) ||
      !['generator', 'atlas', 'renderer3d', 'physics'].every(k => ev[k] === null || words([ev[k]]))
    ) {
      bad('malformed evidence, taxonomy or source');
      continue;
    }
    if (
      !t.source ||
      (t.gds && !t.source.pages.length) ||
      t.source.pages.some(p => !Number.isInteger(p) || p < 1 || p > gds.document.pages)
    )
      bad('invalid pages');
    if (!t.families.length || t.families.some(f => !families.has(f))) bad('invalid family');
    if (t.source.reading.some(id => !graph.sources[id])) bad('unknown scientific reading');
    for (const key of [
      'parents',
      'subtypes',
      'parts',
      'partOf',
      'associates',
      'redirects',
      'successors',
      'predecessors'
    ]) {
      for (const id of t[key] || []) if (!index.has(id) || t.id === id) bad('invalid ' + key + ' ' + id);
    }
    const e = t.implementation,
      rank = ranks.indexOf(t.fidelity);
    if (
      rank < 0 ||
      !e ||
      (rank >= 1 &&
        !(t.geometry.morphology && t.geometry.scale && t.processes.length && t.prerequisites.length)) ||
      (rank >= 2 && !e.generator) ||
      (rank >= 3 && !e.atlas) ||
      (rank >= 4 && !e.renderer3d) ||
      (rank >= 5 && !e.physics) ||
      (rank >= 6 &&
        (!e.tests.some(p => p.startsWith('tests/')) ||
          !e.tests.some(p => p.startsWith('3D/tests/')) ||
          !e.examples.length))
    )
      bad('insufficient evidence for ' + t.fidelity);
    if (!t.limitation) bad('missing scope limit');
    for (const id of e.dependencies) if (!index.has(id)) bad('invalid dependency ' + id);
    for (const p of [
      e.generator,
      e.atlas,
      e.renderer3d && '3D/' + e.renderer3d,
      e.physics && '3D/' + e.physics,
      ...e.tests
    ])
      if (p) paths.add(p);
    for (const s of e.examples)
      if (!words([s?.seed, s?.id]) || !Array.isArray(s.p) || s.p.length !== 2 || !s.p.every(Number.isFinite))
        bad('invalid example');
  }
  const done = new Set(),
    visiting = new Set();
  function visit(id) {
    if (done.has(id)) return;
    if (visiting.has(id)) return issues.push(id + ' · parent cycle');
    visiting.add(id);
    const list = index.get(id)?.parents;
    if (Array.isArray(list)) for (const p of list) visit(p);
    visiting.delete(id);
    done.add(id);
  }
  for (const t of all) visit(t.id);
  for (const path of paths) {
    if (!/^(3D\/)?(src|tests|app)\/[A-Za-z0-9_./-]+$/.test(path) || path.includes('..')) {
      issues.push('invalid evidence path ' + path);
      continue;
    }
    if (path.startsWith('3D/') && !game) continue;
    const file = path.startsWith('3D/') ? resolve(game, path.slice(3)) : resolve(base, path);
    if (!existsSync(file)) issues.push('missing evidence file ' + path);
  }
  return issues;
}

export function coverage(all) {
  const count = list => Object.fromEntries(ranks.map(r => [r, list.filter(t => t.fidelity === r).length]));
  const ids = predicate => all.filter(predicate).map(t => t.id);
  const familyKeys = [...Object.keys(graph.families), 'reference'];
  return {
    total: all.length,
    gds: all.filter(t => t.gds).length,
    survey: all.filter(t => t.roles.length).length,
    byFidelity: count(all),
    byFamily: Object.fromEntries(familyKeys.map(f => [f, count(all.filter(t => t.families.includes(f)))])),
    unimplemented: ids(t => !t.implementation.generator),
    missing3d: ids(t => !t.implementation.renderer3d),
    missingTests: ids(t => !t.implementation.tests.length),
    unsupported: Object.fromEntries(
      unique(all.flatMap(t => t.geometry.requirements)).map(r => [
        r,
        ids(t => t.geometry.requirements.includes(r) && !t.implementation.renderer3d)
      ])
    ),
    dependencies: Object.fromEntries(
      all.filter(t => t.implementation.dependencies.length).map(t => [t.id, t.implementation.dependencies])
    )
  };
}

function dashboard(all, report) {
  const lines = [
    '# Geomorphology coverage',
    '',
    'Generated by `node tools/geomorphology.mjs --write`. Run with `--json` for the full graph, evidence, gaps and dependencies. See [Geography](../Geography.md) for the scientific assumptions and test procedure.',
    '',
    report.total +
      ' concepts include ' +
      report.gds +
      ' USDA records, of which ' +
      report.survey +
      ' occur in choice lists. Counts include descriptors, materials, synonyms and processes. A record can occur in several families. Counts are exclusive by highest evidenced stage within each row.',
    '',
    '| Family | ' + ranks.join(' | ') + ' |',
    '|---|' + ranks.map(() => '---:|').join(''),
    ...Object.entries({ ...report.byFamily, 'Distinct concepts': report.byFidelity }).map(
      ([f, r]) => '| ' + f + ' | ' + ranks.map(k => r[k]).join(' | ') + ' |'
    ),
    '',
    '## Evidence gaps',
    '',
    report.unimplemented.length +
      ' lack a reviewed generator, ' +
      report.missing3d.length +
      ' lack a 3D counterpart and ' +
      report.missingTests.length +
      ' lack test evidence. This includes non-spatial terms. These are coverage gaps in the ledger. Absence of evidence does not establish absence of code.',
    '',
    '| Required representation | No recorded renderer |',
    '|---|---:|',
    ...Object.entries(report.unsupported).map(([k, v]) => '| ' + k + ' | ' + v.length + ' |'),
    '',
    '## Implementations and limits',
    '',
    '| Concept | Stage | Generator | 3D | Depends on | Scope |',
    '|---|---|---|---|---|---|'
  ];
  for (const t of all.filter(t => t.fidelity !== 'catalogued')) {
    const e = t.implementation;
    lines.push(
      '| ' +
        [
          t.id,
          t.fidelity,
          e.generator || '—',
          e.renderer3d || '—',
          e.dependencies.join(', ') || '—',
          t.limitation
        ].join(' | ') +
        ' |'
    );
  }
  lines.push(
    '',
    '## Not generated by a reviewed implementation',
    '',
    'Grouped once under the first applicable family. Source redirects and related concepts remain separate.',
    ''
  );
  for (const family of Object.keys(report.byFamily)) {
    const ids = all.filter(t => t.families[0] === family && !t.implementation.generator).map(t => t.id);
    lines.push('### ' + family + ' (' + ids.length + ')', '', ids.join(' · ') || 'None', '');
  }
  return lines.join('\n');
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2),
    all = registry(),
    report = coverage(all);
  const partner = args.indexOf('--game');
  const errors = auditRegistry(all, partner >= 0 ? resolve(args[partner + 1]) : null);
  if (errors.length) throw Error(errors.join('\n'));
  const rendered = dashboard(all, report);
  if (args.includes('--write')) writeFileSync(data('Coverage.md'), rendered);
  if (args.includes('--check') && readFileSync(data('Coverage.md'), 'utf8').replaceAll('\r\n', '\n') !== rendered)
    throw Error('Refresh the coverage dashboard with --write');
  const full = { schema: 1, document: gds.document, sources: graph.sources, fidelity: ranks, report, terms: all };
  if (args.includes('--json')) console.log(JSON.stringify(full));
  else console.log(report.total, 'concepts', report.byFidelity);
}
