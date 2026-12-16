// Caves now above their former water table, exposed remnants, cooled
// conduits and mine workings share solid intervals, not origin stories.
import { roll, clamp, dir, dot } from './math.js';
import { modelGroup } from './landform-math.js';

const voidGroup = (family, heading, controls, entries) => {
  const rows = modelGroup(family, heading, controls, entries);
  for (const m of Object.values(rows)) m.engine = 'vault';
  return rows;
};
const section = (span, width, rise, flags = {}) => ({ section: [span, width, rise], ...flags });

export const cavityModels = {
  ...voidGroup('karst', 'Karst and dissolution', ['limestone', 'recharge', 'drained passages'], {
    'phreatic-passage': [
      [259, 152, 29],
      'limestone',
      'saturated dissolution|water-table lowering',
      'connected bedding planes',
      'A former water-filled tube has a rounded vault and a broad, shallow lower arc. Falling base level exposed the scalloped walls.',
      'A floor trench may develop as drainage cuts into the abandoned tube.',
      'solution-groove|keyhole-passage|cave-pool',
      section(0.48, 15, 12)
    ],
    'vadose-passage': [
      [285, 157, 45],
      'limestone',
      'gravity drainage|incision',
      'open joints|vertical head',
      'Gravity focused solution down a sinuous joint. A narrow trench winds below a high, nearly planar parting in the roof.',
      'Lateral incision and breakdown widen bends as the roof is undermined.',
      'cave-canyon|vadose-trench',
      section(0.46, 9, 26)
    ],
    'keyhole-passage': [
      [262, 165, 36],
      'limestone',
      'saturated dissolution|renewed incision',
      'two base levels',
      'A narrow canyon cuts the floor of an older rounded tube. Two high shelves survive beside the younger route.',
      'Continued downcutting leaves the older tube stranded above the floor.',
      'phreatic-passage|vadose-trench',
      section(0.48, 17, 21, { cross: true })
    ],
    'cave-chamber': [
      [283, 186, 42],
      'limestone',
      'solution|ceiling stoping|drip deposition',
      'intersecting joints',
      'Two narrow entrances lead into a much wider room. The highest part of the vault lies over the crossing of two fissures.',
      'Mineral-bearing drips grow pendants above mounds on the chamber floor.',
      'stalactite|stalagmite|speleothem',
      section(0.47, 12, 21, { drip: true })
    ],
    'solution-cave': [
      [302, 203, 45],
      'limestone',
      'dissolution|channel division',
      'joint network|dissected bedrock',
      'Descending water enlarged connected fissures around ribs of less soluble rock. The passages split into side galleries and rejoin beyond the ribs.',
      'Continued wall retreat can join the galleries into a single chamber.',
      'karst-conduit|cave-column|flowstone',
      section(0.52, 23, 16, { drip: true })
    ],
    'vertical-shaft': [
      [211, 162, 54],
      'limestone',
      'vertical dissolution|roof perforation',
      'fractured cap|concentrated percolation',
      'A steep open shaft links the rock surface to a much older gallery. The tunnel remains accessible from either end.',
      'Wall collapse will widen the aperture and spread rubble across the floor.',
      'karst-window|karst-conduit',
      section(0.5, 14, 13, { windows: 'shaft' })
    ],
    'collapse-chamber': [
      [289, 192, 38],
      'limestone',
      'roof failure|breakdown',
      'enlarged void|weak cap',
      'A stepped hole interrupts the roof of an enlarged chamber. A fan of angular breakdown lies below the failed side.',
      'Continued failure can open the entire chamber to the sky.',
      'breakdown-pile|karst-window|sinkhole',
      section(0.47, 15, 18, { windows: 'breakdown', drip: true })
    ],
    'natural-bridge': [
      [218, 209, 39],
      'limestone',
      'solution|channel entrenchment|roof retreat',
      'abandoned watercourse',
      'A short limestone span survives above the dry channel of a former stream. Upstream and downstream collapse exposed the passage ends.',
      'Weathering thins the deck and can separate the abutments.',
      'karst-window|dry-valley|rock-arch',
      section(0.092, 21, 23, { dryChannel: true })
    ]
  }),
  ...voidGroup('hillslope', 'Slopes and weathering', ['jointed rock'], {
    'rock-arch': [
      [194, 197, 47],
      'sandstone',
      'joint widening|differential weathering',
      'sandstone fin|exposed wall',
      'The softer base of a jointed fin has weathered through. A narrow arch spans the gap between two wider buttresses.',
      'A through fracture can break the arch and leave detached pillars.',
      'erosion-remnant|joint|stone-pillar',
      section(0.047, 18, 29)
    ]
  }),
  ...voidGroup('volcanic', 'Volcanic and geothermal', ['hot province', 'basalt'], {
    'lava-tube': [
      [339, 198, 22],
      'basalt',
      'insulation|drainage of lava|local collapse',
      'low-viscosity flow|sloping ground',
      'A basalt crust insulated flowing lava. Drainage left a low roof, paired lava benches and two skylights through the crust.',
      'Breakdown widens the skylights and exposes further lengths of the channel.',
      'lava-skylight|lava-flow|lava-field',
      section(0.49, 12, 8, { windows: 'lava' })
    ]
  }),
  ...voidGroup('human', 'Modified ground', ['worked bedrock'], {
    adit: [
      [225, 154, 29],
      'granite',
      'excavation|spoil disposal',
      'mineralised granite|sloping outcrop',
      'A gently rising drift runs from one portal to a blind working face. A spoil apron below the entrance marks the level of the excavation.',
      'Roof falls may block an abandoned working.',
      'mine-gallery|waste-rock-dump',
      section(0.38, 6, 4.9, { blind: true })
    ]
  })
};

