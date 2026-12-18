import test from 'node:test';
import assert from 'node:assert/strict';
import { line, length } from '../src/math.js';
import { journeyInstructions, planServices, serviceTime } from '../src/journey.js';
import { servicePlatform } from '../src/rail-platforms.js';
import { roadGraph, pathfind } from '../src/path.js';

const a = [0,0], b = [4150,150];
const way = (id,p,tags={}) => line(id,p,{ highway:'footway', ...tags });
const ways = [
  way('home',[a,[50,0]],{ access:'customers' }),
  way('level',[[2050,0],[2050,85],[2150,85],[2150,150]]),
  way('steps',[[2050,0],[2150,150]],{ highway:'steps' }),
  way('shop',[[4100,150],b],{ access:'customers' })
];
const service = (id,points,tags={}) => ({
  id,name:id+' line',ref:id,mode:'rail',interval:600,p:points,tags,
  stops:points.map((p,i)=>({ id:id+i,name:'Stop '+id+i,p,at:length(points.slice(0,i+1)) }))
});
const red = service('R',[[50,0],[1050,0],[2050,0]]);
const gold = service('G',[[4100,150],[3100,150],[2150,150]]);
function plan(lines,fs=ways,opts={}) {
  const mode = opts.access || 'walk', graph = roadGraph(fs,{ mode });
  return planServices(lines,a,b,{
    maxAccess:280,maxTransfer:360,maxSnap:0.01,...opts,
    connect:(from,to) => pathfind(graph,from,to,{ maxSnap:0.01 })
  });
}

test('the passenger walks to the right platform, changes lines and reaches a shop door', () => {
  const trip = plan([red,gold]);
  assert.equal(trip.changes,1);
  assert.deepEqual(trip.legs.map(l=>l.role),['access','ride','transfer','ride','egress']);
  const [walk,first,transfer,last,finish] = trip.legs;
  assert.deepEqual(walk.ways,['home']);
  assert.deepEqual(transfer.ways,['steps']);
  assert.deepEqual(finish.ways,['shop']);
  assert.deepEqual(first.stops.map(s=>s.id),['R0','R1','R2']);
  assert.deepEqual(last.stops.map(s=>s.id),['G2','G1','G0']);
  assert.equal(first.sign,1);
  assert.equal(last.sign,-1);
  assert.equal(first.direction,'Stop R2');
  assert.equal(last.direction,'Stop G0');
  assert.equal(first.seconds,serviceTime('rail',2000,2)+300);
  assert.equal(trip.wait,600);
  assert.ok(Math.abs(trip.seconds-trip.legs.reduce((total,leg)=>total+leg.seconds,0))<0.01);
  assert.deepEqual(trip.p[0],a);
  assert.deepEqual(trip.p.at(-1),b);
  for(let i=1;i<trip.legs.length;i++)
    assert.deepEqual(trip.legs[i-1].p.at(-1),trip.legs[i].p[0]);
  assert.doesNotThrow(()=>structuredClone(trip));
});

test('a step-free change of train uses the ramp and fails if a necessary platform is unavailable', () => {
  const trip = plan([red,gold],ways,{ access:'wheelchair' });
  assert.deepEqual(trip.legs[2].ways,['level']);
  assert.equal(plan([red,gold],ways.filter(f=>f.id!=='level'),{ access:'wheelchair' }),null);
  const entrance = ({stop}) => stop.id==='G2' ? null : { p:stop.p };
  assert.equal(plan([red,gold],ways,{ entrance }),null);
  assert.equal(plan([red,gold],ways.filter(f=>f.id!=='home')),null);
});

test('an exact transfer cannot jump a missing bridge or cut through private land', () => {
  const privateWalk = way('private',[[2050,0],[2150,150]],{ access:'private' });
  const ends = [...ways.filter(f=>['home','shop'].includes(f.id)),privateWalk];
  assert.equal(plan([red,gold],ends),null);
  assert.equal(plan([red,gold],ends.concat(ways[1])).changes,1);
  for (const tags of [{ access:'private' },{ usage:'industrial' },{ service:'yard' },{ passenger:'no' }])
    assert.equal(plan([red,{ ...gold,tags }]),null);
});

test('the best itinerary accounts for both service intervals and the measured transfer walk', () => {
  const direct = service('Express',[[50,0],[4100,150]]);
  assert.equal(plan([red,gold,direct]).changes,0);
  const infrequent = { ...direct,interval:3600 };
  assert.equal(plan([red,gold,infrequent]).changes,1);
  const fallback = plan([red,gold,infrequent],ways.filter(f=>['home','shop'].includes(f.id)));
  assert.equal(fallback.changes,0);
  assert.equal(fallback.legs[1].wait,1800);
});

