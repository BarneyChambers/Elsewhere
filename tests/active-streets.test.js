import test from 'node:test';
import assert from 'node:assert/strict';
import { add, centerBox, dist, line, polygon } from '../src/math.js';
import { corridorIndex } from '../src/blocks.js';
import { streetDetails } from '../src/detail.js';
import { World, roadGraph, pathfind, route, extract, toOSM } from '../src/index.js';

const w = { s:219 }, box = centerBox([0,0],160);
const town = { p:[0,0], t:0, r:500 };
const main = { highway:'secondary', name:'Mill Street', lanes:'2', maxspeed:'40' };
const minor = line('north',[[-48,-90],[-48,90]],{ highway:'residential', maxspeed:'30' });
const exact = { maxSnap:0.02 };
function streets(tags={}, obstacles=[], crop=box) {
  const high = line('high',[[-130,0],[130,0]],{ ...main,...tags });
  const roads = [high,minor,...obstacles];
  return [...roads,...streetDetails(w,roads,[town],crop,17,null,corridorIndex(roads,box))];
}

test('both pavements continue through side roads with tactile lips at every kerb', () => {
  const fs = streets(), ramps = fs.filter(f => f.ramp), guide = fs.find(f => f.cycleSign);
  const sides = fs.filter(f => f.id.startsWith('high/pavement') && f.kind === 'line');
  assert.equal(sides.length,2);
  const crossing = fs.find(f => f.tags.footway === 'crossing');
  const track = sides.find(f => f.tags.highway === 'cycleway');
  assert.equal(track.tags.foot,'designated');
  assert.equal(track.tags.bicycle,'designated');
  assert.ok(+track.tags.width >= 2 && track.tags.ref === guide.tags.ref);
  assert.equal(ramps.length,6);
  for (const ramp of ramps) {
    const [x,y] = ramp.p[0];
    assert.equal(ramp.tags.kerb,'lowered');
    assert.equal(ramp.tags.tactile_paving,'yes');
    assert.ok(+ramp.tags.height <= 0.02 && ramp.tags.wheelchair === 'yes');
    if (ramp.ramp.host === 'north') {
      assert.ok(Math.abs(Math.abs(x+48)-3.3) < 1e-5);
      assert.ok(Math.abs(Math.abs(y)-5.05) < 1e-5);
    } else {
      assert.ok(Math.abs(Math.abs(y)-4) < 1e-5);
      assert.equal(x,crossing.p[1][0]);
    }
  }
  for (const f of [guide,crossing,...ramps])
    assert.deepEqual(streets({},[],centerBox(f.p[0],0.01)).find(g => g.id === f.id),f);

  const stepFree = roadGraph(fs,{ mode:'wheelchair' });
  for (const side of sides)
    assert.deepEqual(pathfind(stepFree,side.p[0],side.p[1],exact).ways,[side.id]);
  const a = sides[0].p[0], b = sides[1].p[1];
  const journey = pathfind(stepFree,a,b,exact);
  assert.ok(Math.abs(journey.metres-270.1) < 0.001);
  assert.deepEqual(journey.ways,[sides[0].id,crossing.id,sides[1].id]);
  assert.equal(pathfind(roadGraph(fs.filter(f => f !== crossing),{ mode:'wheelchair' }),a,b,exact),null);
  const raised = fs.map(f => f.ramp?.host === 'high' ? { ...f,tags:{ ...f.tags,kerb:'raised' } } : f);
  assert.equal(pathfind(roadGraph(raised,{ mode:'wheelchair' }),a,b,exact),null);

  const cycle = roadGraph(fs,{ mode:'cycle' });
  assert.deepEqual(pathfind(cycle,track.p[0],track.p[1],exact).ways,[track.id]);
  assert.deepEqual(pathfind(cycle,track.p[1],track.p[0],exact).ways,[track.id]);
  assert.equal(pathfind(cycle,[-48,-80],[-48,80],exact).metres,160);
  assert.ok(!roadGraph(fs).edges.some(e => sides.some(g => g.id === e.way)));
});

test('the shared path follows its street over the deck without dropping into a stream', () => {
  const along = (id,a,b,tags={}) => line(id,[[a,0],[b,0]],{ ...main,...tags },{ source:'high' });
  const host = [along('lead',-130,-20),along('deck',-20,20,{ bridge:'yes',layer:'1' }),along('tail',20,130)];
  const fs = streetDetails(w,host,[town],box,17,null,corridorIndex(host,box));
  const deck = fs.find(f => f.id==='deck/pavement1');
  assert.equal(deck.tags.bridge,'yes');
  for (const id of ['lead/pavement1/1','tail/pavement1/1'])
    assert.equal(fs.find(f => f.id===id).tags.ref,deck.tags.ref);
  for (const mode of ['cycle','wheelchair']) {
    const result = pathfind(roadGraph(fs,{ mode }),[-109,5.05],[120,5.05],exact);
    assert.deepEqual(result.ways,['lead/pavement1/1',deck.id,'tail/pavement1/1']);
    assert.ok(Math.abs(result.metres-229)<0.001);
  }
});

