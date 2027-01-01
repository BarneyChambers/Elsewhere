import test from "node:test"
import assert from 'node:assert/strict'
import {resolveRole, publicResolveRole} from '../src/world-depth/id/owner/index.js'
import {GENERATOR_ID} from '../src/revision.js'
import examples from '../src/world-depth/id/examples.json' with {type:'json'}

import {resolveRole as lookup} from '../src/world-depth/resolve.js'
import A01 from './role-identity/A01.json' with {type:'json'}
import A02 from './role-identity/A02.json' with {type:'json'}
import A03 from './role-identity/A03.json' with {type:'json'}
import A04 from './role-identity/A04.json' with {type:'json'}
import A05 from './role-identity/A05.json' with {type:'json'}
import A06 from './role-identity/A06.json' with {type:'json'}
import A07 from './role-identity/A07.json' with {type:'json'}
import A08 from './role-identity/A08.json' with {type:'json'}
import A09 from './role-identity/A09.json' with {type:'json'}
import manifest from './role-identity/manifest.json' with {type:'json'}
import observations from './role-identity/observations.json' with {type:'json'}

// The companion verifies each original byte stream before use. Import all
// nine complete files here. Check the path, submission and expected decisions
// against their accepted provenance before decoding any of their commands.
const provenance=[
  ['A-ID.A01','d68b8c8d0db1a1f9b4e1e8cc3ea24ed9c53d3cfb91ade6dacb96fa2725e4dd36',2,8,41,7766],
  ['A-ID.A02','b9c3d88cf35593c8a5e2e7efeadd442086e6b2855055863b3de3f124ec7af08b',8,10,60,12732],
  ['A-ID.A03','c71920b9f2861e7b1bd136f2cd0cab3d7e0ce745238953449086486e5abe6757',2,8,64,7485],
  ['A-ID.A04','c4524ecb0c02351c0a5ddbbf95d588bdca7b193e1eaae2cf89a32bf5c5f7b4ad',4,19,71,11508],
  ['A-ID.A05','57b24d5d5fa37284b45f6309e95d2f1e204fb1078112d36e6eed1a6a242e0fd5',2,11,68,6388],
  ['A-ID.A06','9d92dd2da663563a647a2db52a0c7bf79cae1d35082b2b84dbbbfe41a77b1f61',2,4,70,7212],
  ['A-ID.A07','8fe9c9328eff7f2eb08394d6880538b03802df6499ef4cb0024c90f4fe398233',8,6,83,4852],
  ['A-ID.A08','b229d28d157ec869859a185699b396c8e1ee97dff4fc06335b4d8e3f0b65d9fa',7,20,84,8492],
  ['A-ID.A09','743144d6db4eac6aeb43ea249992ac380d8d809ac6a3d14ca320e366db33c93a',6,4,86,6350],
]

function readVectors(){
  const vectors=[A01,A02,A03,A04,A05,A06,A07,A08,A09]
  assert.equal(manifest.resolverSha256,'f70b9c43bf1c12510149686a027b8cc0d34721afca6c8068f28bf8760737b272')
  assert.equal(manifest.schema,1)
  assert.equal(vectors.length,provenance.length)
  assert.equal(manifest.controls.length,provenance.length)
  const files=[]
  for(const [i,record] of manifest.controls.entries()){
    const [key,digest,accepted,refused,submission,size]=provenance[i]
    const name='evidence/A/'+key+'/vector.json'
    assert.equal(record.ticket,key)
    assert.equal(record.original,name)
    assert.equal(record.file,key.slice(-3)+'.json')
    assert.equal(record.sha256,digest)
    assert.deepEqual([record.accepted,record.refused,record.restored],[accepted,refused,accepted])
    assert.equal(record.submission,submission)
    assert.equal(record.size,size)
    const vector=vectors[i]
    assert.equal(vector.ticket,key)
    assert.equal(vector.version,1)
    files.push([name,vector])
  }
  return Object.fromEntries(files)
}

