// Derived from the measured roof and its covering. Store only those two
// choices in the parcel, so a cap can never outlive its supporting ridge.
export const roofDetailCatalog = Object.freeze({
  ridge: 300002352,
  ridgeTile: 300010715,
  cresting: 300002224,
  finial: 300002280,
  eavesBoard: 300002276,
  eavesTile: 300162676,
  bargeboard: 300002311,
  gableEnd: 300002314,
  flashing: 300002290,
  valleyGutter: 300002339,
  snowGuard: 300002357
});

export function roofDetails(shape, cover) {
  const ids = roofDetailCatalog;
  const details = [];
  const tile = cover === 'roof_tiles';
  const gable = ['saltbox', 'gambrel', 'curved'].includes(shape);
  const ridge = gable || ['mansard', 'bonnet', 'ogee', 'tiered', 'monitor'].includes(shape);
  if (ridge) {
    details.push(ids.ridge);
    if (tile) details.push(ids.ridgeTile);
    if (shape === 'monitor') details.push(ids.flashing);
    if ((shape === 'mansard' && cover === 'copper') || (shape === 'tiered' && tile))
      details.push(ids.cresting, ids.finial);
  }
  if (gable) {
    details.push(ids.gableEnd);
    if (cover !== 'thatch') details.push(ids.bargeboard);
    if (tile || cover === 'slate') details.push(ids.eavesBoard);
    if (tile) details.push(ids.eavesTile);
    if (shape !== 'curved' && (cover === 'metal' || cover === 'slate')) details.push(ids.snowGuard);
  }
  if (shape === 'butterfly' || shape === 'sawtooth') details.push(ids.valleyGutter, ids.flashing);
  return details.map(String);
}
