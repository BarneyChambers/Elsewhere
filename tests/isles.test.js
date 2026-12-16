import test from 'node:test';
import assert from 'node:assert/strict';
import { World, route, islandSample, islandsIn, structureAt, levelAt, terrainRaster, roadGraph, pathfind } from '../src/index.js';
import { area, contains, centerBox, dist, inside, intersection, sub, segDist2 } from '../src/math.js';
import { continentalField } from '../src/geography.js';

const w = new World('Halcyon');
const tour = w.islandDestinations();
const sites = Object.fromEntries(islandsIn(w, w.earth.isles.box).map(s => [s.id.slice(6), s]));
const { rime, cinder, ochre, meridian, vine, foundry, windward, reed } = sites;
const by = (s, id) => s.features.find(f => f.id === s.id + '/' + id);
const roles = (s, role) => s.features.filter(f => f.isle.role === role);
const close = (a, b, epsilon = .001) => assert.ok(Math.abs(a - b) < epsilon, a + ' differs from ' + b);
const over = (p, f) => inside(p, f.box) && contains(p, f.p) && !f.holes?.some(h => contains(p, h));
const id = f => f.id;

test('64 physical destinations are stable across query order, worker cloning, cache clears and all 8 regions', () => {
  assert.equal(tour.length, 64);
  assert.equal(Object.keys(sites).length, 8);
  assert.equal(new Set(tour.map(v => v.feature.isle.number)).size, 64);
  assert.equal(new Set(tour.map(v => v.feature.isle.slug)).size, 64);
  const all = Object.values(sites).flatMap(s => s.features);
  assert.equal(new Set(all.map(id)).size, all.length);
  for (const f of all) {
    assert.ok(f.p.flat().every(Number.isFinite), f.id);
    if (f.kind === 'area') assert(Math.abs(area(f.p)) > .01, f.id);
    if (f.structure) assert(Number.isFinite(f.structure.start), f.id);
    if (f.isle.source) assert(all.some(g => g.id === f.isle.source), f.id);
    if (f.isle.joins) assert(all.some(g => g.id === f.isle.joins), f.id);
  }
  for (const v of tour) {
    const f = v.feature, box = centerBox(v.p, 34), a = w.terrainAt(...v.p);
    assert.equal(w.region(...v.p), v.group);
    assert.equal(a.island, v.group);
    assert.equal(w.habitatAt(...v.p).natural, a.cover);
    assert(!a.water && a.elevation > 0, v.name);
    close(w.groundAt(...v.p), a.elevation);
    const fs = w.query(box, 19, { elevations: true });
    assert.ok(fs.some(g => g.id === f.id), v.name);
    assert.equal(fs.length, new Set(fs.map(id)).size);
    assert(fs.filter(g => g.elevation).every(g => g.elevation.samples.every(p => Number.isFinite(p.structure + p.ground))));
    assert(w.query(box, 17, { poisOnly: true }).some(g => g.id === f.id));
    const models = all.filter(g => g.isle.number === f.isle.number && g !== f);
    assert(models.length, f.id);
  }
  const other = new World('Halcyon');
  for (const v of tour.slice().reverse()) other.query(centerBox(v.p, 19), 16);
  other.clear();
  assert.deepEqual(structuredClone(other.islandDestinations()), tour);
  for (const seed of ['Tide', 'Track', 'Bracken', 'Frost', 'Bale', 'Larch']) {
    const alt = new World(seed);
    assert.notDeepEqual(alt.earth.isles.p, w.earth.isles.p);
    for (const row of alt.islandDestinations()) {
      const t = alt.terrainAt(...row.p);
      assert(t.island && !t.water && Number.isFinite(t.h), seed + ' ' + row.name);
    }
  }
});