// Only the typed variants in the signed files are supported. The labels
// never select an object property. Build a fresh ordinary value for each call.
function rejectedInput() { throw new TypeError('Unsupported identity fixture') }
function variant(row,test) {
  const plain=x=>x!==null&&typeof x==='object'&&Object.getPrototypeOf(x)===Object.prototype
  const own=(x,k)=>Object.hasOwn(x,k)
  if(!plain(test)||!own(test,'path')||!Array.isArray(test.path)||
     !test.path.every(k=>typeof k==='string'||Number.isInteger(k)))rejectedInput()
  const label=JSON.stringify(test.path)
  const remove=own(test,'remove')
  if(remove?(test.remove!==true||own(test,'value')):!own(test,'value'))rejectedInput()
  const v=test.value
  const number=Number.isFinite(v)
  const text=typeof v==='string'
  const point=p=>Array.isArray(p)&&p.length===3&&p.every(Number.isFinite)
  const cloned=()=>structuredClone(row)
  let r
  if(remove){
    if(label==='["input"]'){
      const {input,...rest}=cloned()
      return rest
    }
    if(label==='["input","role"]'){
      const result=cloned()
      const {role,...input}=result.input
      return {...result,input}
    }
    rejectedInput()
  }
  switch(label){
    case '["input"]':
      if(v!==null)rejectedInput()
      return {...cloned(),input:null}
    case '["input","role"]':
      if(!text)rejectedInput()
      r=cloned(); r.input.role=v; return r
    case '["input","entity"]':
      if(!text)rejectedInput()
      r=cloned(); r.input.entity=v; return r
    case '["input","slot"]':
      if(!number&&v!=='0')rejectedInput()
      r=cloned(); r.input.slot=v; return r
    case '["input","level"]':
      if(!number)rejectedInput()
      r=cloned(); r.input.level=v; return r
    case '["input","schema"]':
      if(!Number.isSafeInteger(v))rejectedInput()
      r=cloned(); r.input.schema=v; return r
    case '["context","mode"]':
      if(!text)rejectedInput()
      r=cloned(); r.context.mode=v; return r
    case '["context","world","seed"]':
      if(!text)rejectedInput()
      r=cloned(); r.context.world.seed=v; return r
    case '["context","pair","pin"]':
      if(!text)rejectedInput()
      r=cloned(); r.context.pair.pin=v; return r
    case '["context","permissions","resolveRole"]':
      if(!Array.isArray(v)||!v.every(s=>typeof s==='string'))rejectedInput()
      r=cloned(); r.context.permissions.resolveRole=v.slice(); return r
    case '["context","plan","version"]':
      if(!number)rejectedInput()
      r=cloned(); r.context.plan.version=v; return r
    case '["context","plan","bindings",0,"aliasOf"]':
      if(!text)rejectedInput()
      r=cloned(); r.context.plan.bindings[0].aliasOf=v; return r
    case '["context","plan","bindings",0,"slot"]':
      if(!number)rejectedInput()
      r=cloned(); r.context.plan.bindings[0].slot=v; return r
    case '["context","plan","bindings",0,"at"]':
      if(!point(v))rejectedInput()
      r=cloned(); r.context.plan.bindings[0].at=v.slice(); return r
    case '["context","plan","bindings",1,"level"]':
      if(!number)rejectedInput()
      r=cloned(); r.context.plan.bindings[1].level=v; return r
    case '["context","plan","bindings",1,"version"]':
      if(!number)rejectedInput()
      r=cloned(); r.context.plan.bindings[1].version=v; return r
    case '["context","plan","bindings",2,"level"]':
      if(!number)rejectedInput()
      r=cloned(); r.context.plan.bindings[2].level=v; return r
    case '["context","plan","bindings",2,"id"]':
      if(!text)rejectedInput()
      r=cloned(); r.context.plan.bindings[2].id=v; return r
    case '["context","plan","bindings",2]':
      if(!plain(v)||Object.keys(v).length!==6||
         ![v.role,v.id,v.siteId].every(s=>typeof s==='string')||
         ![v.slot,v.level].every(Number.isInteger)||!point(v.at))rejectedInput()
      r=cloned()
      r.context.plan.bindings[2]={role:v.role,id:v.id,siteId:v.siteId,slot:v.slot,level:v.level,at:v.at.slice()}
      return r
    default: rejectedInput()
  }
}

