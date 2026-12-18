import assert from 'node:assert/strict';
import test from 'node:test';
import { World, planJourney, planServices, route } from '../src/index.js';
import { journeyInstructions } from '../src/journey.js';
import { centerBox, dist } from '../src/math.js';

const a = [225556.83282789827, -4110.603890849656];
const b = [211185.62242982426, 18702.28156847988];

test('a rider parks at the departure port and finishes the ferry trip on foot', () => {
  const w = new World('Port-7'), opts = { maxSnap: 0.02 };
  const walk = planJourney(w, a, b, opts);
  const trip = planJourney(w, a, b, { ...opts, parkBike: true });
  assert.deepEqual(trip.legs.map(l => l.role), ['park', 'access', 'ride', 'egress']);
  const [bike, apron, ferry, last] = trip.legs;
  assert.equal(bike.mode, 'cycle');
  assert.equal(bike.parking.id, 'cape/5/bym7o9k~bbabb/cycles');
  assert.equal(apron.mode, 'walk');
  assert.equal(apron.ways.at(-1), 'cape/5/waterfront/pier0');
  assert.equal(ferry.line, 'ferry/cape/5~p0/4/0');
  assert.equal(ferry.mode, 'ferry');
  assert.equal(last.mode, 'walk');
  assert.equal(last.ways.at(-1), 'p0/4/0/b1ptm7az~bbbbaab/lot1-1/access');
  for (const [i, next] of trip.legs.slice(1).entries())
    assert.ok(dist(trip.legs[i].p.at(-1),next.p[0])<0.02);
  assert.ok(Math.abs(bike.metres-1132.52)<0.03 && Math.abs(apron.metres-347.99)<0.03);
  assert.ok(Math.abs(walk.legs[0].metres-1391.36)<0.03);
  assert.equal(walk.legs[1].seconds, ferry.seconds);
  assert.equal(walk.legs.at(-1).metres, last.metres);
  assert.ok(walk.seconds-trip.seconds>8*60);
  assert.deepEqual([walk,trip].map(t=>Math.round(t.seconds/60)), [96,87]);
  // The shop door is pedestrian. Allow a vehicle to reach the adjacent
  // street, but never to use the ferry as an imaginary bridge.
  for (const mode of ['walk','drive','cycle','wheelchair'])
    assert.equal(route(w,a,b,{mode,buffer:300,maxSnap:mode==='drive'?20:0.02}),null,mode);
  for (const access of ['wheelchair','cycle'])
    assert.equal(planJourney(w,a,b,{ ...opts,access }),null,access);
  assert.equal(trip.seconds,trip.legs.reduce((n,l)=>n+l.seconds,0));
  const notes=journeyInstructions(trip,n=>Math.round(n)+' m');
  assert.match(notes.steps[0].title,/Cycle.*park/);
  assert.match(notes.steps[1].title,/Walk 348 m/);
  assert.match(notes.wait,/15 min estimated wait and 30 s to park included/);
  assert.equal(planJourney(w,a,b,{ ...opts,parkBike:true,maxCycle:1300 }),null);
  assert.equal(planJourney(w,a,b,{ ...opts,parkBike:true,maxWalk:300 }),null);
  const fs=w.query(centerBox(b,45),19);
  assert.ok(fs.some(f=>f.tags.shop&&f.id.endsWith('lot1-1/business')));
});

test('step-free access begins at the bicycle stand and still checks a real pair of platforms', () => {
  const w = new World('Halcyon');
  const start = [2839.0825959585495, -1482.9396019627652];
  const end = [2769.1331864921563, 182.55739266357423];
  const trip = planJourney(w, start, end, { parkBike:true,access:'wheelchair' });
  const [bike, entrance, train, exit] = trip.legs;
  assert.equal(bike.parking.id, 'p0/0/0/ward/5n~bbabaabaab/cycles');
  assert.equal(entrance.mode, 'wheelchair');
  assert.equal(train.ref, 'M1');
  assert.equal(exit.mode, 'wheelchair');
  assert.equal(entrance.ways.at(-1), train.from.access);
  assert.equal(exit.ways[0], train.to.access);
  for (const face of [train.from, train.to])
    assert.equal(w.query(centerBox(face.p, 55),17).find(f=>f.id===face.fixture).tags.wheelchair,'yes');
});

test('an approach with parking needs an unbroken handover at the actual stand', () => {
  const s=[100,0], end=[1100,0], start=[0,0], rack=[80,0];
  const line={ id:'boat',mode:'ferry',p:[s,end],interval:240,tags:{ bicycle:'no' },
    stops:[{id:'a',p:s,at:0},{id:'b',p:end,at:1000}] };
  const leg=(mode,p,metres,seconds,role)=>({mode,p,metres,seconds,role,snap:[0,0],ways:['way']});
  const bike={ ...leg('cycle',[start,rack],80,46,'park'),parking:{id:'stand',p:rack,seconds:30} };
  const walk=leg('walk',[rack,s],20,15,'egress');
  function ask(first=bike,second=walk) {
    const connect=(a,b,mode,role)=>role==='access' ?
      {mode:'cycle',p:[start,rack,s],legs:[first,second],metres:100,seconds:61,parking:first.parking} :
      leg(mode,[a,b],0,0,role);
    return planServices([line],start,end,{parkBike:true,maxCycle:105,maxAccess:15,maxSnap:0,connect});
  }
  const plan=ask();
  assert.equal(plan.legs.length,4);
  assert.equal(plan.legs[2].mode,'ferry');
  assert.equal(plan.legs[3].mode,'walk');
  assert.equal(ask({...bike,parking:null}),null);
  assert.equal(ask(bike,{...walk,p:[[81,0],s]}),null);
  assert.equal(ask({...bike,mode:'drive'}),null);
  assert.equal(ask(bike,{...walk,mode:'cycle'}),null);
  assert.equal(ask({...bike,seconds:30}),null);
  assert.throws(()=>planJourney(null,a,b,{parkBike:true,access:'cycle'}),/parking/);
  assert.throws(()=>planJourney(null,a,b,{parkBike:true,maxCycle:6201}),/6 km/);
});
