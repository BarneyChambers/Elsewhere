// Only the existing fabric fields cross the wire. The atlas and renderer
// resolve the same joinery, even when reconstructing a saved OSM record.
export const entranceCatalog = Object.freeze({
  door: 300002803, hinged: 300002844, panel: 300002880, muntin: 300003103,
  hangingStile: 300002904, lockStile: 300002907, lockRail: 300002900,
  plate: 300033312, escutcheon: 300033602, kickplate: 300033315, sweep: 300375048,
  brass: 300010946, stud: 300036429, hinge: 300033367, exposed: 300048921, strap: 300065869,
  louverDoor: 300002876, blade: 300003088, grille: 300002015,
  frame: 300002785, head: 300002792, jamb: 300069081, doorcase: 300375046,
  architrave: 300298870, fillet: 300003526, archivolt: 300001152, key: 300001183,
  canopy: 300375688, bracket: 300003604, soffit: 300003614,
  dvarabandha: 300446478, divided: 300446482, single: 300446481, double: 300446480,
  triple: 300446477, lalata: 300446365
});

export function entrancePlan(d) {
  if (!d || d.plan === 'radial' || !d.portal || d.portal === 'plain' ||
      ['industrial', 'warehouse', 'retail', 'commercial'].includes(d.type)) return null;
  const leaf = d.window === 'louver' ? 'louver'
    : d.window === 'lattice' ? 'grille'
    : d.portal === 'pointed' || d.window === 'jali' ? 'studded'
    : d.year >= 1950 || d.renovated ? 'modern' : 'panel';
  const curved = ['pointed', 'segmental', 'fanlight'].includes(d.portal);
  const shade = d.portal === 'lintel' || d.portal === 'canopy';
  const bands = d.tradition === 'southAsian' ? 1 + d.year % 3 : 0;
  return { leaf, bands, curved, shade, key: d.portal === 'segmental' };
}

export function entranceConcepts(d) {
  const a = entrancePlan(d);
  if (!a) return [];
  const c = entranceCatalog;
  const ids = [c.door, c.hinged, c.panel, c.muntin, c.lockRail, c.hangingStile, c.lockStile,
    c.plate, c.escutcheon, c.sweep, c.brass, c.hinge, c.exposed, c.frame, c.head,
    c.jamb, c.doorcase, c.fillet];
  if (a.leaf === 'modern') ids.push(c.kickplate);
  if (a.leaf === 'studded') ids.push(c.stud, c.strap);
  if (a.leaf === 'louver') ids.push(c.louverDoor, c.blade);
  if (a.leaf === 'grille') ids.push(c.grille);
  if (a.curved) ids.push(c.archivolt);
  if (a.key) ids.push(c.key);
  if (a.shade) ids.push(c.canopy, c.bracket, c.soffit, c.architrave);
  if (a.bands) {
    ids.push(c.dvarabandha, [c.single, c.double, c.triple][a.bands - 1], c.lalata);
    if (a.bands > 1) ids.push(c.divided);
  }
  return ids.map(String);
}
