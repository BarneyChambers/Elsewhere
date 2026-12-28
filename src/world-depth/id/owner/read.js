import { GENERATOR_ID } from '../../../revision.js';
import { schemaResolveRole } from './schema.js';

// Read the native world and its immutable plan, never a rendered view or a
// cached feature label. The service's next snapshot remains the accepted state.
// Its receipt is a detached JSON value that can cross the worker boundary.
export function readResolveRole(state, input, context) {
  const conflict = field => ({
    ok: false, next: state, events: [], reason: 'version_conflict', receipt: Object.freeze({ field })
  });
  const world = context?.world;
  if (!world || world.generatorId !== GENERATOR_ID || context.pair?.generator !== world.generatorId)
    return conflict('context.world.generatorId');
  if (typeof world.seed !== 'string' || world.seed !== context.plan?.seed)
    return conflict('context.world.seed');
  const key = JSON.stringify([GENERATOR_ID, world.seed, 'world', 1]);
  if (key !== context.plan.key) return conflict('context.plan.key');

  const result = schemaResolveRole(state, input, context);
  if (!result.ok) return result;
  const { receipt } = result;
  const [x, y, z] = receipt.at;
  const value = Object.freeze({
    planKey: receipt.planKey, schema: receipt.schema, role: receipt.role,
    canonicalRole: receipt.canonicalRole, entity: receipt.entity, siteId: receipt.siteId,
    at: Object.freeze([x, y, z]), level: receipt.level, slot: receipt.slot,
    ...(Object.hasOwn(receipt, 'source') ? { source: receipt.source } : {}),
    progressKey: receipt.progressKey
  });
  return { ...result, receipt: value };
}
