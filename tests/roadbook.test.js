import { seedToken } from '../src/world-depth/seed.js';
import { GENERATOR_ID } from '../src/revision.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { World, route, planRoute, usableRoute, roadCue, roadInstructions } from '../src/index.js';
import { displayTransfer } from '../src/display.js';
import { along, centerBox, length, line } from '../src/math.js';

const trip = (w,a,b,extra) => route(w,a,b,{ buffer:450, maxSnap:2, roadbook:true, ...extra });
const close = (a,b,eps=1e-5) => assert.ok(Math.abs(a-b)<eps,a+' ≠ '+b);

test('the Atlas worker returns a road guide the viewer can open and focus', async () => {
  const source = name => readFileSync(new URL('../app/'+name+'.js',import.meta.url),'utf8');
  const q = { cmd:'route',id:3,mode:'drive',seed:'Survey-a27172ef',maxSnap:2,
    start:[9274.013,1759.167],end:[9423.211,1588.173] };
  let reply, focus, revealed;
  const self = { postMessage:m=>{reply=structuredClone(m);} };
  runInNewContext(source('worker'),{self,World,planRoute,displayTransfer,seedToken,GENERATOR_ID});
  await self.onmessage({data:q});
  assert.ok(reply.payload?.roadbook,reply.error);
  const el = () => ({children:[],hidden:true,
    setAttribute(k,v){ this[k]=v; }, focus(){ this.focused=true; },
    append(v){ this.children.push(v); }, replaceChildren(){ this.children=[]; }});
  const elements = {}, $ = id => elements[id] ??= el(), ol = el();
  $('journey-legs').querySelector = ()=>ol;
  const viewer = source('viewer');
  const fragment = viewer.slice(viewer.indexOf('function setJourneyDetails('),viewer.indexOf('function exportBounds('));
  const scene = { $, usableRoute, document:{createElement:el}, roadInstructions, measure:n=>Math.round(n)+' m',
    focusMap:(...args)=>{focus=args;}, routeMode:true, journey:null, waypoints:[q.start,q.end],
    airportTrip:null, travelMode:q.mode, requestPaint(){}, revealRoute(points){revealed=points;} };
  runInNewContext(fragment,scene);
  scene.showRoute(reply.payload);
  assert.deepEqual(revealed,reply.payload.p);
  assert.equal($('journey-options').hidden,false);
  assert.equal($('journey-toggle').hidden,false);
  assert.match($('journey-toggle').textContent,/Road guide · 2 sections/);
  scene.setJourneyDetails(true);
  assert.equal($('journey-legs').hidden,false);
  const [button]=ol.children[1].children;
  assert.match(button.textContent,/Woodcastle Road/);
  assert.match(button.children[0].textContent,/50 km\/h · 1 lane · one way/);
  button.onclick();
  assert.deepEqual(focus,[...reply.payload.roadbook.steps[1].p,17.5]);
  assert.ok($('journey-toggle').focused && $('journey-legs').hidden);
});

function checkBook(plan) {
  assert.ok(plan && !plan.sections);
  const saved = JSON.parse(JSON.stringify(plan.roadbook));
  const { steps } = saved;
  assert.ok(steps.length);
  assert.deepEqual(steps.map(row=>row.way),plan.ways);
  assert.deepEqual(steps[0].p,plan.p[0]);
  assert.equal(steps[0].from,0);
  assert.ok(steps.every((s,i)=>s.to>s.from && (!i || steps[i-1].to===s.from)));
  close(steps.at(-1).to,length(plan.p));
  close(steps.reduce((n,s)=>n+s.metres,0),plan.metres);
  const menu = roadInstructions(saved);
  assert.equal(menu.steps.length,steps.length);
  assert.ok(menu.steps.every((s,i)=>s.title && s.p===steps[i].p));
  return steps;
}

test('a signed bend uses the local tangent and only the surveyed portion between snaps', () => {
  const f = line('bend',[[0,0],[100,0],[100,40],[0,40]],{
    highway:'primary', name:'Goose Hill', lanes:'3','lanes:forward':'2','lanes:backward':'1',
    maxspeed:'40','maxspeed:backward':'35','destination:forward':'Harbour',
    'destination:ref:backward':'N41','destination:backward':'Bay;Museum','toll:backward':'yes'
  });
  f.structure = {path:f.p,heights:[0,8,10,6]};
  const world = {query:()=>[f], groundAt:()=>assert.fail('the surveyed road crosses well above ground')};
  const a = [30,0],b = [20,40];
  const there = trip(world,a,b), back = trip(world,b,a);
  const [first] = checkBook(there), [last] = checkBook(back);
  assert.equal(first.reverse,false);
  assert.equal(first.sign,'Harbour');
  assert.equal(first.lanes,2);
  assert.equal(first.speed,40);
  close(first.up,8);
  close(first.down,4);
  close(there.roadbook.ascent,7.6);
  close(there.roadbook.descent,3.2);
  close(back.roadbook.ascent,3.2);
  close(back.roadbook.descent,7.6);
  assert.equal(last.reverse,true);
  assert.equal(last.lanes,1);
  assert.equal(last.speed,35);
  assert.equal(last.sign,'N41 · Bay, Museum');
  assert.match(roadInstructions(back.roadbook).steps[0].detail,/35 km\/h · 1 lane · toll/);
  assert.equal(route(world,a,b).roadbook,undefined);
  assert.equal(trip(world,a,b,{mode:'walk'}).roadbook,undefined);
});

