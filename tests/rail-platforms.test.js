import test from 'node:test';
import assert from 'node:assert/strict';
import { World, extract, pathfind, roadGraph, route, toOSM } from '../src/index.js';
import { centerBox, dist, line, point, segDist2 } from '../src/math.js';
import { corridorIndex } from '../src/blocks.js';
import { metroLayout } from '../src/metro.js';
import { transport } from '../src/network.js';
import { coastalPlaces } from '../src/coast.js';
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

for (const [id,centre,layout,lines] of [
  ['p0/0/-2/station',[5410.615,-96626.059],'terminus',1],
  ['p0/1/-1/station',[37434.744,-43897.829],'interchange',3]
]) test('ordinary '+layout+' lists only the services calling at its public face', () => {
  const w = new World('Halcyon'), fs = w.query(centerBox(centre,80),18);
  const station = fs.find(f => f.id === id);
  const pad = fs.find(f => f.id === id+'/platform');
  const walk = fs.find(f => f.id === id+'/access');
  const edge = fs.find(f => f.id === pad.id+'/edge');
  const record = station.railStop;
  assert.equal(record.layout,layout);
  assert.equal(record.calls.length,lines);
  assert.equal(new Set(record.calls.map(c => c.line)).size,lines);
  assert.deepEqual(record.calls,pad.railStop.calls);
  assert.equal(pad.railStop.number,'1');
  assert.equal(pad.tags.wheelchair,walk.tags.wheelchair);
  assert.ok(['yes','limited'].includes(pad.tags.wheelchair));
  assert.equal(edge.tags.railway,'platform_edge');
  assert.equal(edge.tags.tactile_paving,'yes');
  assert.equal(record.platforms[0].access,walk.id);
  assert.deepEqual(record.platforms[0].p,pad.p[0]);
  const entry = new World(w.seed).query(centerBox(pad.p[0],0.2),17).find(f => f.id === pad.id);
  assert.deepEqual(entry,pad);
  for (const call of record.calls) {
    const route = transport(w,centerBox(centre,55),0).find(f => f.id === call.line);
    assert.ok(route?.tags.railway === 'rail');
    assert.equal(call.next,call.destination);
    assert.equal(call.destination,(call.sign > 0 ? route.to : route.from) + '/station');
    assert.equal(call.direction,route.terminalNames[call.sign > 0 ? 1 : 0]);
  }
});

test('a cut-off coastal fragment cannot sell a ticket to the next headland', () => {
  const a = point('cape/0/halt',[0,0],{ railway:'station', train:'yes', name:'Quay' });
  const b = point('cape/1/halt',[2000,0],{ railway:'station', train:'yes', name:'Bay' });
  const track = (id,p) => line(id,p,{ railway:'rail', usage:'branch' });
  const full = track('branch',[[0,0],[1100,6],[2000,0]]);
  const catalogue = (...lines) => railwayServices({ network: [...lines,a,b] });
  assert.equal(catalogue(track('west',[[0,0],[900,0]]),track('east',[[930,0],[2000,0]])).length,0);
  const [service] = catalogue(full);
  assert.deepEqual(service.stops.map(s => s.id),[a.id,b.id]);
  assert.ok(service.stops[1].at > 2000);
  b.tags.access = 'private';
  assert.equal(catalogue(full).length,0);
});

test('the Claymoor halt clears both tracks on the bend and reaches the street', () => {
  const w = new World('Halcyon'), town = coastalPlaces(w).find(t => t.id === 'cape/2');
  const fs = w.query(centerBox(town.stop,170),19);
  const station = fs.find(f => f.id === town.id+'/halt'), record = station.railStop;
  const pad = record.platforms[0], walk = fs.find(f => f.id === pad.access);
  const edge = fs.find(f => f.id === pad.id+'/edge');
  assert.equal(station.tags.name,'Claymoor');
  assert.equal(record.layout,'halt');
  assert.deepEqual(record.calls.map(c => c.next).sort(),['cape/1/halt','cape/3/halt']);
  assert.equal(edge.railStop.size,6);
  for (const call of record.calls) {
    const track = fs.find(f => f.id === call.line);
    const gap = p => Math.sqrt(Math.min(...track.p.slice(1).map((b,i) => segDist2(p,track.p[i],b))));
    assert.ok(Math.abs(gap(pad.p)-5)<0.01);
    assert.ok(edge.p.every(p => gap(p)>3));
  }
  for (const [a,b] of [[walk.p[0],pad.p],[pad.p,walk.p[0]]])
    assert.ok(route(w,a,b,exact)?.ways.includes(pad.access));
});
