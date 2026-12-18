import test from 'node:test';
import assert from 'node:assert/strict';
import { extract, pathfind, roadGraph, route, World } from '../src/index.js';
import { bounds, line, pad, point } from '../src/math.js';

const way = (id,p,highway,tags={}) => line(id,p,{ highway,...tags });
const exact = { maxSnap:0.01 };
const travel = (features,mode,from=[0,0],to=[100,0]) =>
  pathfind(roadGraph(features,{ mode }),from,to,exact);

test('pedal cycles use a protected alternative when a faster road or short footpath cuts across', () => {
  const p = [[0,0],[100,0]], detour = [[0,0],[0,9],[100,9],[100,0]];
  const route = way('protected',detour,'cycleway',{ foot:'no',vehicle:'no',bicycle:'designated' });
  const direct = way('road',p,'primary',{ maxspeed:'60' });
  const fs = [route,direct];
  const bike = travel(fs,'cycle');
  assert.deepEqual(bike.ways,['protected']);
  assert.equal(bike.metres,118);
  assert.ok(Math.abs(bike.seconds-23.6)<0.01);
  assert.deepEqual(travel(fs,'walk').ways,['road']);
  assert.deepEqual(travel(fs,'drive').ways,['road']);
  assert.deepEqual(travel(fs,'car'),travel(fs,'drive'));
  for (const [highway,tags] of [
    ['motorway',{}],['motorway_link',{}],['trunk',{ motorroad:'yes' }],['track',{ access:'private' }],
    ['residential',{ bicycle:'no' }],['service',{ bicycle:'dismount' }],['service',{ vehicle:'no' }],
    ['footway',{}],['path',{}],['pedestrian',{}],['steps',{ bicycle:'yes' }],['construction',{}]
  ]) {
    const forbidden = way('barred',p,highway,tags);
    assert.equal(travel([forbidden],'cycle'),null,JSON.stringify(forbidden.tags));
    assert.deepEqual(travel([forbidden,route],'cycle').ways,['protected']);
  }
});

test('bicycles obey directional rules, including partial links and signed contraflow', () => {
  const p = [[0,0],[100,0]], a = [27,0], b = [76,0];
  for (const [tags,yes,no] of [
    [{ oneway:'yes' },a,b],
    [{ oneway:'-1' },b,a],
    [{ junction:'roundabout' },a,b],
    [{ 'bicycle:forward':'no' },b,a],
    [{ oneway:'yes','oneway:bicycle':'-1' },b,a]
  ]) {
    const fs = [way('street',p,'residential',tags)];
    assert.equal(travel(fs,'cycle',yes,no).metres,49);
    assert.equal(travel(fs,'cycle',no,yes),null);
  }
  for (const keys of [{ 'oneway:bicycle':'no' },{ cycleway:'opposite_lane' }]) {
    const fs = [way('street',p,'residential',{ oneway:'yes',...keys })];
    assert.equal(travel(fs,'cycle',b,a).metres,49);
    assert.equal(travel(fs,'drive',b,a),null);
  }
});

test('an exact route cannot jump from a disconnected cycle lane to the next parallel street', () => {
  const paths = [
    way('out',[[0,0],[40,0]],'cycleway'),way('in',[[55,0],[100,0]],'cycleway'),
    way('parallel',[[0,6],[100,6]],'residential')
  ];
  assert.equal(pathfind(roadGraph(paths,{ mode:'cycle' }),[0,0],[100,0]),null);
});

test('step-free routing avoids stairs, tight gaps, gradients and raised kerbs', () => {
  const p = [[0,0],[100,0]], ramp = way('ramp',[[0,0],[0,12],[100,12],[100,0]],'footway',{ incline:'4%' });
  for (const [highway,tags] of [
    ['steps',{}],['footway',{ wheelchair:'no' }],['footway',{ wheelchair:'limited' }],
    ['footway',{ width:'0.7' }],['path',{ surface:'sand' }],['footway',{ incline:'-9%' }],
    ['footway',{ incline:'4°' }],['footway',{ kerb:'raised' }]
  ]) {
    const direct = way('short',p,highway,tags);
    assert.equal(travel([direct],'wheelchair'),null,JSON.stringify(tags));
    assert.deepEqual(travel([direct,ramp],'walk').ways,['short']);
    assert.deepEqual(travel([direct,ramp],'wheelchair').ways,['ramp']);
  }
  const crossing = way('crossing',p,'footway',{ footway:'crossing',crossing:'marked' });
  const kerb = tags => point('kerb',[50,0],{ barrier:'kerb',...tags });
  const fs = [ramp,crossing];
  assert.deepEqual(travel([...fs,kerb({kerb:'raised'})],'wheelchair').ways,['ramp']);
  assert.deepEqual(travel([...fs,kerb({height:'0.12'})],'wheelchair').ways,['ramp']);
  assert.deepEqual(travel([...fs,kerb({kerb:'lowered',tactile_paving:'yes'})],'wheelchair').ways,['crossing']);
});