test('only the selected road is sampled, with a budget and no invented legacy deck gradients', () => {
  const way = (id,p,tags) => line(id,p,{highway:'secondary',...tags});
  const features = [way('long',[[0,0],[48000,0]]),way('high',[[48000,0],[48100,0]],{bridge:'yes'}),
    way('other',[[0,50],[48100,50]])];
  let calls=0;
  const w={query:()=>features,groundAt:(x,z)=>{
    calls++;
    assert.equal(z,0);
    assert.ok(x<=48000);
    return Math.min(x,48000-x) * 0.025;
  }};
  const plan = trip(w,[0,0],[48100,0]);
  const [road,high] = checkBook(plan);
  close(road.up,2.5);
  close(road.down,2.5);
  assert.ok(calls<=1201);
  close(plan.roadbook.measured,48000);
  assert.equal(high.up,undefined);
  assert.equal(high.level,1);
  assert.match(roadInstructions(plan.roadbook).steps[1].detail,/grade unknown/);
  assert.equal(roadCue(plan.roadbook,47910),'Bridge in 90 m');
});

test('N-297 follows the bore and viaduct both ways on their own surveyed grades', t => {
  const w = new World('Survey-76b9edeb'), a=[-498787,198615], b=[-499081,198636];
  const there = trip(w,a,b), back = trip(w,b,a);
  const one = checkBook(there), two = checkBook(back);
  assert.deepEqual(one.map(s=>s.way),two.map(s=>s.way).reverse());
  for (const plan of [there,back]) {
    const book = plan.roadbook;
    assert.ok(plan.metres>299 && plan.metres<303);
    close(book.measured,length(plan.p));
    assert.ok(book.steps.every(s=>s.name.includes('N-297') && s.up<=9.5001 && s.down<=9.5001));
    assert.ok(book.steps.some(s=>s.kind==='Tunnel' && s.level===-1));
    assert.ok(book.steps.some(s=>s.kind==='Bridge' && s.level===1));
    t.diagnostic(roadInstructions(book).wait);
  }
  close(there.roadbook.ascent,back.roadbook.descent);
  close(there.roadbook.descent,back.roadbook.ascent);
});

test('the M74 carries the signed destinations of the two legal exits into the guide', t => {
  const w = new World('Survey-a27172ef');
  for (const [a,b] of [
    [[9274.013,1759.167],[9423.211,1588.173]],
    [[9993.268,1117.401],[9844.942,1289.698]]
  ]) {
    const plan = trip(w,a,b);
    const [first,last] = checkBook(plan);
    assert.match(first.name,/M74/);
    assert.ok(first.speed>=100 && first.lanes>=2);
    assert.equal(last.kind,'Slip road');
    assert.equal(last.oneWay,true);
    assert.equal(last.lanes,1);
    assert.equal(last.speed,50);
    assert.ok(last.sign);
    const cue = roadCue(plan.roadbook,last.from-80);
    assert.ok(cue.includes(last.sign) && cue.includes('in 80 m'));
    t.diagnostic(cue);
  }
});

test('Р-206 carries the 50 and 80 km/h town limits in opposite order on the return trip', t => {
  const w = new World('Survey-68203dcd');
  const fs = w.query(centerBox([-7500540,-21899421],1600),13,{roadsOnly:true});
  const [one,two] = fs.filter(f=>f.tags.ref==='Р-206' && f.id.includes('/limit/'));
  const a=along(one.p,length(one.p)-45),b=along(two.p,45);
  const there=trip(w,a,b), back=trip(w,b,a);
  const outbound = checkBook(there), inbound = checkBook(back);
  assert.deepEqual(outbound.map(s=>s.speed),[+one.tags.maxspeed,+two.tags.maxspeed]);
  assert.deepEqual(inbound.map(s=>s.speed),[+two.tags.maxspeed,+one.tags.maxspeed]);
  const entry = outbound[0].speed===80 ? there : back;
  const cue = roadCue(entry.roadbook);
  assert.match(cue,/80 km\/h · 50 km\/h in 45 m/);
  t.diagnostic(cue);
});
