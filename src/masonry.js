// Resolve a local material independently from the bond. White and buff
// are colours of clay here, not claims about a specific kiln or quarry.
export const masonryCatalog = Object.freeze({
  brickwork: 300015333, fired: 300010586, clinker: 300010599, face: 300010540,
  common: 300175500, english: 300175506, flemish: 300175511, running: 300175515, stack: 300175520,
  granite: 300011183, laterite: 300014334, limestone: 300011286, sandstone: 300011376, basalt: 300011222,
  travertine: 300011329, brownstone: 300011403, fieldstone: 300011684,
  ashlar: 300011701, coursed: 300343355, rubblework: 300262576, rustication: 300080140, quoins: 300002748
});

export function masonryDetails(d) {
  if (!d || d.plan === 'radial') return null;
  const age = d.year, key = Math.round(d.wear * 100) + age * 17;
  if (d.wall === 'brick') {
    const colours = ['red', 'buff', 'white', 'red', 'clinker'];
    const bonds = age < 1870 ? ['english', 'flemish', 'common'] :
      age < 1935 ? ['running', 'common', 'flemish', 'english'] : ['stack', 'running', 'common', 'running'];
    const material = colours[(age + Math.floor(key / 7)) % colours.length];
    return { material, bond: bonds[key % bonds.length] };
  }
  if (d.wall !== 'stone') return null;
  const stones = ['limestone', 'sandstone', 'granite', 'basalt', 'brownstone', 'travertine', 'fieldstone'];
  const warm = ['laterite', 'sandstone', 'limestone', 'travertine', 'basalt', 'fieldstone'];
  const materials = ['jali', 'brise', 'louver'].includes(d.window) || d.portal === 'pointed' ? warm : stones;
  const material = materials[key % materials.length];
  const rubble = material === 'fieldstone' || (d.wear > 0.62 && !d.renovated && material !== 'travertine');
  const rusticated = !rubble && material !== 'laterite' && age < 1940 && key % 3 === 1;
  return { material, rubble, rusticated };
}

export function masonryConcepts(d) {
  const a = masonryDetails(d), c = masonryCatalog;
  if (!a) return [];
  if (a.bond) return [c.brickwork, c.fired, c[a.bond], a.material === 'clinker' ? c.clinker : c.face].map(String);
  const ids = [c[a.material], c.quoins];
  if (a.rubble) ids.push(c.rubblework);
  else ids.push(c.ashlar, c.coursed);
  if (a.rusticated) ids.push(c.rustication);
  return ids.map(String);
}