test('land, tide, fill, stacks, navigable openings, exact floors and sea sheets use one shoreline', () => {
  const s = windward;
  const sea = w.query(centerBox(s.o, 460), 17).filter(f => f.tags.water === 'sea');
  assert(sea.length > 3);
  const water = p => sea.some(g => over(s.at(p), g));
  for (const q of roles(s, 'stack')) {
    const p = sub(q.isle.centre, s.o);
    assert(!water(p) && s.sample(...p).margin > 0);
    assert(q.isle.height > 17);
  }
  for (const p of [[27,-202], [97,-14], [45,224], [144,173], [32,69], [135,4], [27,-68]]) {
    assert(water(p), String(p));
    assert(continentalField(w, ...s.at(p)) < 0);
    assert.equal(s.sample(...p).water, 'sea');
  }
  for (const p of [[-50,224], [143,224], [315,224], [-28,113]]) assert(!water(p));
  assert.equal(s.sample(143,224).fill, true);
  assert.equal(s.sample(-28,113).inundation, .64);
  assert.equal(s.sample(-68,113).inundation, undefined);
  for (const [name, y] of [['arch',19], ['work',5.8], ['hull/32',1.1], ['span',3.5]]) {
    const a = w.elevationProfile(by(s, name));
    close(a.structure, y);
    assert(a.samples.some(q => q.ground < q.structure));
  }
  const r = terrainRaster(w, centerBox(s.at([-7,-161]), 70), 16);
  assert(r.data.every((v, i) => i % 4 !== 3 || v === 255));
  assert(new Set(r.data).size > 12);
});

test('crater spillway drains to sea, hot pools sit on the fracture and escape never crosses the hazard', () => {
  const s = cinder, rim = by(s, 'rim'), lake = by(s, 'lake'), river = by(s, 'outlet');
  assert.equal(s.sample(0,0).water, 'lake');
  close(s.sample(0,0).h, 143);
  assert(rim.p.filter(p => w.groundAt(...p) > 160).length > rim.p.length * .8);
  assert.deepEqual(lake.isle.spill, river.p[0]);
  assert.equal(river.structure.end, 0);
  assert.equal(w.watercourseAt(...river.p[2]).id, river.id);
  const lava = by(s, 'lava');
  assert(lava.isle.axis.slice(1,-1).every(p => w.terrainAt(...p).bedrock === 'basalt'));
  const folds = Array.from({length: 41}, (_,i) => s.sample(-341+i,64).flowThickness);
  assert(folds.every(d=>d>0));
  assert(Math.max(...folds)-Math.min(...folds)>1);
  assert.equal(s.sample(-298,154).flowThickness,undefined);
  const fault = by(s, 'fault');
  for (const spring of roles(s, 'spring')) {
    assert(segDist2(spring.isle.centre, ...fault.p) < 1);
    assert.equal(islandSample(w, ...spring.isle.centre).water, 'spring');
  }
  const escape = by(s, 'exit'), danger = by(s, 'hazard');
  assert(escape.structure.end - escape.structure.start > 40);
  for (const g of [...roles(s, 'hall'), escape]) assert(!g.p.some(p => over(p,danger)));
});

test('the ice bowl, hanging streams, exposed tundra and saddle have distinct measurable profiles', () => {
  const s = rime;
  assert(s.sample(-250,-359).biome === 'ice');
  assert(s.sample(-250,-359).h < s.sample(-250,-514).h);
  const levels = [245,285,325].map(x => s.sample(x,-326).h);
  assert(Math.max(...levels) - Math.min(...levels) < 4);
  assert(s.sample(285,-209).h - s.sample(285,-145).h > 75);
  const ridge = by(s,'ridge'), [x,z] = sub(ridge.p[14], s.o);
  assert(s.sample(x+38,z).h < s.sample(x-38,z).h);
  assert.equal(s.sample(98,-359).permafrost, true);
  assert.equal(s.sample(-30,125).canopy, 0);
  const drain = by(s,'drain'), shelf = by(s,'ledge');
  const crossing = intersection(...drain.p, shelf.p[1], shelf.p[2]).p;
  assert(!w.watercourseAt(...crossing));
  assert(w.groundAt(...crossing) > structureAt(drain.structure,crossing) + 6);
  assert.deepEqual(drain.p[0],by(s,'beck').p.at(-1));
  assert.deepEqual(drain.p.at(-1),by(s,'feeder/1').p[0]);
  const pass = by(s,'pass');
  assert.equal(Math.max(...pass.structure.heights),235);
  for (const [a,b] of [['pass','ledge'],['ledge','gallery'],['gallery','tunnel'],['tunnel','portal'],['refuge-path','refuge-stair']]) {
    const f = by(s,a), g = by(s,b);
    close(dist(f.p.at(-1),g.p[0]),0);
    close(f.structure.end,g.structure.start);
  }
  for (const f of roles(s,'door')) close(f.structure.start, w.groundAt(...f.p[0]));
});

