import test from 'node:test';
import assert from 'node:assert/strict';
import { line } from '../src/math.js';
import { driveDirection, roadToll, postedSpeed, travelLanes } from '../src/traffic-rules.js';
import { pathfind, roadGraph, route, toStreets } from '../src/path.js';
import { streetPatch, StreetNetwork } from '../src/traffic-network.js';

const road = (id,p,tags) => line(id,p,{ highway:'secondary', ...tags });
const exact = { maxSnap:0.01 };
const trip = (graph,x,y) => pathfind(graph,[x,0],[y,0],exact);
const liveAndSaved = features => [roadGraph(features),JSON.parse(JSON.stringify(toStreets({features})))];
function drivers(features) {
  const network = new StreetNetwork();
  network.attach('block',streetPatch(features,[-150,-150,400,400]));
  return [...network.edges.values()];
}

test('partial and complete segments keep their directional limits in the router, exported graph and traffic', () => {
  const t = { lanes:'3', 'lanes:forward':'2', 'lanes:backward':'1', maxspeed:'36', 'maxspeed:backward':'72' };
  const f = road('rise',[[0,0],[100,0],[170,0],[300,0]],t);
  assert.equal(travelLanes(f.tags),2);
  assert.equal(travelLanes(f.tags,true),1);
  assert.equal(postedSpeed(f.tags,true),72);
  for (const graph of liveAndSaved([f])) {
    assert.ok(graph.edges.every(e=>e.reverseSeconds===e.seconds/2));
    for (const [x,y] of [[12,254],[19,79],[0,300],[100,214]]) {
      assert.ok(Math.abs(trip(graph,x,y).seconds-(y-x)/10)<1e-7);
      assert.ok(Math.abs(trip(graph,y,x).seconds-(y-x)/20)<1e-7);
    }
  }
  const traffic = drivers([f]);
  assert.equal(traffic.length,6);
  for (const lane of traffic) {
    assert.equal(lane.limit,lane.u[0]>0?10:20);
    assert.ok(lane.offset>3&&lane.offset<lane.width/2-1);
  }
});

test('a private, closed or opposing road cannot become an alternate driving direction', () => {
  const pair = [[0,0],[100,0]],a = 20,b = 70;
  for (const tags of [
    { access:'private',motor_vehicle:'yes' },{ vehicle:'private' },{ motor_vehicle:'private' },
    { motorcar:'no' },{ highway:'construction' },{ highway:'proposed' },
    { oneway:'-1','motor_vehicle:backward':'no' }
  ]) {
    const f = road('closed',pair,tags);
    assert.equal(driveDirection(f.tags),undefined);
    assert.equal(drivers([f]).length,0);
    for (const graph of liveAndSaved([f])) {
      assert.equal(trip(graph,a,b),null);
      assert.equal(trip(graph,b,a),null);
    }
  }
  for (const [tags,sign] of [
    [{ junction:'roundabout' },1],[{ 'lanes:forward':'0' },-1],
    [{ 'motor_vehicle:backward':'private' },1],[{ 'vehicle:forward':'no' },-1],
    [{ oneway:'-1',lanes:'2','maxspeed:backward':'54' },-1]
  ]) {
    const f = road('entry',pair,tags);
    assert.equal(driveDirection(f.tags),sign);
    const [edge,...rest] = drivers([f]);
    assert.equal(rest.length,0);
    assert.equal(edge.u[0],sign);
    if (tags.lanes) {
      assert.ok(edge.offset>1.4);
      assert.equal(edge.limit,15);
    }
    for (const graph of liveAndSaved([f])) {
      assert.equal(!!trip(graph,a,b),sign===1);
      assert.equal(!!trip(graph,b,a),sign===-1);
    }
    const parallel = road('parallel',[[0,6],[100,6]]);
    for (const graph of liveAndSaved([f,parallel])) {
      assert.equal(!!pathfind(graph,[a,0],[b,0]),sign===1);
      assert.equal(!!pathfind(graph,[b,0],[a,0]),sign===-1);
    }
  }
});

test('connected destination roads admit a real arrival but never a drive-through shortcut', () => {
  const features = [
    road('west',[[-50,0],[0,0]]),
    road('entrance',[[0,0],[50,0]],{access:'destination'}),
    road('parking',[[50,0],[100,0]],{motor_vehicle:'customers'}),
    road('east',[[100,0],[150,0]]),
    road('public',[[0,0],[0,40],[100,40],[100,0]])
  ];
  for (const graph of liveAndSaved(features)) {
    assert.deepEqual(trip(graph,-30,130).ways,['west','public','east']);
    assert.deepEqual(trip(graph,130,-30).ways,['east','public','west']);
    assert.deepEqual(trip(graph,-30,79).ways,['west','entrance','parking']);
    assert.deepEqual(trip(graph,79,-30).ways,['parking','entrance','west']);
  }
  for (const graph of liveAndSaved([features[1],features[2],features[0],features[3],features[4]])) {
    assert.deepEqual(trip(graph,0,100).ways,['public']);
    assert.deepEqual(trip(graph,100,0).ways,['public']);
  }
  assert.ok(drivers(features).every(e=>!['parking','entrance'].includes(e.way)));
});

test('avoiding marked tolls removes the charged direction only', () => {
  const features = [
    road('toll',[[0,0],[100,0]],{toll:'yes','toll:backward':'no'}),
    road('outer',[[0,0],[0,40],[100,40],[100,0]])
  ];
  const world = { query:()=>features };
  assert.ok(roadToll(features[0].tags));
  assert.ok(!roadToll(features[0].tags,true));
  const drive = (a,b,avoidTolls) => route(world,[a,0],[b,0],{...exact,avoidTolls});
  assert.deepEqual(drive(0,100,false).ways,['toll']);
  assert.deepEqual(drive(0,100,true).ways,['outer']);
  assert.deepEqual(drive(100,0,true).ways,['toll']);
});