function reordered(sequence,rows) {
  if(!Array.isArray(sequence)||!Array.isArray(rows)||rows.length!==3)rejectedInput()
  const [a,b,c]=rows
  switch(JSON.stringify(sequence)){
    case '[2,1,0]':return [c,b,a]
    case '[1,0,2]':return [b,a,c]
    case '[2,0,1]':return [c,a,b]
    case '[0,2,1]':return [a,c,b]
    case '[1,2,0]':return [b,c,a]
    default: rejectedInput()
  }
}

function checkTypes(){
  const untouched={input:{slot:0},context:{plan:{bindings:[]}}}
  const prior=structuredClone(untouched)
  for(const test of [
    {path:['unrecognised'],value:'x'},
    {path:['input','extra'],value:3},
    {path:['input','slot'],value:false},
    {path:['input','slot'],remove:true},
    {path:['context','plan','bindings',5,'level'],value:1},
    {path:['context','plan','bindings',0,'at'],value:[0,2]},
    {path:['context','plan','bindings',2],value:null}
  ]) assert.throws(()=>variant(untouched,test),/Unsupported identity fixture/)
  assert.throws(()=>reordered([1,2,3],[1,2,3]),/Unsupported identity fixture/)
  assert.deepEqual(untouched,prior)
}

// The signed vectors refer to their historical generator. Rebind only
// typed world tuples, including the nested keys of entity and progress IDs.
// Leave the original vectors, role names, placements and decisions intact.
function forGenerator(value,to,from=examples.records[0].context.pair.generator) {
  return JSON.parse(JSON.stringify(value,(field,item)=>{
    if(typeof item!=='string'||!item.includes(from))return item
    if((field==='generator'||field==='generatorId')&&item===from)return to
    if(!['key','planKey','entity','id','progressKey','canonicalProgress','value'].includes(field))
      rejectedInput()
    const id=JSON.parse(item)
    const nested=id[0]!==from
    const world=nested?JSON.parse(id[0]):id
    assert.deepEqual(world,[from,world[1],'world',1])
    const key=JSON.stringify([to,world[1],'world',1])
    if(!nested)return key
    assert.ok(id[1]==='entity'||id[1]==='progress')
    return JSON.stringify([key,...id.slice(1)])
  }))
}