test('narrow, prohibited and flooded streets never acquire an unsafe new cycle crossing', () => {
  for (const tags of [{ access:'private' },{ foot:'no' },{ lanes:'3' },{ width:'11' },{ maxspeed:'80' },{ bicycle:'no' }]) {
    const fs = streets(tags);
    assert.equal(fs.some(f => f.cycleSign || f.tags.bicycle==='designated'),false,JSON.stringify(tags));
  }
  const water = polygon('pond',[[-36,1],[36,1],[36,19],[-36,19]],{ natural:'water' },{ surface:'basin' });
  const fs = streets({},[water]);
  assert.ok(!fs.some(f => f.tags.footway==='crossing' || f.cycleSign || f.ramp?.host === 'high'));
});

test('C1894 and the opposite pavement meet the same dropped kerbs in live directions and OSM', () => {
  const seed = 'Survey-db9ebe01', w = new World(seed);
  const id = 'walk/298400580,-27132671', box = centerBox([298400.58,-27132.67],104);
  const fs = w.query(box,17), guide = fs.find(f => f.id === id+'/guide');
  assert.equal(guide.tags.ref,'C1894');
  const u = guide.cycleSign.u, crossing = fs.find(f => f.id === id+'/link');
  const [a,,b] = crossing.p;
  const ramps = fs.filter(f => f.ramp && f.id.startsWith(id+'/kerb'));
  assert.equal(ramps.length,2);
  assert.ok(fs.some(f => f.ramp && f.id.includes('/side/')));
  const crop = new World(seed);
  for (const feature of [...ramps,guide])
    assert.deepEqual(crop.query(centerBox(feature.p[0],0.02),17).find(f => f.id === feature.id),feature);
  const data = extract(w,box,{ zoom:17 });
  const across = data.features.find(f => f.id === crossing.id);
  assert.equal(across.p.length,5);
  for (const ramp of ramps) assert.ok(across.p.some(p => dist(ramp.p[0],p) < 0.001));
  for (const [mode,start,end,metres] of [
    ['wheelchair',add(a,u,-42),add(b,u,54),106.1],
    ['cycle',add(b,u,-42),add(b,u,54),96]
  ]) {
    const opts = { mode,...exact,buffer:160,groundAt:w.groundAt.bind(w) };
    const live = route(w,start,end,opts);
    const reverse = pathfind(roadGraph(data.features,{ ...opts,noded:true }),end,start,opts);
    assert.ok(Math.abs(live.metres-metres)<0.01);
    assert.ok(Math.abs(reverse.metres-metres)<0.01);
    assert.equal(live.ways.includes(crossing.id),mode==='wheelchair');
    assert.deepEqual(live.ways,reverse.ways.reverse());
  }
  const xml = toOSM(data), nodes = xml.split('\n').filter(l => l.startsWith('<node '));
  const link = xml.split('\n').find(l => l.startsWith('<way ') && l.includes('k="footway" v="crossing"'));
  const refs = [...link.matchAll(/<nd ref="(\d+)"\/>/g)].map(m => m[1]);
  assert.equal(refs.length,5);
  for (const ref of [refs[1],refs[3]]) {
    const node = nodes.find(n => n.includes(' id="'+ref+'"'));
    assert.match(node,/k="kerb" v="lowered"/);
    assert.match(node,/k="tactile_paving" v="yes"/);
  }
  assert.match(xml,/k="ref" v="C1894"/);
});

test('a deep building beside C1894 retains the doorstep grade in a rear-only crop', () => {
  const w = new World('Survey-db9ebe01'), id = 'cape/2/b1pvgg36~bbaaa/lot1-2';
  const fs = w.query(centerBox([298540.436,-27166.852],49),19);
  const shop = fs.find(f => f.id === id), door = fs.find(f => f.id === id+'/door');
  assert.ok(Math.abs(dist(shop.frontGrade,door.p[0])-1)<0.001);
  const rear = shop.p.find(p => dist(p,door.p[0])>30);
  const crop = new World(w.seed).query(centerBox(rear,0.03),19);
  assert.ok(!crop.some(f => f.id === door.id));
  const other = crop.find(f => f.id === id);
  const floor = w.grade.floor(shop,new Map(fs.map(f => [f.id,f])));
  assert.equal(w.grade.floor(other),floor);
  assert.ok(Math.abs(floor-w.groundAt(...shop.frontGrade))<0.01);
});
