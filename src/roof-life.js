export const roofLifeCatalog = Object.freeze({
  parapet: 300002717,
  garden: 300008131,
  box: 300263110,
  pot: 300194749,
  pergola: 300006783,
  tank: 300052673,
  panel: 300386052
});

// A terrace has one primary use. An old concrete deck can acquire newer
// equipment during a renovation. Keep the centre clear for existing vents.
export function roofLife(d) {
  if (!d || d.roof !== 'flat' || d.plan === 'ring' || ['commercial', 'retail', 'industrial', 'warehouse'].includes(d.type))
    return [];
  const c = roofLifeCatalog;
  const result = [c.parapet];
  if (d.cover === 'concrete' && d.plan !== 'bay') {
    if ((d.year >= 2000 || d.renovated) && d.wear < 0.44 && d.year % 3 === 1) result.push(c.panel);
    else if ((d.year >= 1950 || d.renovated) && (d.wear > 0.44 || d.year % 3 === 0)) result.push(c.tank);
    else {
      result.push(c.garden, c.box, c.pot);
      if (d.wear < 0.63 && d.type !== 'terrace') result.push(c.pergola);
    }
  }
  return result.map(String);
}
