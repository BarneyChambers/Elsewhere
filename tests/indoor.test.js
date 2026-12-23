import test from 'node:test';
import assert from 'node:assert/strict';
import { line, point, polygon } from '../src/math.js';
import { indoorGraph, indoorRoute } from '../src/indoor.js';
import { journeyInstructions } from '../src/journey.js';

// The street and upstairs corridor overlap in plan. The stairs are
// faster on foot, while a user avoiding steps must return by the lift.
const start = [-15,0], end = [20,0], stair = [4,0], lift = [0,12];
const door = point('entrance', [0,0], { indoor:'door', door:'hinged', level:'0', access:'yes', width:'1.5' });
const corridor = (id, level, p, tags = {}) => line(id,p,{
  highway:'corridor', indoor:'corridor', level:String(level), access:'yes', ...tags
});
const ground = corridor('reception',0,[[0,0],stair]);
const rooms = corridor('rooms',1,[[0,0],end]);
const landing = (level,p,y) => ({level,p,y});
const stairs = line('front-flight',[stair,[7,3],[10,0]],{
  highway:'steps', indoor:'yes', level:'0;1', step_count:'22', ref:'W'
},{landings:[landing(0,stair,48),landing(1,[10,0],51.6)]});
const elevator = point('lift',lift,{ highway:'elevator', wheelchair:'yes', ref:'B', level:'0;1' },{
  landings:[landing(0,lift,48),landing(1,lift,51.6)]
});
const base = [
  line('street',[start,[0,0]],{highway:'footway'}),door,ground,rooms,
  corridor('foyer',0,[[0,0],lift]),corridor('gallery',1,[lift,[0,0]]),
  // A landing cannot be inferred where the middle of a flight crosses
  // a corridor, even at an exact shared vertex.
  corridor('isolated',1,[[7,3],[7,8]]),
  corridor('private',1,[[10,0],[10,-8]],{access:'private'}),
  stairs,elevator
];
const options = {endLevel:1,maxSnap:0.01};
const remove = (...ids) => base.filter(f=>!ids.includes(f.id));

test('a public staircase joins only its two real landings and preserves the bend', () => {
  const graph = indoorGraph(base);
  const trip = indoorRoute(graph,start,end,options);
  assert.equal(trip.mode,'indoor');
  assert.deepEqual(trip.legs.map(l=>l.role),['approach','stairs','exit']);
  assert.deepEqual(trip.legs[1].p,stairs.p);
  assert.deepEqual(trip.legs[0].ways,['street','reception']);
  assert.deepEqual(trip.legs[2].ways,['rooms']);
  assert.equal(trip.legs[1].from.level,0);
  assert.equal(trip.legs[1].to.level,1);
  assert.equal(trip.legs[1].steps,22);
  const directions = journeyInstructions(trip,d=>Math.round(d)+' m');
  assert.equal(directions.lines,'G → +1');
  assert.equal(directions.changes,'Stairs W');
  assert.equal(directions.steps[1].title,'Stairs W ↑ +1');
  assert.match(directions.steps[1].detail,/22 steps/);
  assert.ok(Math.abs(trip.metres-29-Math.hypot(2*Math.hypot(3,3),3.6))<0.01);
  const reverse = indoorRoute(JSON.parse(JSON.stringify(graph)),end,start,{ startLevel:1,maxSnap:0.01 });
  assert.deepEqual(reverse.legs[1].p,stairs.p.slice().reverse());
  assert.equal(reverse.legs[1].from.level,1);
  assert.equal(reverse.legs[1].to.level,0);
  assert.equal(journeyInstructions(reverse,String).steps[1].title,'Stairs W ↓ G');
  for (const target of [[7,8],[10,-8]]) assert.equal(indoorRoute(graph,start,target,options),null);
  assert.equal(indoorRoute(indoorGraph(remove('lift','front-flight')),start,end,options),null);
  assert.equal(indoorRoute(graph,start,end,{...options,endLevel:2}),null);
});