test('the world route asks for passenger links and measures the actual slope of an untagged shortcut', () => {
  const fs = [way('short',[[0,0],[100,0]],'footway'),
    way('level',[[0,0],[0,18],[100,18],[100,0]],'footway')];
  const world = {
    query:(box,z,options) => {assert.equal(options.walkAccess,true); return fs},
    groundAt:(x,y) => Math.max(0,7-Math.hypot(x-50,y)*0.6)
  };
  assert.deepEqual(route(world,[0,0],[100,0],{ ...exact,mode:'walk' }).ways,['short']);
  const stepFree = route(world,[0,0],[100,0],{ ...exact,mode:'wheelchair' });
  assert.deepEqual(stepFree.ways,['level']);
  assert.equal(stepFree.metres,136);
  assert.ok(stepFree.seconds>travel(fs,'walk').seconds);
});

test('the step-free route turns along both pavements to reach a marked crossing', () => {
  const a = [0,-6], b = [0,6];
  const fs = [
    way('busy',[[-90,0],[90,0]],'primary'),
    way('side street',[[0,-90],[0,90]],'residential'),
    ...[-6,6].map(y => way('walk'+y,[[-90,y],[90,y]],'footway',{ footway:'sidewalk' }))
  ];
  assert.equal(travel(fs,'walk',a,b).metres,12);
  assert.equal(travel(fs,'wheelchair',a,b),null);
  const link = way('zebra',[[38,-6],[38,0],[38,6]],'footway',{ footway:'crossing',crossing:'marked' });
  const trip = travel([...fs,link],'wheelchair',a,b);
  assert.equal(trip.metres,88);
  assert.deepEqual(trip.ways,['walk-6','zebra','walk6']);
  const raised = point('lip',[38,6],{ barrier:'kerb','kerb:height':'55 mm' });
  assert.equal(travel([...fs,link,raised],'wheelchair',a,b),null);
});

test('step-free bridge routes measure the deck above the valley and respect the slope on it', () => {
  const a = [0,0], b = [100,0];
  const deck = way('bridge',[a,b],'footway',{ bridge:'yes' });
  deck.structure = { a,b,start:22,end:26 };
  const options = { mode:'wheelchair', groundAt:x => Math.abs(x-50) };
  assert.equal(pathfind(roadGraph([deck],options),a,b,exact).metres,Math.hypot(100,4));
  deck.structure.end = 16;
  assert.equal(pathfind(roadGraph([deck],options),a,b,exact),null);
});

test('an inaccessible boarding point never snaps onto a parallel public route', () => {
  const pad = point('pad',[15,0],{ railway:'platform',wheelchair:'limited' });
  const access = way('platform',[[15,0],[15,9]],'footway',{ wheelchair:'limited' });
  access.boarding = pad.id;
  const path = way('path',[[0,9],[80,9]],'footway');
  const graph = roadGraph([path,pad,access],{ mode:'wheelchair' });
  assert.equal(pathfind(graph,pad.p[0],path.p[0]),null);
  assert.equal(pathfind(graph,path.p[0],pad.p[0]),null);
});

test('a local step-free trip surveys only relevant edges and checks both partial snaps', () => {
  const fs = [
    way('near',[[0,0],[100,0]],'footway'),
    way('spur',[[0,0],[0,100]],'footway'),
    way('distant',[[500,-800],[500,800]],'footway')
  ];
  const world = {
    query:() => fs,
    groundAt:(x,y) => {
      assert.ok(x<500,'unvisited neighbourhood');
      return 0.10*y;
    }
  };
  const opts = { ...exact,mode:'wheelchair' };
  assert.equal(route(world,[15,0],[50,0],opts).metres,35);
  assert.equal(route(world,[0,35],[50,0],opts),null);
  assert.equal(route(world,[50,0],[0,35],opts),null);
});

test('the same city street offers both a pedal and a level route in both directions after export', () => {
  const world = new World('Survey-8412b356');
  const a = [-147112.029686,279422.890444], b = [-147252.385268,279449.975166];
  const data = extract(world,pad(bounds([a,b]),85),{ zoom:17 });
  for (const mode of ['cycle','wheelchair']) {
    const opts = { ...exact,mode,buffer:200 };
    const graph = roadGraph(data.features,{ mode,noded:true,groundAt:world.groundAt.bind(world) });
    for (const [from,to] of [[a,b],[b,a]]) {
      const live = route(world,from,to,opts), saved = pathfind(graph,from,to,opts);
      assert.ok(live && saved);
      assert.ok(Math.abs(live.metres-146.825)<0.01);
      assert.ok(Math.abs(live.metres-saved.metres)<0.01);
      assert.deepEqual(live.ways,saved.ways);
      assert.ok(mode==='cycle' ? live.seconds<35 : live.seconds>140);
    }
  }
});