function replaySiblings(files, examples, pair, service) {
  const clone = value => JSON.parse(JSON.stringify(value))
  const active = value => forGenerator(value,pair.generator)
  const records = active(examples.records)
  const seen = []
  let count = 0
  for (const name of Object.keys(files).sort()) {
    const key = name.split('/')[2]
    const current = active(files[name])
    const summary = {key, accepted:0, refused:0, restored:0, decisions:[]}
    function control(row) {
      const example = records.find(sample => sample.context.plan.seed === row.seed)
      const context = clone(row.context ?? example.context)
      context.pair = {...pair}
      context.world ??= {seed:context.plan.seed, generatorId:pair.generator}
      return clone({state:row.state, input:row.input, context})
    }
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
        const saved = resolveRole.checkpoint(state, input, options)
        assert.equal(saved.snapshot, null, key)
        assert.deepEqual(saved.result,answer,key)
        if (['missing_required_role','duplicate_binding','permission_denied','mode_conflict'].includes(bad.reason))
          assert.equal(calls.length, 0, key)
        // Some pre-A05 rows specified only the field. Compare every
        // archived value and require complete recovery even for those rows.
        assert.deepEqual(Object.keys(answer.receipt).sort(), ['absent','field','recovery'])
        assert.equal(typeof answer.receipt.absent, 'boolean')
        assert.ok(answer.receipt.recovery && Object.isFrozen(answer.receipt))
        if (bad.receipt?.recovery) assert.deepEqual(answer.receipt,bad.receipt,key)
        if (bad.receipt?.absent!==undefined) assert.equal(answer.receipt.absent,bad.receipt.absent,key)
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
    function change(row, test) {
      if (!test || typeof test!=='object' || Array.isArray(test))rejectedInput()
      if (Object.hasOwn(test,'path')) return invoke(variant(row,test), test, true)
      const shape=Object.keys(test).sort().join(',')
      if(!['expected,input','expected,input,state','context,expected,input,state',
           'context,expected,input','bindings,expected,input'].includes(shape))rejectedInput()
      if(!test.input || typeof test.input!=='object' || Array.isArray(test.input))rejectedInput()
      const copy = clone(row)
      if (test.state) copy.state = clone(test.state)
      if (test.context) {
        copy.context = clone(test.context)
        copy.context.pair = {...pair}
        copy.context.world ??= clone(row.context.world)
      }
      copy.input = clone(test.input)
      if (test.bindings) {
        if(!Array.isArray(test.bindings))rejectedInput()
        copy.context.plan.bindings = clone(test.bindings)
      }
      invoke(copy, test, true)
    }
    const controls = current.state ? [current] : current.controls
    const list = [...controls, ...(current.archived ?? []), ...(Array.isArray(current.recovery) ? current.recovery : [])]
    for (const sample of list) {
      const row = control(sample)
      const prior = invoke(row, sample.expected, false, sample.order)
      for (const test of [sample.rejection, sample.invalid, ...(sample.refusals ?? []),
        ...(sample.cases ?? []), ...(sample === current ? sample.controls ?? [] : [])]) {
        if (test) change(row, test)
      }
      if (current.conflict) change(row, current.conflict)
      if (current.stale) {
        invoke({...row, context:{...row.context, committedVersion:current.stale.committedVersion}},
          current.stale, true)
      }
      if (sample.view) {
        for (const view of [sample.view.before, sample.view.after])
          invoke({...row, context:{...row.context, view}}, sample.expected)
      }
      if (sample.boundaries) {
        const tests = sample.boundaries
        const foreign = 'other-world'
        const wrong = clone(row)
        wrong.context.plan.bindings[1].planKey = foreign
        invoke(wrong, tests.foreignBinding, true)
        invoke(row, tests.foreignLookup, true, null, {planKey:foreign})
        invoke(row, tests.lookupVersion, true, null, {version:tests.lookupVersion.value})
        const old = forGenerator(row,tests.generator.value,pair.generator)
        const {world,...saved}=old.context
        invoke({...old,context:saved}, tests.generator, true)
        invoke({...row,state:{...row.state,planKey:foreign}}, tests.state, true)
      }
      const laterRoles = sample.following ?? [sample.canonical ?? sample.followup].filter(Boolean)
      for (const later of laterRoles) {
        const next = invoke({...row, input:{...row.input, ...later}})
        assert.equal(next.receipt.entity, prior.receipt.entity)
        assert.equal(next.receipt.progressKey === prior.receipt.progressKey, later.role === row.input.role)
      }
      for (const permutation of sample.permutations ?? []) {
        const other = clone(row)
        other.context.plan.bindings = reordered(permutation,row.context.plan.bindings)
        invoke(other, sample.expected, false, sample.order)
      }
      if (sample.priorityChange) {
        const {index, value, order} = sample.priorityChange
        if(index!==1||!Number.isSafeInteger(value))rejectedInput()
        const changed = clone(row)
        changed.context.plan.bindings[1].priority = value
        invoke(changed, sample.expected, false, order)
      }
      for (const fields of sample.valid ?? []) {
        const {slot, level} = fields.input
        if(!Number.isSafeInteger(slot)||!Number.isSafeInteger(level))rejectedInput()
        const edge=clone(row)
        edge.context.plan.bindings[0].slot = edge.input.slot = slot
        edge.context.plan.bindings[1].level = edge.input.level = level
        const result = invoke(edge)
        assert.deepEqual({slot:result.receipt.slot, level:result.receipt.level}, fields.receipt)
      }
      for (const example of sample.seeds ?? []) {
        const {seed} = example
        if(typeof seed!=='string')rejectedInput()
        const edge = clone(row)
        const id = JSON.stringify([pair.generator,seed,'world',1])
        edge.context.plan.seed = edge.context.world.seed = seed
        edge.context.plan.key = edge.state.planKey = edge.input.planKey = id
        const result = invoke(edge, example.ok ? null : example, !example.ok)
        if (example.ok) assert.equal(result.receipt.planKey, id)
      }
    }
    seen.push(summary)
  }
  assert.equal(seen.length, 9)
  return {count, seen}
}