test('seven washes feed the fan, wind shapes dune flanks, spring yield limits settlement and haul ramps meet', () => {
  const s = ochre, wash = by(s,'wash');
  for (const g of roles(s,'gully').filter(g => g !== wash)) {
    assert(wash.p.some(p => dist(p,g.p.at(-1)) < .001));
    assert.equal(g.tags.intermittent,'yes');
  }
  assert.equal(roles(s,'gully').length,8);
  const fans = roles(s,'channel').filter(g => g.isle.source === wash.id);
  assert.equal(fans.length,5);
  for (const f of fans) assert.deepEqual(f.p[0],wash.p.at(-1));
  assert.equal(s.sample(-100,66).landform,'alluvial fan');
  const crest = roles(s,'dune')[3], [x,z] = sub(crest.p[27],s.o);
  assert(s.sample(x+9,z).h < s.sample(x-9,z).h);
  const {homes,demand,supply,gardens} = by(s,'spring').isle;
  assert(homes*demand+gardens<=supply && (homes+1)*demand+gardens>supply);
  assert.equal(roles(s,'hall').length,homes);
  const ramps = [...Array.from({length:4},(_,i)=>by(s,'ramp/'+i)),by(s,'pit-floor')];
  for(let i=1;i<ramps.length;i++){
    close(dist(ramps[i-1].p.at(-1),ramps[i].p[0]),0);
    close(ramps[i-1].structure.end,ramps[i].structure.start);
  }
  close(w.groundAt(...ramps.at(-1).p.at(-1)),11);
});

function journey(s, a, b, startLevel = 0, endLevel = 0, mode = 'walk') {
  const go = (p, q, l, r) => {
    const path = route(w, s.at(p), s.at(q), { startLevel: l, endLevel: r, mode, maxSnap: .12 });
    assert(path && path.snap.every(v => v < .12), s.name + ' ' + p + ' to ' + q);
    return path;
  };
  const forward = go(a,b,startLevel,endLevel), back = go(b,a,endLevel,startLevel);
  close(forward.metres, back.metres, .14);
  return forward;
}
test('crossings route in both directions without teleporting to a different deck', () => {
  const loop = journey(vine, [-285,120], [-285,120], 1, 2, 'drive');
  assert(loop.metres > 420 && loop.metres < 423);
  assert(loop.ways.includes(by(vine,'spiral/3').id));
  const climb = journey(vine, [-264,240], [-388,79], 0, 0, 'drive');
  assert(climb.metres>1400);
  for(const n of ['hairpin/in','hairpin/end','hairpin/out']) assert(climb.ways.includes(by(vine,n).id));
  const upper = by(meridian,'park'), lower = by(meridian,'bore/0'), p = meridian.at([0,189]);
  assert.notEqual(levelAt(upper,p),levelAt(lower,p));
  const buried = journey(meridian, [-459,189], [0,299], -1, -1, 'drive');
  assert(!buried.ways.includes(upper.id));
  assert(buried.ways.includes(lower.id));
  assert(journey(meridian,[9,68],[0,4.7],-1,1).metres>120);
  assert(journey(meridian,[9,68],[0,18.7],-1,0).metres>90);
  assert(journey(meridian,[198,76],[198,76],0,2).metres>100);
  assert(journey(meridian,[198,76],[330,123],0,2).ways.includes(by(meridian,'high/2').id));
  assert(journey(meridian,[-172,89],[-132,89],1,1).metres === 40);
  assert(journey(meridian,[281,18.7],[281,-66],0,1).metres>80);
  assert(journey(meridian,[166,-328.5],[346,-328.5]).ways.includes(by(meridian,'wards').id));
  journey(meridian,[-60,-399],[60,-399]);
  journey(meridian,[-157,-274],[-157,14],0,0,'drive');
  journey(meridian,[-251,14],[-251,189],0,0,'drive');
  journey(windward, [-28,-112], [315,224],0,0,'drive');
  journey(windward, [-28,56], [76,62],0,1);
  journey(vine,[0,192],[-145.3,-224]);
  journey(vine,[-48,156.5],[48,-163.5]);
  journey(vine,[156,96],[156,-72]);
  assert.equal(roles(vine,'crop').length,7);
  assert.equal(roles(vine,'wall').filter(g => g.id.endsWith('/retaining')).length,44);
  const roof = by(vine,'turf'), house = by(vine,'burrow');
  assert(roof.structure.start >= house.structure.start+house.isle.height);
});