test('a surveyed lift can change floor without changing map position', () => {
  const graph = indoorGraph(base,{mode:'wheelchair'});
  const trip = indoorRoute(graph,start,end,options);
  assert.equal(trip.access,'wheelchair');
  assert.deepEqual(trip.legs.map(l=>l.role),['approach','lift','exit']);
  const [before,change,after] = trip.legs;
  assert.deepEqual(before.ways,['street','foyer']);
  assert.deepEqual(after.ways,['gallery','rooms']);
  assert.equal(change.fixture,elevator.id);
  assert.equal(change.code,'B');
  assert.deepEqual(change.from.p,lift);
  assert.deepEqual(change.to.p,lift);
  assert.equal(change.metres,3.6);
  assert.ok(change.seconds>change.metres);
  assert.equal(trip.seconds,before.seconds+change.seconds+after.seconds);
  const same = indoorRoute(graph,lift,lift,options);
  assert.equal(same.legs[0].metres,0);
  assert.equal(same.legs[2].metres,0);
  assert.equal(same.metres,change.metres);
  assert.equal(same.seconds,change.seconds);
  assert.equal(indoorRoute(indoorGraph(remove('lift'),{mode:'wheelchair'}),start,end,options),null);
});

test('locked doors, narrow cars, missing platforms and unsupported changes do not create access', () => {
  const wheel = {mode:'wheelchair'};
  const find = (fs,opts=wheel) => indoorRoute(indoorGraph(fs,opts),start,end,options);
  for (const tags of [{locked:'yes'},{access:'private'},{width:'0.72'},{wheelchair:'no'}])
    assert.equal(find([...remove('lift'),{...elevator,tags:{...elevator.tags,...tags}}]),null);
  assert.equal(find([...remove('lift'),{...elevator,landings:elevator.landings.slice(0,1)}]),null);
  assert.equal(find([...remove('front-flight','lift'),{...stairs,landings:undefined}],{mode:'walk'}),null);
  assert.equal(find(base,{closed:[door.id]}),null);
  assert.equal(find([...remove('entrance'),{...door,tags:{...door.tags,locked:'yes'}}],{mode:'walk'}),null);
  assert.throws(()=>indoorGraph(base,{mode:'drive'}),/pedestrian/);
  assert.throws(()=>indoorRoute(indoorGraph(base),start,end,{endLevel:NaN}),/finite/);
});

test('a moving stair takes walkers only in the surveyed direction', () => {
  const up = {...stairs,tags:{...stairs.tags,conveying:'forward'}};
  const graph = indoorGraph([...remove('front-flight','lift'),up]);
  const trip = indoorRoute(graph,start,end,options);
  assert.equal(trip.legs[1].role,'escalator');
  assert.equal(journeyInstructions(trip,String).steps[1].title,'Escalator W ↑ +1');
  assert.equal(indoorRoute(graph,end,start,{startLevel:1,maxSnap:.01}),null);
  assert.equal(indoorRoute(indoorGraph([...remove('front-flight','lift'),up],{mode:'wheelchair'}),start,end,options),null);
});

test('a room is accessible only through a public opening on its own floor', () => {
  const room = polygon('waiting-room',[[11,-4],[15,-4],[15,4],[11,4]],{
    indoor:'room', access:'yes', name:'Waiting room', level:'1'
  });
  const open = point('west-door',[11,0],{ indoor:'door',door:'sliding',level:'1',width:'1.4' });
  const fs = [...base,room,open];
  const route = (features,closed=[]) => indoorRoute(indoorGraph(features,{mode:'wheelchair',closed}),
    start,[13,0],options);
  const path = route(fs);
  assert.equal(path.legs.at(-1).level,1);
  assert.ok(path.p.some(([x,y])=>x===11 && y===0));
  assert.equal(route([...base,room]),null);
  assert.equal(route([...base,room,{...open,tags:{...open.tags,level:'0'}}]),null);
  assert.equal(route([...base,room,{...open,tags:{...open.tags,width:'0.7'}}]),null);
  assert.equal(route(fs,[open.id]),null);
  assert.equal(route(fs,[room.id]),null);
  assert.equal(indoorRoute(indoorGraph(fs),start,end,options),null,'no unsurveyed east door');
});

