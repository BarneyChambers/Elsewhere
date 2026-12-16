export const rainCatalog = Object.freeze({
  gutter: 300052565,
  eavesGutter: 300105539,
  arris: 300002332,
  bracket: 300003604,
  bolt: 300068601,
  scupper: 300254256,
  spout: 300248603,
  head: 300002266,
  downspout: 300052560,
  piping: 300052600,
  castIron: 300011004,
  rainBarrel: 300375059
});

// Derive the water route from the actual assembly. The roof already
// contains the valley system for industrial sawteeth and butterfly roofs.
export function rainConcepts(d) {
  if (!d || d.plan === 'radial' || ['thatch', 'fabric'].includes(d.cover) ||
      ['butterfly', 'sawtooth', 'barrel', 'pointed-barrel'].includes(d.roof)) return [];
  const c = rainCatalog;
  const flat = d.roof === 'flat';
  if (flat && (d.plan === 'ring' || ['industrial', 'warehouse', 'retail', 'commercial'].includes(d.type))) return [];
  const timber = d.cover === 'wood' || d.cover === 'grass';
  const result = flat ? [c.scupper, c.spout] : [c.gutter, c.eavesGutter, c.bracket, timber ? c.arris : c.bolt];
  // Timber chutes discharge freely, and Japanese cup chains continue
  // the eaves channel without enclosing the water in a vertical pipe.
  if (d.cover === 'earth' || d.tradition === 'japanese') return result.map(String);
  result.push(c.piping, c.downspout);
  if (flat || (d.year < 1920 && !timber)) result.push(c.head);
  if (d.year >= 1830 && d.year < 1960 && !d.renovated && !timber) result.push(c.castIron);
  if (!flat && (timber || d.tradition === 'southAsian' || d.type === 'suburban') && d.type !== 'terrace')
    result.push(c.rainBarrel);
  return result.map(String);
}