test('five lines share their rail, cabin and platform datum with independent approaches', () => {
  const lines = [...roles(meridian,'service'), ...roles(vine,'service')];
  assert.deepEqual(lines.map(f=>f.tags.ref).sort(),['A5','C4','F1','M2','T3']);
  for (const f of lines) {
    const {stops,distances,metres} = f.isle;
    assert(stops.length>=3 && distances.length===f.p.length);
    close(distances.at(-1),metres);
    for (const [i, stop] of stops.entries()) {
      const station = (f.tags.ref==='F1'?vine:meridian).features.find(g=>g.id===stop.id);
      assert.equal(station.isle.route,f.id);
      close(f.structure.heights[distances.indexOf(stop.at)],stop.y);
      close(structureAt(f.structure,stop.p),stop.y);
      assert(i===0||stop.at>stops[i-1].at);
    }
    if (f.tags.ref==='C4') for(const [i,p] of f.p.entries()) {
      assert(f.structure.heights[i]-w.groundAt(...p)>4, f.id+' '+i);
    }
  }
});

test('walking surfaces cap excavated roads, the passage and the tram station stair edge', () => {
  for (const [x,z,height,depth] of [[0,189,12,5], [245,189,12,5], [50,68,12,5]]) {
    const sample = meridian.sample(x,z);
    close(sample.h,height);
    close(sample.excavation,depth);
  }
  const spur = by(rime,'spur'), bore = by(rime,'tunnel');
  assert.equal(spur.isle.bore,bore.id);
  for(let z=-185;z>=-284;z--){
    const p=rime.at([-11,z]), sample=islandSample(w,...p);
    close(sample.excavation,structureAt(bore.structure,p),.02);
    close(sample.h,structureAt(spur.structure,p));
    assert(sample.h-sample.excavation>6.7);
  }
  assert(rime.sample(-33,-152).h<rime.sample(-11,-152).h-8);
  assert(rime.sample(11,-152).h>rime.sample(-11,-152).h+8);
  for(const s of [meridian,vine])for(const station of roles(s,'station')){
    const f=by(s,station.id.slice(s.id.length+1).replace('/station/','/platform/'));
    const p=station.isle.entry;
    assert(!over([p[0]-station.isle.u[0]*.1,p[1]-station.isle.u[1]*.1],f));
    assert(over([p[0]+station.isle.u[0]*.1,p[1]+station.isle.u[1]*.1],f));
  }
});

test('all loading roads return to Freight Avenue, with separate sidings and tanks clear of the street',()=>{
  const s=foundry, graph=roadGraph(s.features);
  assert.equal(roles(s,'loading').length,32);
  for(const dock of roles(s,'loading')){
    const end=by(s,dock.id.slice(s.id.length+1)+'/approach').p.at(-1);
    assert(pathfind(graph,s.at([-410,61]),end,{maxSnap:.01}));
    assert(pathfind(graph,end,s.at([-410,61]),{maxSnap:.01}));
  }
  for(const tank of roles(s,'tank')) for(const f of s.features.filter(g=>g.tags.highway)){
    for(let i=1;i<f.p.length;i++)
      assert(segDist2(tank.p[0],f.p[i-1],f.p[i])>(tank.isle.radius+f.isle.width/2)**2);
  }
  const freight=by(s,'freight');
  for(const link of roles(s,'siding').filter(f=>f!==freight)){
    for(const p of [link.p[0],link.p.at(-1)]) assert(freight.p.some(q=>dist(q,p)<.01));
  }
});

