import test from "node:test"
import assert from 'node:assert/strict'
import {resolveRole, publicResolveRole} from '../src/world-depth/id/owner/index.js'
import {GENERATOR_ID} from '../src/revision.js'
import examples from '../src/world-depth/id/examples.json' with {type:'json'}

import {admitSeed} from '../src/world-depth/admit.js'
// Tests only. Exact A-SEED.04 #96 source, SHA-256 f70b9c43bf1c12510149686a027b8cc0d34721afca6c8068f28bf8760737b272.
// The original replay pin predates resolve.js. Only the module import/export
// boundaries change here. Both imports are supplied by this image, and
// the approved algorithm reads the entire plan, never fixture answers.
function acceptedLookup(GENERATOR_ID,admitSeed){
function fail(code, field) {
  const error = new Error(code);
  error.code = code;
  error.field = field;
  throw error;
}

function own(record, key) {
  if (record === null || typeof record !== 'object') return undefined;
  return Object.getOwnPropertyDescriptor(record, key)?.value;
}

function identifier(value, field) {
  if (typeof value !== 'string' || value.length === 0) fail('invalid_identity', field);
  return value;
}

function integer(value, field) {
  const min = field === 'level' ? -32768 : 0;
  if (!Number.isInteger(value) || value < min || value > min + 65535) fail('invalid_identity', field);
  return value;
}

function boundary(state, context) {
  const seed = own(context, 'seed');
  try {
    admitSeed(seed);
  } catch {
    fail('invalid_seed', 'seed');
  }
  const planKey = JSON.stringify([GENERATOR_ID, seed, 'world', 1]);
  if (own(state, 'planKey') !== planKey) fail('world_mismatch', 'planKey');
  return { planKey, schema: integer(own(state, 'schema'), 'schema') };
}

function binding(row) {
  const role = identifier(own(row, 'role'), 'role');
  const entity = identifier(own(row, 'entity'), 'entity');
  const level = integer(own(row, 'level'), 'level');
  const slot = integer(own(row, 'slot'), 'slot');
  const result = { role, entity, level, slot };
  if (Object.hasOwn(row, 'source')) result.source = identifier(own(row, 'source'), 'source');
  return result;
}

function coordinates(row) {
  const position = own(row, 'position');
  if (!Array.isArray(position) || (position.length !== 2 && position.length !== 3)) {
    fail('invalid_identity', 'position');
  }
  const result = [];
  for (let i = 0; i < position.length; i++) {
    const value = own(position, i);
    if (!Number.isFinite(value)) fail('invalid_identity', 'position');
    result.push(value);
  }
  return result;
}

/**
 * Manifest rows carry the canonical binding, position in metres and optional
 * alias names. The enclosing plan owns the full world key and schema.
 * Export in UTF-16 name order so streaming order cannot affect saved bytes.
 */
function buildRoleIndex(state, context) {
  const key = boundary(state, context);
  const manifest = own(state, 'manifest');
  if (!Array.isArray(manifest)) fail('invalid_manifest', 'manifest');
  const roles = new Map(), entities = new Set();
  function bind(name, identity) {
    identifier(name, 'role');
    if (roles.has(name)) fail('duplicate_role', 'role');
    roles.set(name, identity);
  }
  for (let i = 0; i < manifest.length; i++) {
    const row = own(manifest, i);
    const identity = { ...key, ...binding(row), position: coordinates(row) };
    for (const field of ['planKey', 'schema']) {
      if (Object.hasOwn(row, field) && own(row, field) !== key[field]) fail('world_mismatch', field);
    }
    if (entities.has(identity.entity)) fail('duplicate_binding', 'entity');
    entities.add(identity.entity);
    bind(identity.role, identity);
    if (!Object.hasOwn(row, 'aliases')) continue;
    const aliases = own(row, 'aliases');
    if (!Array.isArray(aliases)) fail('invalid_manifest', 'aliases');
    for (let j = 0; j < aliases.length; j++) bind(own(aliases, j), identity);
  }
  return Object.fromEntries([...roles.keys()].sort().map(name => [name, roles.get(name)]));
}

function required(index, role) {
  const identity = own(index, identifier(role, 'role'));
  if (identity === undefined || identity === null) fail('missing_required_role', 'role');
  return identity;
}

// The ID owner supplies the published v1 plan as an array or role-keyed
// object. Keep the requested role and slot, but take all physical fields
// from its canonical placement. Validate the whole plan before returning.
function placedRole(plan, role) {
  const seed = own(plan, 'seed');
  admitSeed(seed);
  const planKey = JSON.stringify([GENERATOR_ID, seed, 'world', 1]);
  if (own(plan, 'version') !== 1 || own(plan, 'key') !== planKey) fail('version_conflict', 'key');
  const rows = own(plan, 'bindings');
  if (!rows || typeof rows !== 'object') fail('invalid_manifest', 'bindings');
  const list = Array.isArray(rows);
  if (list && Object.keys(rows).length !== rows.length) fail('invalid_manifest', 'bindings');
  const names = list ? Array.from({ length: rows.length }, (_, i) => i) : Object.keys(rows).sort();
  const index = new Map(), resolved = new Map(), entities = new Set();
  for (const key of names) {
    const row = own(rows, key);
    const name = identifier(own(row, 'role'), 'role');
    if (!list && name !== key) fail('invalid_role', 'role');
    if (index.has(name)) fail('duplicate_binding', 'role');
    const slot = integer(own(row, 'slot'), 'slot');
    const entry = { role: name, slot };
    if (Object.hasOwn(row, 'source')) entry.source = identifier(own(row, 'source'), 'source');
    if (Object.hasOwn(row, 'aliasOf')) {
      entry.aliasOf = identifier(own(row, 'aliasOf'), 'aliasOf');
      entry.row = row;
    } else {
      const id = identifier(own(row, 'id'), 'id');
      if (entities.has(id)) fail('duplicate_binding', 'id');
      entities.add(id);
      const siteId = identifier(own(row, 'siteId'), 'siteId');
      const level = integer(own(row, 'level'), 'level');
      const at = coordinates({ position: own(row, 'at') });
      if (at.length !== 3) fail('invalid_identity', 'at');
      const placement = { id, siteId, level, at, canonicalRole: name };
      if (Object.hasOwn(entry, 'source')) placement.source = entry.source;
      resolved.set(name, placement);
    }
    index.set(name, entry);
  }
  for (const name of [...index.keys()].sort()) {
    const path = new Set();
    let target = name;
    while (!resolved.has(target)) {
      if (path.has(target)) fail('alias_cycle', 'aliasOf');
      if (!index.has(target)) fail('missing_required_role', 'aliasOf');
      path.add(target);
      target = index.get(target).aliasOf;
    }
    const placement = resolved.get(target);
    for (const alias of path) {
      const row = index.get(alias).row;
      // An alias can repeat the canonical source but cannot supply a new one.
      for (const key of ['id', 'siteId', 'level', 'source']) {
        if (Object.hasOwn(row, key) && own(row, key) !== own(placement, key)) fail('duplicate_binding', key);
      }
      if (Object.hasOwn(row, 'at')) {
        const at = own(row, 'at');
        if (!Array.isArray(at) || at.length !== 3 || placement.at.some((n, i) => own(at, i) !== n)) {
          fail('duplicate_binding', 'at');
        }
      }
      resolved.set(alias, placement);
    }
  }
  const entry = index.get(identifier(role, 'role'));
  if (!entry) fail('missing_required_role', 'role');
  return { planKey, role, slot: entry.slot, ...resolved.get(role) };
}

/**
 * A direct lookup on a published index returns the canonical identity or
 * throws missing_required_role. The ID operation translates lookup failures
 * to read-only receipts and verifies the caller's complete binding.
 */
function resolveRole(state, input, context) {
  if (typeof input === 'string' && context === undefined) {
    if (typeof own(state, 'key') === 'string' || typeof own(state, 'version') === 'number' ||
        typeof own(state, 'seed') === 'string' || Array.isArray(own(state, 'bindings'))) {
      return placedRole(state, input);
    }
    return required(state, input);
  }
  try {
    const index = buildRoleIndex(state, context);
    for (const field of ['planKey', 'schema']) {
      const value = own(input, field);
      if (field === 'schema') integer(value, field);
      if (value !== own(state, field)) fail('world_mismatch', field);
    }
    const requested = binding(input);
    const identity = required(index, requested.role);
    for (const field of ['entity', 'level', 'slot', 'source']) {
      if (field === 'source' && !Object.hasOwn(requested, field)) continue;
      if (own(requested, field) !== own(identity, field)) fail('identity_mismatch', field);
    }
    return { ok: true, next: state, events: [], reason: null, receipt: identity };
  } catch (error) {
    if (!Object.hasOwn(error, 'code') || !Object.hasOwn(error, 'field')) throw error;
    return { ok: false, next: state, events: [], reason: error.code, receipt: { field: error.field } };
  }
}
return resolveRole
}
const lookup=acceptedLookup(GENERATOR_ID,admitSeed)

