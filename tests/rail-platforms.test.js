import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, pathfind, roadGraph, route, toOSM } from '../src/index.js';
import { centerBox, dist, line, point, segDist2 } from '../src/math.js';
import { corridorIndex } from '../src/blocks.js';
import { metroLayout } from '../src/metro.js';
import { railBoarding, railwayServices } from '../src/rail-platforms.js';
import { walkConnection } from '../src/topology.js';

const exact = { mode: 'walk', maxSnap: 0.02, buffer: 300 };
test('service order follows the alignment across missing stops and ignores diagram order', () => {
  const w = new World('Halcyon'), m = metroLayout(w,w.home);
  const services = railwayServices(m);
  assert.deepEqual(railwayServices({ network: m.network, stops: m.stops.slice().reverse() }),services);
  const first = services.find(l => l.ref === 'M1');
  assert.equal(first.stops.length,24);
  assert.deepEqual(first.stops.slice(0,5).map(s => s.id.split('/').at(-1)),
    ['stop2','stop6','stop10','stop14','stop22']);
  assert.ok(first.stops.every((s,i) => !i || s.at > first.stops[i-1].at));
  const stop = first.stops[0];
  const station = w.query(centerBox(stop.p,1),17).find(f => f.id === stop.id).railStop;
  assert.equal(station.layout,'terminus');
  assert.equal(station.platforms.length,1);
  assert.equal(station.calls[0].destination,first.stops.at(-1).id);
});

for (const [seed,id,centre] of [
  ['Halcyon','p0/0/0/metro/transit0.0/stop6',[5473.225,-23918.731]],
  ['Survey-5e84131d','p0/0/0/metro/transit4.0/stop82',[6522.635,-9271.424]],
  ['tidal-5','bay/metro/transit8.0/stop90',[44697.528,318218.029]]
]) test(seed+' through trains have separately routed edges on opposite sides of one track', () => {
  const w = new World(seed), box = centerBox(centre,270);
  const fs = w.query(box,19), rail = fs.find(f => f.id === id).railStop;
  assert.equal(rail.layout,'through');
  assert.equal(rail.platforms.length,2);
  assert.deepEqual(rail.platforms.map(p => p.calls[0].sign).sort(),[-1,1]);
  assert.ok(dist(...rail.platforms.map(p => p.p)) >= 9.99);
  const data = extract(w,box), xml = toOSM(data).split('\n');
  const graph = roadGraph(data.features,{ mode:'walk', noded:true });
  const drive = roadGraph(fs);
  assert.equal(xml.filter(l => l.includes('k="railway" v="platform_edge"')).length,2);
  const fresh = new World(seed);
  for (const pad of rail.platforms) {
    const marker = fs.find(f => f.id === pad.id), edge = fs.find(f => f.id === pad.id+'/edge');
    const walk = fs.find(f => f.id === pad.access);
    assert.equal(marker.tags.local_ref,pad.number);
    assert.equal(edge.tags.tactile_paving,'yes');
    assert.equal(pad.calls.length,1);
    assert.ok(Math.abs(Math.sqrt(segDist2(pad.p,...edge.p))-1.5)<0.001);
    assert.deepEqual(walk.p[0],pad.p);
    assert.ok(!drive.edges.some(e => e.way === walk.id));
    assert.deepEqual(fresh.query(centerBox(pad.p,0.1),17).find(f => f.id === pad.id),marker);
    assert.deepEqual(fresh.query(centerBox(walk.p.at(-1),0.1),16).find(f => f.id === walk.id),walk);
    for (const [a,b] of [[pad.p,walk.roadAnchor],[walk.roadAnchor,pad.p]]) {
      for (const trip of [route(fresh,a,b,exact),pathfind(graph,a,b,exact)]) {
        assert.ok(trip?.ways.includes(walk.id),pad.id);
        assert.ok(dist(trip.p[0],a)<0.02 && dist(trip.p.at(-1),b)<0.02);
      }
    }
    assert.deepEqual(walkConnection(walk).p.at(-1),walk.roadAnchor);
  }
  const result = fresh.nearby(rail.platforms[0].p,'station',{ radius:0.5 })[0];
  assert.equal(result?.id,id);
  assert.deepEqual(result.p,rail.platforms[0].p);
  assert.ok(dist(result.feature.p[0],centre)<0.01);
});

test('the regional hub in Northwick has all five real services and a usable public entrance', () => {
  const w = new World('Halcyon'), centre = w.home.stop, id = w.home.id+'/station';
  const fs = w.query(centerBox(centre,245),19), station = fs.find(f => f.id === id);
  const {layout,calls,platforms} = station.railStop;
  assert.equal(layout,'interchange');
  assert.deepEqual(calls.map(c => c.direction).sort(),['Goldmere','Goldwall','Henborough','Millhead','Roseton']);
  const pad = platforms[0], link = fs.find(f => f.id === pad.access);
  assert.ok(dist(centre,pad.p) > 5);
  assert.ok(route(w,link.roadAnchor,pad.p,exact)?.ways.includes(link.id));
  assert.deepEqual(w.nearby(pad.p,'station',{radius:0.1})[0].p,pad.p);
});

test('a lone rail marker, private driveway or severed public street never supplies a platform', () => {
  const w = new World('Halcyon'), box = centerBox([0,0],280);
  const track = line('train',[[-190,0],[0,0],[190,0]],{railway:'rail'});
  const stop = point('train/stop0',[0,0],{railway:'station',train:'yes'});
  const other = point('train/stop1',[190,0],{railway:'station',train:'yes'});
  function attempt(access,half=180,stops=[stop,other]) {
    const street = line('road',[[-half,40],[half,40]],{highway:'residential',access});
    const network = [track,street];
    return railBoarding(w,stop,railwayServices({network,stops}),network,corridorIndex(network,box),[]);
  }
  assert.equal(attempt('private').record.blocked,'no public street');
  assert.equal(attempt('customers').record.blocked,'no public street');
  assert.equal(attempt('yes',20).record.blocked,'no public street');
  assert.equal(attempt('yes',180,[stop]).record.blocked,'no passenger service');
  assert.equal(attempt('yes').record.platforms.length,1);
});