function checkPublicExamples(pair, service) {
  const rows = forGenerator(examples.records,pair.generator)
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
test('A-ID.A10 signed records reject unsupported variants before use',checkTypes)
test('A-ID.A10 real role resolution and restart',()=>checkPublicExamples(pair,lookup))
test('A-ID.A10 checks 131 owner decisions against nine signed source files',()=>{
  const files=readVectors()
  const before=JSON.stringify(files)
  const result=replaySiblings(files,examples,pair,lookup)
  assert.equal(result.count,131)
  assert.equal(JSON.stringify(files),before)
  for(const [i,summary] of result.seen.entries()){
    const [key,,accepted,refused]=provenance[i]
    assert.equal(summary.key,key)
    assert.deepEqual([summary.accepted,summary.refused,summary.restored],[accepted,refused,accepted])
  }
  return result
})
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

test('A-ID.A10 distinguishes pair.generator from world.generatorId before lookup or checkpoint',()=>{
  for(const {state,input,context:{plan}} of forGenerator(examples.records,GENERATOR_ID)){
    const world={seed:plan.seed,generatorId:GENERATOR_ID}
    let calls=0
    const env={plan,pair,world,lookup(active,role){calls++; return lookup(active,role)}}
    const wrongPair={...pair,generator:'previous-generator'}
    const wrongWorld={...world,generatorId:'previous-generator'}
    for(const [fault,field] of [
      [{pair:wrongPair},'context.pair.generator'],
      [{world:wrongWorld},'context.world.generatorId']
    ]){
      const options={...env,...fault}
      const before=JSON.stringify([state,input,options])
      const count=calls
      const denied=resolveRole(state,input,options)
      assert.deepEqual(denied,{ok:false,next:state,events:[],reason:'version_conflict',
        receipt:{field,absent:false,recovery:'reopen_matching_world'}})
      assert.equal(denied.next,state)
      const failed=publicResolveRole.checkpoint(state,input,options)
      assert.equal(failed.snapshot,null)
      assert.deepEqual(failed.result,denied)
      assert.equal(failed.result.next,state)
      assert.equal(calls,count)
      assert.equal(JSON.stringify([state,input,options]),before)
      const resumed=resolveRole(state,input,env)
      assert.equal(resumed.ok,true)
      assert.equal(resumed.next,state)
      assert.equal(resumed.receipt.planKey,plan.key)
      assert.equal(calls,count+1)
    }
  }
})

// The original generated endpoints logged complete receipts and their own
// recovery barriers. The matching game test compares the eight fresh reads.
test('four station endpoints preserve both ordinary world receipts across interruption',()=>{
  const {log,registration,receipts,observations:rows}=observations
  const original=JSON.parse(receipts['0'].planKey)[0]
  assert.equal(log,'e280cfb60cb14573934209d8100f49d287ba599bd582171a1220d511a2d1f296')
  assert.equal(registration,'183cccfd0d10a263c32b76ce1225c07cfda452a74b13045ce5f420fe6ee8209c')
  assert.equal(rows.length,8)
  for(const seed of ['0','00']){
    const current=rows.filter(row=>row.seed===seed)
    assert.deepEqual(current.map(row=>row.consumer),['atlas','worker','inspector','host'])
    const receipt=forGenerator(receipts[seed],GENERATOR_ID,original)
    assert.deepEqual(JSON.parse(receipt.planKey),[GENERATOR_ID,seed,'world',1])
    assert.deepEqual(JSON.parse(receipt.progressKey),[receipt.planKey,'progress',receipt.role,receipt.slot])
    assert.deepEqual(JSON.parse(receipt.entity),[receipt.planKey,'entity',receipt.canonicalRole,receipt.slot])
    assert.notEqual(receipt.role,receipt.canonicalRole)
    assert.equal(receipt.siteId,receipt.canonicalRole)
    assert.equal(receipt.at.length,3)
    assert(receipt.at.every(Number.isFinite))
    for(const row of current){
      assert.equal(row.receipt,current[0].receipt)
      assert.equal(row.replay,row.receipt)
      assert.equal(row.saved,row.reopened)
      assert.equal(row.resumed,row.repeat)
      assert.deepEqual(row.failures,[
        ['missing_required_role','context.plan.bindings.'+receipt.role+'.aliasOf',row.receipt],
        ['duplicate_binding','context.plan.bindings[0].id',row.receipt]
      ])
    }
  }
  assert.notDeepEqual(receipts['0'].at,receipts['00'].at)
  assert.notEqual(receipts['0'].progressKey,receipts['00'].progressKey)
})