export function cavityChoice(c, seed, offer) {
  const r = roll(seed, 64);
  if (c.rock === 'limestone' && c.moisture > 0.33 && c.temperature > 0.08 && r < 0.29) {
    const joint = clamp(c.shear + c.compression);
    const recharge = c.moisture * c.weathering;
    offer('phreatic-passage', 1.12 - 0.53 * joint);
    offer('vadose-passage', 0.69 + c.range);
    offer('keyhole-passage', 0.74 + 0.43 * c.range);
    offer('cave-chamber', 0.73 + joint + recharge);
    offer('solution-cave', 0.62 + joint);
    offer('vertical-shaft', 0.58 + recharge);
    offer('collapse-chamber', 0.53 + c.weathering);
    offer('natural-bridge', 0.78 + 0.32 * c.age);
  } else if (c.rock === 'sandstone' && c.moisture < 0.63 && r < 0.17) offer('rock-arch', 0.5 + c.weathering);
  else if (c.rock === 'basalt' && c.thermal > 0.35 && r < 0.64) offer('lava-tube', c.thermal);
  else if (c.rock === 'granite' && c.thermal + c.shear > 0.12 && r < 0.095) offer('adit', 0.5 + c.thermal);
}

export function cavityAxis(c, model, downhill) {
  if (model === 'lava-tube' || model === 'natural-bridge') return downhill;
  if (model === 'adit') return [-downhill[0], -downhill[1]];
  const axis = dir(c.strike + (model === 'rock-arch' ? Math.PI / 2 : 0));
  return dot(axis, downhill) < 0 ? [-axis[0], -axis[1]] : axis;
}

// Compact survey sent through the worker. The station mesh itself is
// evaluated lazily, retained only while this site's descriptor is live.
export function cavitySurvey(s, m) {
  const [span, width, rise] = m.section;
  const size = clamp(s.a / m.dimensions[0], 0.82, 1.16);
  const half = span * s.a;
  const radius = width * size * (0.94 + 0.12 * roll(s.seed, 71));
  const crown = rise * size * (0.91 + 0.19 * roll(s.seed, 72));
  const height = Math.max(s.h, crown + Math.max(3.1, 0.16 * crown));
  const gradient = m.blind ? -0.014 : clamp(s.fall * 0.61, 0.009, m.id === 'lava-tube' ? 0.047 : 0.033);
  const windows = [];
  if (m.windows === 'shaft') windows.push([0, 0, Math.min(radius * 0.57, 8), 0.48]);
  if (m.windows === 'breakdown') windows.push([-0.09, 0.09, 21 * size, 0.64], [0.12, 0.38, 13 * size, 0.42]);
  if (m.windows === 'lava') windows.push([-0.48, -0.06, 8 * size, 0.54], [0.32, 0.17, 13 * size, 0.57]);
  const rows = 2 * Math.ceil(half / (windows.length ? 1.44 : 2.45));
  const steps = 2 * Math.ceil(radius / (m.id === 'cave-chamber' || m.windows ? 1.03 : 1.55));
  return { half, radius, crown, height, gradient, windows, rows, steps, blind: !!m.blind, drip: !!m.drip };
}