test('a sign-specific platform is resolved only for a departure or an arrival actually used', () => {
  const seen = [];
  function entrance({stop,sign,boarding}){
    seen.push([stop.id,sign,boarding]);
    return { p:stop.p, platform:sign<0?'2':'1', access:stop.id+'/walk' };
  }
  const trip = plan([red,gold],ways,{ entrance });
  assert.equal(trip.legs[1].from.platform,'1');
  assert.equal(trip.legs[3].to.platform,'2');
  assert.deepEqual(seen,[['R0',1,true],['R2',1,false],['G2',-1,true],['G0',-1,false]]);
});

test('skip closed calls, respect one-way services and fail closed at a removed platform', () => {
  const express = { ...red,stops:red.stops.map((s,i)=>i===1?{...s,closed:true}:s) };
  const trip = plan([express,gold]);
  assert.deepEqual(trip.legs[1].stops.map(s=>s.id),['R0','R2']);
  assert.equal(trip.legs[1].seconds,serviceTime('rail',2000,1)+300);
  assert.equal(plan([{ ...red,oneway:-1 },gold]),null);
  assert.equal(plan([red,{ ...gold,oneway:true }]),null);
  assert.equal(plan([red,gold],ways,{ maxTransfer:170 }),null);
  assert.equal(plan([red,gold],ways,{ maxAccess:45 }),null);
  const entrance = ({stop}) => ({ p:stop.id==='G2'?[2150,151]:stop.p });
  assert.equal(plan([red,gold],ways,{ entrance }),null);
});

test('explicit carriage permission is required for taking a bicycle aboard', () => {
  const roads = ways.map(f=>({ ...f,tags:{highway:'cycleway'} }));
  const options = { access:'cycle' };
  const withBikes = { ...red,tags:{ bicycle:'yes' } };
  assert.equal(plan([withBikes,gold],roads,options),null);
  const ferry = { ...gold,mode:'ferry',tags:{ bicycle:'yes' } };
  const trip = plan([withBikes,ferry],roads,options);
  assert.equal(trip.legs[3].mode,'ferry');
  assert.equal(trip.legs[4].mode,'cycle');
  assert.equal(plan([withBikes,ferry],roads.slice(1),options),null);
  assert.throws(()=>plan([red,{ ...gold,interval:-60 }]), /interval/);
  assert.throws(()=>plan([red,{ ...gold,stops:gold.stops.slice().reverse() }]), /order/);
});

test('the map and game agree where to board and how long each change takes', () => {
  const entrance = ({stop,sign}) => ({ p:stop.p,platform:sign<0?'2':'1' });
  const planData = plan([red,gold],ways,{ entrance });
  const notes = journeyInstructions(planData,m=>Math.round(m)+' m');
  assert.equal(notes.lines,'R → G');
  assert.match(notes.changes,/1 change/);
  assert.match(notes.wait,/10 min/);
  assert.match(notes.steps[0].title,/Walk 50 m to Stop R0/);
  assert.match(notes.steps[1].title,/R towards Stop R2/);
  assert.match(notes.steps[1].detail,/Stop R0 · platform 1 → Stop R2 · platform 1/);
  assert.match(notes.steps[1].detail,/2 stops.*every 10 min/);
  assert.match(notes.steps[2].title,/Change.*180 m to Stop G2/);
  assert.match(notes.steps[3].detail,/platform 2/);
  assert.match(notes.steps[4].title,/Walk 50 m to destination/);
  assert.deepEqual(notes.steps[1].p,red.stops[0].p);
  assert.deepEqual(notes.steps[4].p,b);
});

test('a terminus has one arrival face but the reverse ticket cannot board there', () => {
  const left = { id:'left',calls:[{ line:'R',sign:-1 }] };
  const right = { id:'right',calls:[{ line:'R',sign:1 }] };
  assert.equal(servicePlatform([left,right],'R',1,true),right);
  assert.equal(servicePlatform([left,right],'R',-1,false),left);
  assert.equal(servicePlatform([left],'R',1,true),left);
  assert.equal(servicePlatform([left],'R',1,false),undefined);
  assert.equal(servicePlatform([left,right],'G',1,true),undefined);
});

test('route geometry, boardings and times must be finite and match the ordered stops', () => {
  const moved = red.stops.map((s,i)=>i===1?{...s,p:[s.p[0],s.p[1]+30]}:s);
  assert.throws(()=>plan([{ ...red,stops:moved },gold]), /alignment/);
  assert.throws(()=>plan([{ ...red,p:[] },gold]), /alignment/);
  assert.throws(()=>serviceTime('rail',NaN), /distance/);
  assert.throws(()=>serviceTime('rail',500,0), /stop/);
  assert.throws(()=>serviceTime('other',500), /Unknown/);
});
