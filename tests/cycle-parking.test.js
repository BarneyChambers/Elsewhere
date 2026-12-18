import test from 'node:test';
import assert from 'node:assert/strict';
import { parkingJourney } from '../src/cycle-parking.js';
import { line } from '../src/math.js';

const a = [0,0], b = [1320,0], stand = [1200,180], gate = [1100,180];
const rack = { id:'stands',name:'Jubilee Green',p:stand };
const detached = { id:'private',name:'Private yard',p:[1310,5] };
const path = (id, p, highway, tags = {}) => line(id, p, { highway, ...tags });
const fs = [
  path('housing', [a,[0,180]], 'residential'),
  path('cycle-route', [[0,180],gate], 'cycleway', { ref:'C338', oneway:'yes' }),
  path('park-access', [gate,stand], 'cycleway'),
  path('public', [stand,[1320,180]], 'footway'),
  path('work', [[1320,180],b], 'footway', { access:'customers' }),
  path('motorway', [a,stand], 'motorway'),
  path('factory', [a,detached,b], 'service', { access:'private' })
];
const sample = (features=fs,racks=[detached,rack]) => ({
  nearby:()=>racks,
  query:()=>features
});
const opts = { maxSnap:0.02 };

test('a trip from housing to a workplace includes public parking and a separate walk', () => {
  const plan = parkingJourney(sample(),a,b,opts);
  assert.equal(plan.parking.id,rack.id);
  const [cycle,walk] = plan.legs;
  assert.equal(cycle.mode,'cycle');
  assert.equal(walk.mode,'walk');
  assert.deepEqual(cycle.ways,['housing','cycle-route','park-access']);
  assert.deepEqual(walk.ways,['public','work']);
  assert.deepEqual(cycle.p.at(-1),stand);
  assert.deepEqual(walk.p[0],stand);
  assert.deepEqual(plan.p[0],a);
  assert.deepEqual(plan.p.at(-1),b);
  assert.equal(plan.metres,1680);
  assert.equal(plan.seconds,cycle.seconds+walk.seconds);
  assert.ok(plan.parking.seconds>0);
});

test('a bike cannot be ridden through a closed gate or left at a missing stand', () => {
  for (const remove of ['cycle-route','park-access','work','public'])
    assert.equal(parkingJourney(sample(fs.filter(f=>f.id!==remove)),a,b,opts),null);
  assert.equal(parkingJourney(sample(fs,[]),a,b,opts),null);
  const privateStand = { ...rack,feature:{ bikeStand:true,tags:{ access:'private' } } };
  assert.equal(parkingJourney(sample(fs,[privateStand]),a,b,opts),null);
  assert.equal(parkingJourney(sample(),a,b,{ ...opts,maxWalk:200 }),null);
  const blocked = fs.map(f=>f.id==='cycle-route' ? { ...f,tags:{ ...f.tags,bicycle:'no' } } : f);
  assert.equal(parkingJourney(sample(blocked),a,b,opts),null);
});

test('invalid parking requests fail before the first search', () => {
  assert.throws(()=>parkingJourney(null,[0,NaN],b),/finite/);
  assert.throws(()=>parkingJourney(null,a,[7000,0]),/6.2 km/);
  assert.throws(()=>parkingJourney(null,a,b,{ maxWalk:0 }),/1400/);
  assert.throws(()=>parkingJourney(null,a,b,{ maxSnap:-1 }),/non-negative/);
  assert.throws(()=>parkingJourney(null,a,b,{ buffer:NaN }),/positive/);
});