test('closing a door preserves the passage on both sides without a snap past the barrier', () => {
  const p = [0,0];
  const approach = corridor('hall',0,[[-6,0],[6,0]]);
  const wall = line('partition',[[0,-2],[0,2]],{ indoor:'wall',level:'0' });
  const fs = [approach,wall,door];
  const closed = indoorGraph(fs,{closed:['entrance']});
  const elsewhere = indoorGraph([approach,{...wall,tags:{...wall.tags,level:'1'}}]);
  const west = [-5,0], east = [5,0];
  assert.deepEqual(indoorRoute(indoorGraph(fs),west,east).p,[west,p,east]);
  assert.equal(indoorRoute(closed,west,east),null);
  assert.equal(indoorRoute(closed,[-.2,1],east),null);
  assert.equal(indoorRoute(indoorGraph([approach,wall]),west,east),null);
  assert.equal(indoorRoute(elsewhere,west,east).metres,10);
  for (const sign of [-1,1]) {
    const sameSide = indoorRoute(closed,[5*sign,0],[sign,0]);
    assert.ok(Math.abs(sameSide.metres-4)<1e-6);
    assert.ok(sameSide.legs.every(l=>l.level===0));
  }
});

test('a nearby public path cannot serve a point behind a room wall', () => {
  const room = polygon('store',[[0,0],[4,0],[4,4],[0,4]],{ indoor:'room',access:'private',level:'0' });
  const path = corridor('outside',0,[[-8,-1],[7,-1]]);
  const wall = line('wall',[[0,0],[4,0]],{ indoor:'wall',level:'0' });
  for (const boundary of [room,wall]) {
    const graph = JSON.parse(JSON.stringify(indoorGraph([path,boundary])));
    assert.equal(indoorRoute(graph,[-6,-1],[2,1]),null);
    assert.equal(indoorRoute(graph,[2,1],[-6,-1]),null);
    assert.equal(indoorRoute(graph,[-6,-1],[2,-1]).metres,8);
  }
});

test('cutting a stair flight or removing its step survey disconnects its floors', () => {
  for (const flight of [
    { ...stairs,p:stairs.p.slice(0,2) },
    { ...stairs,tags:{...stairs.tags,step_count:''} },
    { ...stairs,landings:[stairs.landings[0],{...stairs.landings[1],y:NaN}] },
    { ...stairs,landings:[stairs.landings[0],{...stairs.landings[1],y:48}] }
  ]) {
    const graph = indoorGraph([...remove('lift','front-flight'),flight]);
    assert.equal(indoorRoute(graph,start,end,options),null);
  }
});

test('both route profiles accept a vertical journey and share distance rules', async () => {
  const { routeLimit, usableRoute } = await import('../src/routing.js');
  const p = [1, 2], floors = { startLevel: 0, endLevel: 1 };
  assert.ok(usableRoute({ mode: 'indoor', p: [p], legs: [{}, { role: 'lift' }, {}] }));
  assert.equal(usableRoute({ mode: 'walk', p: [p] }), false);
  for (const profile of ['field', 'atlas']) {
    assert.match(routeLimit(p, [1300, 2], { floors }, profile), /1.2 km/);
    assert.equal(routeLimit(p, [35000, 2], { mode: 'transit' }, profile), '');
    assert.match(routeLimit(p, [7100, 2], { mode: 'park' }, profile), /6.2 km/);
  }
  assert.equal(routeLimit(p, [7000, 2], {}, 'atlas'), '');
  assert.match(routeLimit(p, [7000, 2], {}, 'field'), /World Atlas/);
});
