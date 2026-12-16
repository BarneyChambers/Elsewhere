// A floor count alone does not imply a walkable staircase. Report the
// fitted flights after the landing, garage and circulation checks succeed.
export const stairCatalog = {
  stairs: 300003228, halfTurn: 300003232, halfpace: 300003233, dogleg: 300003235,
  flight: 300003291, step: 300003312, riser: 300003325, tread: 300003326, string: 300003340,
  landing: 300069164, stairwell: 300004324, handrail: 300002022, bracket: 300033605,
  baluster: 300003287, cap: 300003293, collar: 300003294, newel: 300003296, landingNewel: 300003299
};

export function stairConcepts(s) {
  if (!s?.railing || s.levels < 2) return [];
  const c = stairCatalog;
  const ids = [c.stairs, c.halfTurn, c.halfpace, c.dogleg, c.flight, c.step, c.riser, c.tread, c.string,
    c.landing, c.stairwell, c.handrail, c.bracket, c.newel, c.landingNewel];
  if (s.railing !== 'parapet') ids.push(c.baluster);
  if (s.railing === 'turned') ids.push(c.cap, c.collar);
  return ids.map(String);
}