test('field sluices, buried collectors, mill races and stockyard paths have separate working connections',()=>{
  const s=reed, fields=roles(s,'crop'), channels=roles(s,'channel');
  assert.equal(fields.length,6);
  const find=k=>channels.find(f=>f.id===k);
  for(const field of fields){
    const input=find(field.isle.source), output=find(field.isle.drain);
    assert(input && output);
    close(input.structure.start,structureAt(find(input.isle.source).structure,input.p[0]));
    close(output.structure.end,structureAt(find(output.isle.joins).structure,output.p.at(-1)));
  }
  for(const f of channels){
    const h = f.structure.heights;
    assert(h.every((y,i)=>!i||h[i-1]>y),f.id);
  }
  const bridge = s.at([0,195]);
  assert(!w.watercourseAt(...bridge));
  assert.equal(by(s,'culvert').tags.tunnel,'culvert');
  assert(w.groundAt(...bridge)>by(s,'culvert').structure.start);
  assert(by(s,'headrace').structure.end>by(s,'tailrace').structure.start+2);
  assert.deepEqual(by(s,'headrace').p.at(-1),by(s,'tailrace').p[0]);
  assert.equal(roles(s,'silo').length,3);
  assert.equal(roles(s,'farmyard').length,2);
  journey(s,[-353,96],[-332,120]);
  journey(s,[-353,96],[-371.5,144]);
  journey(s,[0,-147],[56,-147],0,1);
});

test('each driving region has dry lay-bys near its road network, including the quarry and both tunnel portals', () => {
  for (const site of Object.values(sites)) {
    const bays = roles(site, 'parking');
    assert.ok(bays.length, site.name);
    const streets = site.features.filter(f => f.tags.highway && !['steps', 'footway'].includes(f.tags.highway));
    for (const f of bays) {
      const p = f.p[0], t = islandSample(w, ...p);
      const distance = Math.min(...streets.flatMap(g => g.p.slice(1).map((q, i) => segDist2(p, g.p[i], q))));
      assert(!t.water && distance < 18 ** 2 && distance >= 6 ** 2, f.id);
      close(t.h, f.structure.start, .08);
      assert.equal(f.tags.amenity, 'parking');
      assert.ok(!site.features.some(g => g.tags.building && over(p, g)));
    }
  }
});

test('S1 joins both west-portal lanes to the airport, harbour bridge and old town without joining the roof', () => {
  const s = meridian, roads = s.features.filter(f => f.tags.ref === 'S1');
  assert.equal(roads.length, 8);
  const total = by(s, 'bore/0').isle.loop.metres;
  assert(total > 3555 && total < 3557);
  const endpoints = [];
  for (const f of roads) {
    const { marks, metres } = f.isle.loop;
    close(metres, total);
    assert.equal(marks.length, f.p.length);
    for (let i = 1; i < marks.length; i++) close(Math.abs(marks[i] - marks[i-1]), dist(f.p[i-1], f.p[i]));
    for (const i of [0, -1]) {
      const p = f.p.at(i);
      endpoints.push({ p, h: structureAt(f.structure, p), d: marks.at(i) % total });
    }
  }
  for (const e of endpoints) {
    const other = endpoints.filter(q => q !== e && dist(q.p, e.p) < .001);
    assert.equal(other.length, 1);
    close(e.d, other[0].d);
    close(e.h, other[0].h);
  }
  for (const side of ['east', 'west']) {
    const f = by(s, 'coast/' + side), rise = by(s, 'coast/' + side + '/rise'), h = rise.structure.heights;
    const p = f.p[48];
    assert(f.p.some(q => islandSample(w, ...q).water));
    assert(islandSample(w, ...p).h + 3 < f.structure.start);
    assert(Math.abs((h[1] - h[0]) / 4 - 7 / 73) < .004);
    assert(Math.abs(h.at(-1) - h.at(-2)) / 4 < .004);
    const path = journey(s, sub(p, s.o), [0, 332], 1, 0, 'drive');
    assert(path.ways.includes(by(s, 'airport-link').id));
    assert(path.ways.includes(by(s, 'bore/0').id));
    assert(!path.ways.includes(by(s, 'park').id));
  }
  const around = journey(s, sub(by(s, 'coast/south').p[1], s.o), [-251, 110], 1, 0, 'drive');
  assert(around.ways.includes(by(s, 'market-link').id));
  assert(around.metres > total / 2);
});
