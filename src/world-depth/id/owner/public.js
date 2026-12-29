import { GENERATOR_ID } from '../../../revision.js'
import { orderResolveRole } from './order.js'
import { resumeResolveRole } from './resume.js'

const own = (value, key) => Object.hasOwn(value, key)
const record = value => value !== null && typeof value === 'object' &&
  [null, Object.prototype].includes(Object.getPrototypeOf(value))
const sourceOf = row => own(row, 'source') ? row.source : undefined

function denied(state, reason, field) {
  return {ok:false, next:state, events:[], reason, receipt:Object.freeze({field})}
}

// The source belongs to the physical entity. An older saved request can
// omit it. Keep the caller's descriptors intact for the strict schema decoder.
function requested(input, plan) {
  if (!record(input) || own(input, 'source')) return input
  const entity = Object.getOwnPropertyDescriptor(input, 'entity')?.value
  if (typeof entity !== 'string' || !record(plan) || !plan.bindings) return input
  const role = Object.getOwnPropertyDescriptor(input, 'role')?.value
  const rows = Object.values(plan.bindings).filter(item => record(item) &&
    (!own(item, 'planKey') || item.planKey === plan.key))
  // The original decoder checks the requested row before entering the
  // lookup. Its own declaration must still pass the full chain audit below.
  const row = rows.find(item => item.role === role && own(item, 'source')) ??
    rows.find(item => !own(item, 'aliasOf') && item.id === entity)
  if (!row || typeof sourceOf(row) !== 'string') return input
  const copy = Object.create(Object.getPrototypeOf(input), Object.getOwnPropertyDescriptors(input))
  Object.defineProperty(copy, 'source', {value:row.source, enumerable:true})
  return copy
}

// The contract has already rejected cycles, missing targets, duplicates
// and foreign rows. Audit even unrequested aliases before the pure lookup.
function sources(plan, role, input) {
  const rows = Object.values(plan.bindings)
  if (!own(input, 'source') && !rows.some(row => own(row, 'source'))) return {}
  const byName = Object.create(null)
  const physical = Object.create(null)
  for (const row of rows) {
    byName[row.role] = row
    if (!own(row, 'aliasOf')) physical[row.role] = row
  }
  for (const name of Object.keys(byName).sort()) {
    let target = name
    const path = []
    while (!own(physical, target)) {
      path.push(target)
      target = byName[target].aliasOf
    }
    for (const alias of path) {
      const row = byName[alias]
      if (own(row, 'source') && row.source !== sourceOf(physical[target]))
        return {error:['duplicate_binding', 'context.plan.bindings.' + alias + '.source']}
      physical[alias] = physical[target]
    }
  }
  const source = sourceOf(physical[role])
  if (own(input, 'source') && input.source !== source)
    return {error:['binding_conflict', 'input.source']}
  return {source}
}

function inspect(state, input, context, capture) {
  const stop = result => capture ? {result, snapshot:null} : result
  const conflict = field => stop(denied(state, 'version_conflict', field))
  if (record(context) && own(context, 'world')) {
    const {world, pair, plan} = context
    if (world?.generatorId !== GENERATOR_ID) return conflict('context.world.generatorId')
    if (pair?.generator !== GENERATOR_ID) return conflict('context.pair.generator')
    if (typeof world.seed !== 'string' || world.seed !== plan?.seed)
      return conflict('context.world.seed')
    if (own(world, 'worldPlan') && world.worldPlan?.key !== plan.key)
      return conflict('context.world.worldPlan.key')
  }
  const call = capture ? resumeResolveRole.checkpoint : resumeResolveRole
  if (!record(context) || !own(context, 'lookup') || typeof context.lookup !== 'function')
    return call(state, input, context)

  const request = requested(input, context.plan)
  let rejection
  // A09 fences the pair and revision, then A06 stages a complete frozen
  // index. A07 supplies the deterministic local plan to one external lookup.
  const result = call(state, request, {...context, lookup(plan, role) {
    const binding = sources(plan, role, request)
    if (binding.error) {
      rejection = denied(state, ...binding.error)
      return null
    }
    let placement
    const ordered = orderResolveRole(state, request, {...context, plan, lookup(sorted, name) {
      placement = context.lookup(sorted, name)
      return placement
    }})
    if (!ordered.ok) {
      rejection = ordered
      return null
    }
    if (sourceOf(placement) !== binding.source) {
      rejection = denied(state, 'binding_conflict', 'context.lookup')
      return null
    }
    return placement
  }})
  return rejection ? stop(rejection) : result
}

// The A05 recovery policy is applied to the existing decision. Issuing
// another read here could touch a provider after a refusal or stale save.
function recoveryFor(reason, field) {
  if (reason === 'version_conflict' || reason === 'invalid_pair') return 'reopen_matching_world';
  if (reason === 'missing_field') return 'supply_required_field';
  if (reason === 'invalid_lookup') return 'supply_role_lookup';
  if (reason === 'missing_required_role') return 'restore_required_role';
  if (reason === 'duplicate_binding' || reason === 'alias_cycle' || field.startsWith('context.plan.bindings'))
    return 'repair_manifest';
  if (reason === 'binding_conflict') return 'reload_role_binding';
  if (reason === 'invalid_seed') return 'reopen_matching_world';
  if (field.startsWith('context.')) return 'restore_context';
  return 'correct_input';
}

function complete(result, input) {
  if (result.ok) return result
  const {reason,receipt} = result
  const absent = reason === 'missing_field' || (reason === 'invalid_input' && input === undefined)
  const recovery = absent && receipt.field === 'input' ? 'supply_input' : recoveryFor(reason, receipt.field)
  return Object.freeze({...result, events:Object.freeze(result.events),
    receipt:Object.freeze({...receipt,absent,recovery})})
}

// Read-only operation. Supply the current pair, manifest and pure lookup
// on every call. The returned frozen index is derived, never saved authority.
export function publicResolveRole(state, input, context) {
  return complete(inspect(state, input, context, false), input)
}

// To reopen, provide the current pair and lookup together with the captured
// committedVersion and savedPair. No callable or published index is persisted.
Object.defineProperty(publicResolveRole, 'checkpoint', {value:(state, input, context) => {
  const {result,snapshot} = inspect(state, input, context, true)
  return {result:complete(result,input),snapshot}
}})
Object.freeze(publicResolveRole)
