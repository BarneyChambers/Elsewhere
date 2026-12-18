import assert from 'node:assert/strict';
import test from 'node:test';
import { World, extract, parkingJourney, pathfind, roadGraph, toOSM } from '../src/index.js';
import { bounds, centerBox, dist, pad, segDist2 } from '../src/math.js';
import { travelDirection } from '../src/travel-modes.js';
import { journeyInstructions } from '../src/journey.js';

const seed = 'Survey-db9ebe01', start = [299556.08007267263,-27560.82985422446];
const end = [298268.7238052681,-27592.01787133425], shop = 'cape/2/bfvl2ww~bbabb/lot4-4';

test('ride from the Érables housing to a public stand and walk to work at Castille & Fils', () => {
  const w = new World(seed), plan = parkingJourney(w,start,end);
  const [cycle, walk] = plan.legs;
  assert.equal(plan.parking.id, 'cape/2/b12e9z6c~ab/cycles');
  assert.ok(Math.abs(cycle.metres-1592.43)<0.03);
  assert.ok(Math.abs(walk.metres-138.07)<0.03);
  assert.ok(Math.abs(plan.snap[0]-4.43)<0.02 && plan.snap[1]<0.02);
  assert.equal(Math.round(plan.seconds/60),8);
  assert.equal(cycle.ways.at(-1),plan.parking.id+'/entry');
  assert.equal(walk.ways[0],plan.parking.id+'/exit');
  assert.equal(walk.ways.at(-1),shop+'/access');
  assert.equal(w.nearby(end,'bike shop',{radius:30})[0].name,'Castille & Fils');
  assert.ok(w.query(centerBox(start,38),17).some(f=>f.tags.building==='house' &&
    f.tags['addr:street']==='Avenue des Érables'));
  const data = extract(w,pad(bounds(plan.p),61),{ zoom:18 });
  const byId = new Map(data.features.map(f=>[f.id,f]));
  const tracks = cycle.ways.map(id=>byId.get(id)).filter(f=>f.tags.highway==='cycleway');
  assert.ok(tracks.length>=3 && tracks.some(f=>f.tags.ref));
  for (const id of cycle.ways) assert.notEqual(travelDirection(byId.get(id).tags,'cycle'),undefined,id);
  for (const leg of plan.legs) {
    const graph = roadGraph(data.features,{ mode:leg.mode,noded:true });
    const saved = pathfind(graph,leg.p[0],leg.p.at(-1),{ maxSnap:0.02 });
    assert.ok(Math.abs(saved.metres-leg.metres)<0.03);
    assert.deepEqual(saved.ways,leg.ways);
  }
  const rack = byId.get(plan.parking.id);
  assert.ok(dist(rack.p[0],cycle.p.at(-1))<0.02);
  const exact = new World(seed).query(centerBox(rack.p[0],0.01),19).find(f=>f.id===rack.id);
  assert.deepEqual(exact.bikeStand,rack.bikeStand);
  const lamps = data.features.filter(f=>f.tags.highway==='street_lamp');
  assert.ok(lamps.length>=20);
  for (const lamp of lamps) for (const track of tracks)
    for (let i=1;i<track.p.length;i++)
      assert.ok(segDist2(lamp.p[0],track.p[i-1],track.p[i])>=1.19**2,lamp.id);
  const osm = toOSM(data).split('\n');
  const stand = osm.find(row=>row.startsWith('<node ') && row.includes('k="amenity" v="bicycle_parking"') &&
    row.includes('k="name" v="Rue de Châteaille"'));
  assert.match(stand,/k="capacity" v="4"/);
  const ref = stand.match(/ id="(\d+)"/)[1];
  const joins = osm.filter(row=>row.startsWith('<way ') && row.includes('<nd ref="'+ref+'"/>'));
  assert.ok(joins.some(row=>row.includes('k="highway" v="cycleway"')));
  assert.ok(joins.some(row=>row.includes('k="highway" v="footway"')));
  const notes = journeyInstructions(plan,n=>Math.round(n)+' m');
  assert.match(notes.steps[0].title,/Cycle 1592 m.*park.*Rue de Châteaille/);
  assert.match(notes.steps[1].title,/Walk 138 m to destination/);
});
