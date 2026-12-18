import assert from 'node:assert/strict';
import test from 'node:test';
import { World, roadGraph, pathfind, extract, toOSM, streetPatch } from '../src/index.js';
import { centerBox, dist, length, area, segDist2, sub, cross } from '../src/math.js';

const seeds = ['Aviation-c1cfcef3ed','Aviation-2b3123d8fa'];
const exact = { maxSnap:0.01 };
const stop = (arm,inbound) => inbound ? arm.p[1] : arm.p.at(-2);

// Both mirrored airport layouts circulate in the same physical direction.
// The two public forecourt loops remain one-way at opposite connectors.
for (const seed of seeds) test(seed+' terminal distributor has six directional lanes and four crossings', () => {
  const world = new World(seed), site = world.startingFacilities().find(s=>s.terminal);
  const ring = site.roads.find(f=>f.tags.junction === 'roundabout');
  assert.ok(ring,'no terminal roundabout');
  const centre = ring.rotary.centre;
  assert.equal(ring.tags.oneway,'yes');
  assert.equal(ring.tags.lanes,'1');
  assert.equal(ring.tags.foot,'no');
  assert.deepEqual(ring.p[0],ring.p.at(-1));
  assert.ok(area(ring.p)<0);
  assert.ok(Math.abs(length(ring.p)-32*Math.PI)<0.5);
  const arms = site.roads.filter(f=>f.rotary?.kind === 'arm');
  const incoming = arms.filter(f=>f.rotary.inbound);
  const outgoing = arms.filter(f=>!f.rotary.inbound);
  assert.equal(incoming.length,3);
  assert.equal(outgoing.length,3);
  const drive = roadGraph(site.roads);
  const ringEdges = drive.edges.filter(e=>e.way === ring.id);
  assert.equal(ringEdges.length,ring.p.length-1);
  assert.ok(ringEdges.every(e=>e.oneway));
  for (const f of arms) {
    const joins = f.rotary.inbound ? f.p.at(-1) : f.p[0];
    assert.ok(ring.p.some(p=>p[0] === joins[0] && p[1] === joins[1]));
    const shared = drive.nodes.find(n=>dist(n.p,joins)<0.001);
    assert.equal(shared.next.length,f.rotary.inbound?1:2);
    assert.equal(f.tags.oneway,'yes');
    assert.ok(f.tags.destination);
  }
  for (const a of incoming) for (const b of outgoing) {
    const trip = pathfind(drive,stop(a,true),stop(b,false),exact);
    assert.deepEqual(trip.ways,[a.id,ring.id,b.id]);
    assert.ok(trip.p.every(p=>dist(p,centre)>15.7));
    assert.ok(trip.metres>45);
    const back = pathfind(drive,stop(b,false),stop(a,true),exact);
    // At the two-way seam an out-and-back is short. In either case a
    // return trip starts away from the ring and ends driving towards it.
    assert.ok(dist(back.p[1],b.p.at(-1))<0.001);
    assert.ok(dist(back.p.at(-2),a.p[0])<0.001);
    for(const route of [trip,back])for(let i=1;i<route.p.length;i++){
      const p=route.p[i-1],q=route.p[i];
      if(Math.max(dist(p,centre),dist(q,centre))<16.01)
        assert.ok(cross(sub(p,centre),sub(q,centre))<0,'reversed across the ring');
    }
  }

  const paths = site.roads.filter(f=>f.rotary?.kind === 'crossing');
  assert.equal(paths.length,4);
  const walk = roadGraph(site.roads,{mode:'wheelchair',groundAt:world.groundAt.bind(world)});
  for (const f of paths) {
    const crosses = site.features.filter(g=>g.tags.highway==='crossing' && g.rotary?.road===f.id);
    assert.equal(crosses.length,f.rotary.split?2:1);
    for (const x of crosses) {
      const p = x.p[0];
      assert.ok(f.p.some(q=>dist(q,p)<0.001));
      assert.ok(arms.some(a=>a.p.some(q=>dist(q,p)<0.001)));
      assert.ok(dist(p,centre)>28);
    }
    for (const p of [f.p,f.p.slice().reverse()]) {
      const route = pathfind(walk,p[0],p.at(-1),exact);
      assert.deepEqual(route.ways,[f.id]);
    }
  }
  const islands = site.features.filter(f=>f.rotary?.kind==='island');
  assert.equal(islands.length,5);
  for (const f of islands){
    for (const p of f.p) for (const way of [ring,...arms]) for(let j=1;j<way.p.length;j++)
      assert.ok(segDist2(p,way.p[j-1],way.p[j])>1.95**2);
  }
  const sidewalks = site.roads.filter(f=>f.rotary && f.tags.highway==='footway');
  const start = sidewalks.find(f=>f.id.endsWith('/gate/join')).p[0];
  const end = sidewalks.find(f=>f.id.endsWith('/spine/transfer')).p.at(-1);
  for(const mode of ['walk','cycle','wheelchair']){
    const graph = roadGraph(sidewalks,{mode});
    for(const [p,q] of [[start,end],[end,start]]){
      const trip = pathfind(graph,p,q,exact);
      assert.ok(trip?.ways.some(id=>id.endsWith('/crossing')));
      assert.ok(trip.p.every(p=>dist(p,centre)>28));
    }
  }
  const feet = roadGraph(site.roads,{mode:'walk'});
  for(const terminal of site.aviation.terminals){
    for(const [p,q] of [[site.gate,terminal.arrival.walk],[terminal.arrival.walk,site.gate]]){
      const trip = pathfind(feet,p,q,exact);
      assert.ok(trip?.ways.some(id=>id.endsWith('/spine/transfer')));
      assert.ok(trip.p.every(p=>dist(p,centre)>28));
    }
  }
  const box = centerBox(centre,68);
  const model = extract(world,box);
  const osm = toOSM(model);
  assert.match(osm,/k="junction" v="roundabout"/);
  assert.match(osm,/k="crossing:island" v="yes"/);
  assert.match(osm,/k="highway" v="give_way"/);
  const ways = osm.split('\n').filter(line=>line.includes('<way id='));
  const refs = line=>[...line.matchAll(/<nd ref="(\d+)"/g)].map(match=>match[1]);
  const loop = refs(ways.find(line=>line.includes('k="junction" v="roundabout"')));
  assert.equal(loop[0],loop.at(-1));
  const branches = ways.filter(line=>line.includes('k="destination"')).map(refs);
  assert.equal(branches.length,6);
  const exits = branches.map(path=>path.filter(ref=>loop.includes(ref)));
  assert.ok(exits.every(matches=>matches.length===1));
  assert.equal(new Set(exits.flat()).size,6);
  const markers = osm.split('\n').filter(line=>line.includes('k="highway" v="crossing"'));
  assert.equal(markers.length,7);
  for(const mark of markers){
    const node = mark.match(/<node id="(\d+)"/)[1];
    const incident = ways.filter(line=>refs(line).includes(node));
    assert.ok(incident.some(line=>line.includes('k="footway" v="crossing"')));
    assert.ok(incident.some(line=>/k="highway" v="(tertiary|unclassified)"/.test(line)));
  }
  const live = streetPatch(model.features,box).lanes;
  for (const f of [ring,...arms]) {
    const traffic = live.filter(l=>l.way === f.id);
    assert.ok(traffic.length>0 && traffic.every(l=>l.one===1 && !l.walk),f.id);
  }
});

test('two closed terminal loops on a minor approach retain their existing forecourts',()=>{
  const site = new World('Aviation-624b35ab87').startingFacilities().find(s=>s.terminal);
  assert.ok(!site.roads.some(f=>f.rotary));
  const loops = site.roads.filter(f=>f.terminalId&&f.tags.oneway);
  assert.equal(loops.length,2);
  for(const f of loops) assert.deepEqual(f.p[0],f.p.at(-1));
});