// File, SHA-256, successful/reopened reads and refusals in the signed history.
const provenance=[
  ['A-ID.A01','d68b8c8d0db1a1f9b4e1e8cc3ea24ed9c53d3cfb91ade6dacb96fa2725e4dd36',2,8],
  ['A-ID.A02','b9c3d88cf35593c8a5e2e7efeadd442086e6b2855055863b3de3f124ec7af08b',8,10],
  ['A-ID.A03','c71920b9f2861e7b1bd136f2cd0cab3d7e0ce745238953449086486e5abe6757',2,8],
  ['A-ID.A04','c4524ecb0c02351c0a5ddbbf95d588bdca7b193e1eaae2cf89a32bf5c5f7b4ad',4,19],
  ['A-ID.A05','57b24d5d5fa37284b45f6309e95d2f1e204fb1078112d36e6eed1a6a242e0fd5',2,11],
  ['A-ID.A06','9d92dd2da663563a647a2db52a0c7bf79cae1d35082b2b84dbbbfe41a77b1f61',2,4],
  ['A-ID.A07','8fe9c9328eff7f2eb08394d6880538b03802df6499ef4cb0024c90f4fe398233',8,6],
  ['A-ID.A08','b229d28d157ec869859a185699b396c8e1ee97dff4fc06335b4d8e3f0b65d9fa',7,20],
  ['A-ID.A09','743144d6db4eac6aeb43ea249992ac380d8d809ac6a3d14ca320e366db33c93a',6,4],
]

