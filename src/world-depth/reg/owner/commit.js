import { eligibleCompileRegions } from './eligible.js';
import { districtBriefs, requiredRoles } from '../contract.js';

// The survey and allocation belong to the eligible owner. Only a complete
// connected reservation can cross this boundary. No host save is writable here.
function connected(receipt, input) {
  const { cells, access, returnCell, width, level, origin } = receipt;
  if (returnCell !== 0 || width !== 6 || level !== 0 ||
      cells.length !== requiredRoles.length + 1 || cells[0][2] !== -1) return false;
  const pitch = receipt.pitch ?? 32;
  const points = [];
  for (let i = 0; i < cells.length; i++) {
    const [x, z, parent, surface] = cells[i];
    if (!Number.isSafeInteger(x) || !Number.isSafeInteger(z) ||
        !input.terrain.includes(surface) || points.some(p => p[0] === x && p[1] === z)) return false;
    points.push([x, z]);
    if (i === returnCell) continue;
    // A strictly earlier parent gives each plot a finite return to cell zero.
    if (!Number.isSafeInteger(parent) || parent < 0 || parent >= i) return false;
    const [a, b] = cells[parent];
    if ((x !== a && z !== b) || Math.abs(x - a) + Math.abs(z - b) !== pitch) return false;
  }
  const { path, surfaces, road } = access;
  if (!path.length || surfaces.length !== path.length - 1) return false;
  if (road === null && (path[0][0] !== origin[0] || path[0][1] !== origin[1])) return false;
  for (let i = 1; i < path.length; i++) {
    const [x, z] = path[i], [a, b] = path[i - 1];
    if ((x !== a && z !== b) || !input.terrain.includes(surfaces[i - 1])) return false;
  }
  const end = path.at(-1);
  return end[0] === cells[returnCell][0] && end[1] === cells[returnCell][1];
}

function complete(receipt, state, input) {
  if (receipt.planKey !== state.planKey || receipt.county !== input.county ||
      receipt.language !== input.language || !connected(receipt, input)) return false;
  const { addresses, cells, extensions } = receipt;
  if (addresses.length !== requiredRoles.length) return false;
  const occupied = [];
  for (const role of requiredRoles) {
    const address = addresses.find(row => row[0] === role);
    if (!address) return false;
    const [, county, index, settlement] = address;
    if (county !== districtBriefs[role].county || !input.settlements.includes(settlement) ||
        !Number.isSafeInteger(index) || index <= 0 || index >= cells.length ||
        occupied.includes(index)) return false;
    occupied.push(index);
  }
  // Construction obligations must still refer to their allocated addresses.
  return extensions.every(([role, index, missing]) => missing.length > 0 &&
    addresses.some(row => row[0] === role && row[2] === index));
}

// Legacy atlas reads have no scene provider. A game commit with a provider
// must satisfy it all the way back to a public entrance. In particular an
// older allocator that ignores the optional survey cannot silently publish
// its unmeasured addresses. Reuse the game's real footprint and sweep test.
function compatible(receipt, context) {
  if (!Object.hasOwn(context, 'accessSurvey')) return null;
  const { cells, access, width } = receipt;
  const radius = width / 2;
  try {
    const survey = context.accessSurvey, box = survey?.bounds;
    if (!survey || survey.world !== context.world || typeof survey.clear !== 'function' ||
        !Array.isArray(box) || box.length !== 4 || ![...box].every(Number.isSafeInteger) ||
        box[0] >= box[2] || box[1] >= box[3]) return 'invalid_sampler';
    function clear(x, z, w, h) {
      if (x - w <= box[0] || z - h <= box[1] || x + w >= box[2] || z + h >= box[3])
        return 'incompatible_approach';
      const answer = survey.clear(x, z, w, h);
      return answer === true ? null : answer === false ? 'incompatible_approach' : 'invalid_sample';
    }
    function link([x, z], [a, b]) {
      return clear((x + a) / 2, (z + b) / 2, Math.abs(x - a) / 2 + radius, Math.abs(z - b) / 2 + radius);
    }
    if (access.surfaces.some(surface => surface !== 'ground')) return 'incompatible_approach';
    const entrance = clear(...access.path[0], radius, radius);
    if (entrance) return entrance;
    for (let i = 1; i < access.path.length; i++) {
      const issue = link(access.path[i - 1], access.path[i]);
      if (issue) return issue;
    }
    for (const cell of cells) {
      const [x, z, parent, surface] = cell;
      if (surface !== 'ground') return 'incompatible_approach';
      const issue = clear(x, z, 10, 10) || (parent >= 0 && link(cells[parent], cell));
      if (issue) return issue;
    }
    return null;
  } catch {
    return 'invalid_sample';
  }
}

// Detach every nested row before freezing it. In particular, freezing the
// published index must never freeze a caller's state, input or world cache.
function snapshot(value) {
  if (Array.isArray(value)) return Object.freeze(value.map(snapshot));
  if (value === null || typeof value !== 'object') return value;
  return Object.freeze(Object.fromEntries(Object.entries(value).map(([name, item]) =>
    [name, snapshot(item)])));
}

/**
 * A regional compilation is a read-only product. The synchronous return is
 * its sole publication point. An interrupted caller can discard the private
 * proposal and repeat the read with the same saved state and native world.
 */
export function commitCompileRegions(state, input, context) {
  const proposal = eligibleCompileRegions(state, input, context);
  if (!proposal.ok) return proposal;
  if (!complete(proposal.receipt, state, input)) {
    return { ok: false, next: state, events: [], reason: 'incomplete_reservation',
      receipt: { field: 'receipt.addresses' } };
  }
  const reason = compatible(proposal.receipt, context);
  if (reason) return { ok: false, next: state, events: [], reason, receipt: { field: 'context.accessSurvey' } };
  const receipt = snapshot(proposal.receipt);
  return Object.freeze({ ok: true, next: state, events: Object.freeze([]), reason: null, receipt });
}
