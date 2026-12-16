import { isleRect } from './isle-survey.js';

export function surveyFoundry(s) {
  s.relief = () => ({ h: 6, cover: 'concrete' });
  s.visit(62, 'still', 'Behind the pipe racks', [-283, 25], [-253, -126],
    'A process yard stands behind two rows of tanks. Elevated pipe racks cross the service loop at marked clearances.',
    'Walk under the pipe bridge towards the striped fractionating towers.', 15.6);
  s.area('refinery', 'refinery', isleRect(-262, -133, 309, 301),
    { landuse: 'industrial', industrial: 'refinery', name: 'Western Oils' }, {}, 12);
  s.street('works-loop', 'Distillery Loop', [[-398, -261], [-124, -261], [-124, -5], [-283, -5],
    [-398, -5], [-398, -261]], 6, 8, { highway: 'service' });
  s.street('works-gate', 'Main Gate', [[-283, -5], [-283, 61]], 6);
  for (const z of [-209, -127, -49]) for (const x of [-356, -300]) {
    s.prop('drum/' + x + '/' + z, 'tank', [x, z], 6, { radius: s.r(16, 20), height: s.r(12, 21) }, { man_made: 'storage_tank' });
    s.line('pipe/' + x + '/' + z, 'pipe', [[x, z], [x, z + 25], [-209, z + 25], [-209, z]],
      { man_made: 'pipeline', layer: '1' }, { y: 14.5, width: 2 });
  }
  s.street('works-lane', 'Tank Lane', [[-260, -261], [-260, -5]], 6, 7, { highway: 'service' });
  for (let i = 0; i < 6; i++) {
    const p = [-209 + i % 2 * 36, -209 + Math.floor(i / 2) * 82];
    s.prop('tower/' + i, 'column', p, 6, { height: s.r(33, 62), radius: 5 }, { man_made: 'tower' });
  }
  s.visit(63, 'furnace', 'The casting line', [65, 33], [159, -116],
    'Ore bays face a long melt shop. Paired sidings branch off the main goods line and rejoin beyond the rolling mill.',
    'Follow the yellow crane rails past the material bays.', 15.4);
  s.area('steelworks', 'steelworks', isleRect(178, -131, 457, 308),
    { landuse: 'industrial', industrial: 'steelmaking', name: 'Foundry Steel' }, {}, 12);
  s.parking('refinery', -290, 25, 6, [0, -1], true);
  s.parking('mill', 75, 53, 6, [1, 0], true);
  s.street('cross', 'Freight Avenue', [[-410, 61], [-283, 61], [65, 61], [377, 61]], 6, 10);
  for (const [i, z] of [-200, -60].entries()) {
    s.hall('works/' + i, i ? 'Rolling Mill' : 'Melt Shop', 213, z, 251, 54, 6, 22,
      { doors: [1, 3], style: 'works', building: 'industrial', gable: true });
    s.line('yard/' + i, 'siding', [[-19, -130], [35, z + (i ? -34 : 34)], [352, z + (i ? -34 : 34)], [403, -130]],
      { railway: 'rail', service: 'siding' }, { y: 6 }, 13);
  }
  s.line('freight', 'siding', [[-72, -330], [-72, -181], [-19, -130], [403, -130], [437, -74], [437, 214]],
    { railway: 'rail', usage: 'industrial', name: 'Foundry freight' }, { y: 6 }, 12);
  for (const x of [68, 174, 280, 350]) {
    s.prop('gantry/' + x, 'gantry', [x, -130], 6, { width: 69, height: 16 }, { man_made: 'crane' });
    s.prop('stack/' + x, 'chimney', [x, -254], 6, { height: s.r(43, 76), radius: 4.8 }, { man_made: 'chimney' });
  }
  for (let i = 0; i < 5; i++) s.prop('bay/' + i, 'ore', [18, -224 + 41 * i], 6, { height: s.r(5, 10) });

  s.visit(65, 'crossdock', 'The long loading court', [-28, 224], [50, 162],
    'Two distribution halls share a turning court. Every numbered bay has a straight approach and a route back to Freight Avenue.',
    'Drive the loop and reverse towards one of the loading doors.', 15.6);
  s.area('logistics', 'logistics', isleRect(0, 257, 641, 321),
    { landuse: 'industrial', industrial: 'warehouse', name: 'Freight Exchange' }, {}, 12);
  s.street('turning', 'Trailer Loop', [[-283, 61], [-283, 218], [-283, 297], [266, 297], [266, 218],
    [266, 61]], 6, 12, { highway: 'service' });
  s.parking('loading', -33, 227, 6, [1, 0], true);
  s.street('loading', 'Bay Avenue', [[-283, 218], [266, 218]], 6, 11, { highway: 'service' });
  for (const side of [-1, 1]) {
    const z = side < 0 ? 138 : 377, edge = z - 35 * side, road = side < 0 ? 218 : 297;
    s.hall('hall/' + side, (side < 0 ? 'North' : 'South') + ' Distribution', 0, z, 413, 70, 6, 14,
      { style: 'works', building: 'warehouse', doors: [1, 3] });
    for (let i = 0; i < 16; i++) {
      const x = -180 + 24 * i, id = 'bay/' + side + '/' + i;
      s.street(id + '/approach', 'Bay ' + (i + 1), [[x, road], [x, edge - 4.8 * side]], 6, 5, { highway: 'service' });
      s.prop(id, 'loading', [x, edge], 6, { side, text: (side < 0 ? 'N' : 'S') + (i + 1) });
      if (i % 4 !== 0) s.prop(id + '/trailer', 'trailer', [x, 257 + side * 11], 6, { side });
    }
  }
}