// The three example refusals are data. Do not interpret fields as paths.
function variant(row,test) {
  const stop=()=>{ throw new TypeError('Unsupported identity fixture') }
  if(!test||Object.getPrototypeOf(test)!==Object.prototype||!Object.hasOwn(test,'path')||
     !Array.isArray(test.path)||!Object.hasOwn(test,'value')||Object.hasOwn(test,'remove'))stop()
  const {path,value}=test
  if(path.length===2 && path[0]==='input' && path[1]==='schema'){
    if(!Number.isSafeInteger(value))stop()
    return {...row,input:{...row.input,schema:value}}
  }
  if(path.length!==5 || path[0]!=='context' || path[1]!=='plan' ||
     path[2]!=='bindings' || typeof value!=='string')stop()
  if(path[3]===0 && path[4]==='aliasOf'){
    const next=structuredClone(row)
    next.context.plan.bindings[0].aliasOf=value
    return next
  }
  if(path[3]===2 && path[4]==='id'){
    const next=structuredClone(row)
    next.context.plan.bindings[2].id=value
    return next
  }
  stop()
}

// Literal controls are grouped by their signed file in evidence order.
// The separate history test imports the entire unmodified source set.
function compactControls(pair,service) {
  const copy=v=>JSON.parse(JSON.stringify(v))
  const active=text=>JSON.parse(JSON.stringify(text).split(examples.records[0].context.pair.generator).join(pair.generator))
  const [left,right]=active(examples.records).map(({state,input,context:{plan}})=>
    ({state,input,context:{pair,plan,world:{seed:plan.seed,generatorId:pair.generator}}}))
  const alias='T010-0001',terminal='T011-0001',panel='T012-0001'
  const home='context.plan.bindings.T010-0001.'
  const replaceInput=(row,values)=>({...row,input:{...row.input,...values}})
  const environment=(row,values)=>({...row,context:{...row.context,...values}})
  const replan=(row,values)=>environment(row,{plan:{...row.context.plan,...values}})
  const routes=(row,...bindings)=>replan(row,{bindings})
  const changeAlias=(row,values)=>{
    const [first,...rest]=row.context.plan.bindings
    return routes(row,{...first,...values},...rest)
  }
  const third=(row,values)=>{
    const [a,b,c]=row.context.plan.bindings
    return routes(row,a,b,{...c,...values})
  }
  const use=(row,id)=>{
    const [a,b]=row.context.plan.bindings
    return routes(replaceInput(row,{entity:id}),a,{...b,id})
  }
  const permit=(row,permitted)=>environment(row,{mode:'explore',permissions:{resolveRole:permitted}})
  const canonical=row=>replaceInput(row,{role:terminal,slot:0})
  const seen=[]
  let count=0
  function group(steps) {
    const [key,digest,positive,negative]=provenance[seen.length]
    assert.match(digest,/^[0-9a-f]{64}$/)
    const summary={key,accepted:0,refused:0,restored:0,decisions:[]}
    const clone=copy
    function invoke(row, expected, failed = false, order, lookupFields) {
      const {state, input, context} = row
      const before = JSON.stringify(row)
      const calls = []
      const options = {...context, lookup(plan, role) {
        calls.push(Object.values(plan.bindings).map(b => b.role))
        const value = service(plan, role)
        return lookupFields ? {...value, ...lookupFields} : value
      }}
      const answer = resolveRole(state, input, options)
      assert.equal(answer.next, state, key)
      assert.deepEqual(answer.events, [], key)
      assert.equal(answer.ok, !failed, key + ' ' + JSON.stringify(answer.receipt))
      if (failed) {
        const bad = expected.expected ?? expected
        const field = bad.receipt?.field ?? bad.field
        assert.equal(answer.reason, bad.reason, key + ' ' + field)
        assert.equal(answer.receipt.field, field, key)
        if (['missing_required_role','duplicate_binding','permission_denied','mode_conflict'].includes(bad.reason))
          assert.equal(calls.length, 0, key)
        assert.equal(resolveRole.checkpoint(state, input, options).snapshot, null, key)
        // Some pre-A05 rows specified only the field. Compare every
        // archived value and require complete recovery even for those rows.
        assert.deepEqual(Object.keys(answer.receipt).sort(), ['absent','field','recovery'])
        assert.equal(typeof answer.receipt.absent, 'boolean')
        assert.ok(answer.receipt.recovery && Object.isFrozen(answer.receipt))
        if (bad.receipt?.recovery) assert.deepEqual(answer.receipt,bad.receipt,key)
        if (bad.receipt?.absent!==undefined) assert.equal(answer.receipt.absent,bad.receipt.absent,key)
        assert.deepEqual(resolveRole.checkpoint(state,input,options).result,answer)
        summary.refused++
        summary.decisions.push([answer.reason, answer.receipt.field,answer.receipt.absent,answer.receipt.recovery])
      } else {
        assert.equal(answer.reason, null, key)
        assert.equal(calls.length, 1, key)
        if (order) assert.deepEqual(calls[0], order, key)
        const {index, ...binding} = answer.receipt
        assert.equal(Object.getPrototypeOf(index), null, key)
        assert.ok(Object.isFrozen(index) && Object.isFrozen(answer.receipt))
        const target = index[input.role]
        assert.equal(target, index[answer.receipt.canonicalRole], key)
        assert.equal(target.entity, input.entity, key)
        assert.deepEqual(target.at, binding.at, key)
        for (const item of Object.values(index))
          assert.ok(Object.isFrozen(item) && Object.isFrozen(item.at))
        if (expected) {
          const comparable = expected.receipt.index ? answer : {...answer, receipt:binding}
          assert.deepEqual(clone(comparable), expected, key)
        }
        const saved = resolveRole.checkpoint(state, input, options)
        assert.deepEqual(saved.result, answer, key)
        const snapshot = clone(saved.snapshot)
        assert.equal(snapshot.committedVersion, state.revision, key)
        assert.ok(!Object.hasOwn(snapshot.context, 'lookup') && !Object.hasOwn(snapshot.context, 'index'))
        const retry = resolveRole(snapshot.state, snapshot.input, {...snapshot.context,
          committedVersion:snapshot.committedVersion, savedPair:snapshot.context.pair,
          pair, lookup:service})
        assert.deepEqual(retry, answer, key)
        assert.notEqual(retry.receipt.index, index, key)
        summary.restored++
        summary.accepted++
        summary.decisions.push([binding.role, binding.entity, binding.siteId, binding.at, binding.progressKey])
      }
      assert.equal(JSON.stringify(row), before, key)
      count++
      return answer
    }

    const yes=(row,order)=>{
      const {state,input}=row
      const local=row.context.plan.bindings.find(b=>b.role===terminal&&b.id===input.entity)
      const {planKey,schema,role,entity,level,slot}=input
      const receipt={planKey,schema,role,canonicalRole:terminal,entity,siteId:local.siteId,at:local.at,
        level,slot,progressKey:JSON.stringify([planKey,'progress',role,slot])}
      return invoke(row,{ok:true,next:state,events:[],reason:null,receipt},false,order)
    }
    const no=(row,reason,field,recovery='correct_input',absent=false,lookupFields)=>
      invoke(row,{reason,receipt:{field,absent,recovery}},true,null,lookupFields)
    const manifest=(row,reason,field)=>no(row,reason,field,'repair_manifest')
    const version=(row,field,changed)=>no(row,'version_conflict',field,'reopen_matching_world',false,changed)
    const missing=(row,id='test-absent-target')=>no(changeAlias(row,{aliasOf:id}),
      'missing_required_role',home+'aliasOf','restore_required_role')
    const duplicate=row=>manifest(third(row,{id:row.input.entity}),'duplicate_binding','context.plan.bindings[2].id')
    const mixed=(row,at)=>manifest(changeAlias(row,{at}),'duplicate_binding',home+'at')
    const schema=row=>version(replaceInput(row,{schema:2}),'input.schema')
    const invalidLevel=(row,level)=>no(replaceInput(row,{level}),'invalid_level','input.level')
    const invalidSlot=(row,slot)=>no(replaceInput(row,{slot}),'invalid_slot','input.slot')
    steps({yes,no,version,missing,manifest,duplicate,mixed,schema,invalidLevel,invalidSlot})
    assert.deepEqual([summary.accepted,summary.refused,summary.restored],[positive,negative,positive],key)
    seen.push(summary)
  }

  // A01. Decode both original roles, including a truly absent planKey.
  group(({yes,no,missing,duplicate,schema})=>{
    for(const r of [left,right]){
      yes(r)
      const {planKey,...input}=r.input
      no({...r,input},'missing_field','input.planKey','supply_required_field',true)
      missing(r)
      duplicate(r)
      schema(r)
    }
  })

  function seedIdentity(row,seed) {
    const key=JSON.stringify([pair.generator,seed,'world',1])
    return environment(replan(replaceInput({...row,state:{...row.state,planKey:key}},
      {planKey:key}),{seed,key}),{world:{...row.context.world,seed}})
  }

  // A02. Different views retain physical identity. The two additional
  // historical placements are literal measured data from the signed file.
  group(({yes,version,missing,duplicate,schema})=>{
    for(const [r,other] of [[left,right],[right,left]]){
      yes(r)
      version(environment(r,{world:{...r.context.world,seed:other.context.world.seed}}),'context.world.seed')
      missing(r)
      duplicate(r)
      schema(r)
      yes(environment(r,{view:{zoom:18,label:'near'}}))
      yes(environment(r,{view:{zoom:14,label:'remote'}}))
    }
    const siteId='p0/0/0/metro/suspended/stop/0'
    for(const [seed,at] of [
      ['1',[2434.4898577027993,143.50941336730872,-4891.066280657738]],
      ['01',[-79.69910418207982,108.63481351604177,-6.932012159105517]]
    ]){
      const r=seedIdentity(left,seed)
      const [a,b,c]=r.context.plan.bindings
      const entity=JSON.stringify([r.state.planKey,'entity',terminal,0])
      const second=JSON.stringify([r.state.planKey,'entity','test-second-role',1])
      const row=routes(replaceInput(r,{entity}),a,{...b,id:entity,at,siteId},{...c,id:second,at,siteId})
      yes(row)
      missing(row,'no-terminal')
    }
  })

  // A03. A foreign identity may coexist, but cannot satisfy a request.
  function eligibility({yes,version,missing,manifest,no,schema}) {
    const [source,target]=left.context.plan.bindings
    const r=permit(routes(left,{...source,modes:['explore']},target,
      {...right.context.plan.bindings[1],planKey:right.state.planKey}),[alias,terminal])
    const z=permit(routes(right,...right.context.plan.bindings.slice(0,2)),true)
    const [a,b,c]=r.context.plan.bindings
    yes(r)
    version({...r,input:right.input},'input.planKey')
    missing(r,'absent')
    manifest(routes(r,a,b,{...b,role:panel,slot:1}),'duplicate_binding','context.plan.bindings[2].id')
    no(permit(r,[terminal]),'permission_denied','context.permissions.resolveRole','restore_context')
    manifest(environment(r,{mode:'survival'}),'mode_conflict',home+'modes')
    version(replan(r,{version:2}),'context.plan.version')
    version(routes(r,a,{...b,version:2},c),'context.plan.bindings.T011-0001.version')
    yes(z)
    schema(z)
  }
  group(eligibility)
  const [source,target,other]=left.context.plan.bindings
  const base=routes(replaceInput(left,{entity:'terminal'}),source,
    {...target,id:'terminal'},{...other,id:'panel',role:panel})

  // A04. Replay version boundaries including the earlier eligibility set.
  group(api=>{
    const {yes,no,missing,duplicate,schema,mixed,invalidSlot,invalidLevel,version}=api
    const [a,b,c]=base.context.plan.bindings
    yes(base)
    missing(base)
    duplicate(base)
    schema(base)
    mixed(base,[1,2,3])
    invalidSlot(base,65536)
    invalidLevel(base,-32769)
    no(routes(base,a,{...b,planKey:'other-world'},c),'missing_required_role',
      home+'aliasOf','restore_required_role')
    version(base,'context.lookup.planKey',{planKey:'other-world'})
    version(base,'context.lookup.version',{version:2})
    const old=JSON.parse(JSON.stringify(base).split(pair.generator).join('obsolete-generator'))
    const {world,...context}=old.context
    version({...old,context},'context.pair')
    version({...base,state:{...base.state,planKey:'other-world'}},'state.planKey')
    yes(canonical(base))
    eligibility(api)
  })

  // A05. Missing, null and mismatched requests have different receipts.
  const pending=third({...base,state:{...base.state,futureEvents:[{tick:9,id:'pending'}],
    authority:{owner:'host',revision:7}}},{role:'test-second-role',id:'second'})
  group(({yes,no,missing,duplicate,schema,invalidLevel,invalidSlot,manifest})=>{
    const r=pending
    yes(r)
    missing(r)
    duplicate(r)
    schema(r)
    const {role,...input}=r.input
    no({...r,input},'missing_field','input.role','supply_required_field',true)
    const {input:omitted,...without}=r
    no(without,'invalid_input','input','supply_input',true)
    no({...r,input:null},'invalid_input','input')
    no(replaceInput(r,{role:'absent-role'}),'missing_required_role','input.role','restore_required_role')
    invalidLevel(r,-32769)
    invalidSlot(r,65536)
    no(replaceInput(r,{entity:'second'}),'binding_conflict','input.entity','reload_role_binding')
    manifest(changeAlias(r,{aliasOf:alias}),'alias_cycle',home+'aliasOf')
    yes(canonical(r))
  })

  // A06 and A09. Distinct entity records, fresh retries and checkpoint fences.
  const x=permit(use(left,'terminal-a'),[alias,terminal])
  const y=permit(use(right,'terminal-b'),true)
  function pairChecks({yes,missing,manifest,version},saved=false){
    for(const r of [x,y]){
      yes(r)
      if(r===x)missing(r,'absent')
      else manifest(routes(r,...r.context.plan.bindings,{...r.context.plan.bindings[1],
        role:panel,slot:1}),'duplicate_binding','context.plan.bindings[2].id')
      if(saved){
        version(environment(r,{committedVersion:6}),'context.committedVersion')
        yes(canonical(r))
        yes(r)
      }else version(routes({...r,input:{...x.input,schema:2}},...x.context.plan.bindings),'input.schema')
    }
  }
  group(pairChecks)

  // A07. Equal priorities have the same order for all six permutations.
  group(({yes,missing,duplicate,mixed,schema,invalidSlot,invalidLevel})=>{
    const [first,second,third]=base.context.plan.bindings
    const a={...first,priority:1},b={...second,priority:2},c={...third,priority:2}
    const r=routes(base,a,b,c)
    const order=[panel,terminal,alias]
    yes(r,order)
    missing(r)
    duplicate(r)
    mixed(r,[1,2,3])
    schema(r)
    invalidSlot(r,65536)
    invalidLevel(r,-32769)
    yes(canonical(r))
    for(const rows of [[c,b,a],[b,a,c],[c,a,b],[a,c,b],[b,c,a]])yes(routes(r,...rows),order)
    yes(routes(r,a,{...b,priority:3},c),[terminal,panel,alias])
  })

  // A08. Closed integer and seed-length boundaries.
  group(({yes,no,manifest,missing,duplicate,mixed,version,invalidLevel,invalidSlot})=>{
    const r=pending
    const [a,b,c]=r.context.plan.bindings
    yes(r)
    invalidSlot(r,65536)
    for(const level of [-32769,32768,0.5])invalidLevel(r,level)
    for(const slot of [-1,'0'])invalidSlot(r,slot)
    no(replaceInput(r,{schema:-1}),'invalid_schema','input.schema')
    for(const schema of [0,65535])version(replaceInput(r,{schema}),'input.schema')
    no(replaceInput(r,{schema:65536}),'invalid_schema','input.schema')
    manifest(changeAlias(r,{slot:65536}),'invalid_slot','context.plan.bindings[0].slot')
    manifest(routes(r,a,{...b,level:-32769},c),'invalid_level','context.plan.bindings[1].level')
    manifest(third(r,{level:32768}),'invalid_level','context.plan.bindings[2].level')
    missing(r)
    duplicate(r)
    mixed(r,[0,0,0])
    version(replan(r,{version:2}),'context.plan.version')
    version(environment(r,{pair:{...pair,pin:'mismatched-pin'}}),'context.pair')
    yes(canonical(r))
    for(const [level,slot] of [[-32768,0],[32767,65535],[0,1]])
      yes(routes(replaceInput(r,{level,slot}),{...a,slot},{...b,level},c))
    const longest='0123456789'.repeat(8)
    for(const seed of ['', 'a',longest,longest+'0']){
      const edge=seedIdentity(r,seed)
      if(seed.length>=1&&seed.length<=80)yes(edge)
      else no(edge,'invalid_seed','context.plan.seed','reopen_matching_world')
    }
  })
  group(api=>pairChecks(api,true))
  assert.equal(count,131)
  assert.equal(seen.length,9)
  return {count,seen}
}

function checkPublicExamples(pair, service) {
  const from = examples.records[0].context.pair.generator
  const rows = JSON.parse(JSON.stringify(examples.records).split(from).join(pair.generator))
  assert.equal(publicResolveRole, resolveRole)
  assert.ok(Object.isFrozen(resolveRole))
  const keys = []
  for (const {state, input, context, expected, refusals} of rows) {
    const plan = context.plan
    const seed = plan.seed
    const world = {seed, generatorId:pair.generator}
    const trace = []
    const env = {world, pair, plan, lookup(active, role) {
      trace.push(role)
      return service(active, role)
    }}
    const before = JSON.stringify([state,input,plan])
    const result = resolveRole(state, input, env)
    const {index, ...receipt} = result.receipt
    const nextDelta = Object.keys({...state,...result.next})
      .filter(key => JSON.stringify(result.next[key]) !== JSON.stringify(state[key]))
    const {canonicalProgress, ...rest} = expected
    assert.deepEqual({ok:result.ok,nextDelta,events:result.events,reason:result.reason,receipt}, rest)
    assert.deepEqual(trace, [input.role])
    assert.equal(result.next, state)
    keys.push(receipt.planKey)
    assert.deepEqual(Object.keys(index), plan.bindings.map(b => b.role).sort())
    assert.equal(index[input.role], index[receipt.canonicalRole])
    assert.ok(Object.isFrozen(index))
    assert.throws(() => { index[input.role].at[0] = 0 }, TypeError)
    for (const binding of plan.bindings) {
      const target = index[binding.role]
      const next = {...input, role:binding.role, slot:binding.slot, entity:target.entity, level:target.level}
      const value = publicResolveRole(state, next, env)
      assert.equal(value.ok, true)
      assert.deepEqual(value.receipt.at, target.at)
      assert.equal(value.receipt.entity, target.entity)
      if (binding.role === receipt.canonicalRole) {
        assert.equal(value.receipt.progressKey, canonicalProgress)
        assert.notEqual(value.receipt.progressKey, receipt.progressKey)
      }
      assert.equal(value.receipt.progressKey, JSON.stringify([plan.key, 'progress', next.role, next.slot]))
    }
    for (const refusal of refusals) {
      const copy = variant({state,input,context:{plan}},refusal)
      const prior = trace.length
      const bad = resolveRole.checkpoint(copy.state, copy.input, {...env, ...copy.context})
      assert.equal(bad.snapshot, null)
      assert.equal(bad.result.next, copy.state)
      assert.equal(bad.result.reason, refusal.reason)
      assert.equal(bad.result.receipt.field, refusal.field)
      assert.deepEqual(bad.result.events, [])
      assert.equal(trace.length, prior)
    }
    const sourcePlan = structuredClone(plan)
    sourcePlan.bindings[1].source = 'origin/' + seed
    const local = {...env, plan:sourcePlan}
    const inherited = resolveRole(state, input, local)
    assert.equal(inherited.ok, true)
    assert.equal(inherited.receipt.source, sourcePlan.bindings[1].source)
    const forged = resolveRole(state, {...input,source:'foreign/' + seed}, local)
    assert.equal(forged.reason,'binding_conflict')
    assert.equal(forged.receipt.field,'input.source')
    sourcePlan.bindings[0].source = 'conflicting/' + seed
    const prior = trace.length
    const badSource = resolveRole(state,input,local)
    assert.equal(badSource.reason,'duplicate_binding')
    assert.equal(trace.length,prior)
    const interrupted = resolveRole.checkpoint(state, input, env)
    const snapshot = JSON.parse(JSON.stringify(interrupted.snapshot))
    const saved = {...snapshot.context, committedVersion:snapshot.committedVersion,
      savedPair:snapshot.context.pair, pair, lookup:service}
    const resumed = resolveRole(snapshot.state, snapshot.input, saved)
    assert.deepEqual(resumed, result)
    assert.notEqual(resumed.receipt.index,index)
    const stale = resolveRole(snapshot.state, snapshot.input, {...saved, committedVersion:state.revision + 1})
    assert.equal(stale.reason,'version_conflict')
    assert.equal(stale.receipt.field,'context.committedVersion')
    const other = resolveRole(snapshot.state, snapshot.input, {...saved,
      savedPair:{...pair,game:'unrelated-game'}})
    assert.equal(other.receipt.field,'context.savedPair')
    const denied = resolveRole(state,input,{...env, permissions:{resolveRole:[receipt.canonicalRole]}})
    assert.equal(denied.reason,'permission_denied')
    assert.equal(denied.next,state)
    assert.deepEqual(denied.events,[])
    assert.equal(JSON.stringify([state,input,plan]),before)
  }
  assert.equal(keys.length,2)
  assert.notEqual(keys[0],keys[1])
  return keys
}


const pair = {game:'identity-control',atlas:'fixture-atlas',pin:'fixture-atlas',generator:GENERATOR_ID}

test('A-ID.A10 Unrecognised example edits fail before reading the fixture',()=>{
  const inert={get context(){assert.fail('unexpected fixture read')}}
  for(const bad of [null,{}, {path:['context','unknown'],value:1},
    {path:['context','plan','bindings',0,'extra'],value:'other'},
    {path:['context','plan','bindings','0','aliasOf'],value:'other'},
    {path:['input','schema'],value:'2'}, {path:['context','plan','bindings',2,'id'],value:[]},
    {path:['input','schema'],value:2,remove:true}]){
    assert.throws(()=>variant(inert,bad),/Unsupported identity fixture/)
  }
})
test('A-ID.A10 Public identity works with the two approved K02 examples',()=>checkPublicExamples(pair,lookup))
test('A-ID.A10 A01 through A09 preserve lookup, refusal and restore semantics',()=>compactControls(pair,lookup))
