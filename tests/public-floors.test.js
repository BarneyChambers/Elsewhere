import test from 'node:test';
import assert from 'node:assert/strict';
import { World, clipFeatures, indoorGraph, indoorRoute, planIndoor } from '../src/index.js';
import { add, centerBox, dist, normal } from '../src/math.js';
import { coastalPlaces } from '../src/coast.js';

test('public S1 landings use the pavement apron, connected arcade and actual boarding platform', () => {
  const world = new World('Halcyon');
  const features = world.cityLevels();
  const site = features.find(f=>f.transit.kind === 'arcade').transit.station;
  const fixture = suffix => features.find(f=>f.id === site+'/'+suffix);
  const a = fixture('lift/A'), d = fixture('lift/D'), top = fixture('platform');
  const start = d.transit.levels[0].p, end = top.p[0];
  const closed = [site+'/access/A'];
  const opts = { mode:'wheelchair',endLevel:1,maxSnap:0.01,closed };
  const plan = planIndoor(world,start,end,{ ...opts,closed:[] });
  const streets = world.query(centerBox(start,140),18);
  const access = indoorGraph(streets,{mode:opts.mode,groundAt:world.groundAt.bind(world)});
  for (const c of ['A','B','C','D']) {
    const f = fixture('lift/'+c);
    const trip = indoorRoute(access,f.transit.levels[0].p,end,opts);
    assert.equal(trip.legs[1].fixture,f.id);
    assert.equal(trip.legs[0].metres,0);
  }
  assert.deepEqual(plan.snap,[0,0]);
  const [street,down,cross,up,platform] = plan.legs;
  assert.deepEqual(plan.legs.map(l=>l.role),['approach','lift','passage','lift','exit']);
  assert.equal(street.level,0);
  assert.deepEqual(down.from.p,start);
  assert.ok(dist(down.from.p,d.p[0])>1.5);
  assert.equal(down.fixture,d.id);
  assert.equal(cross.level,-1);
  assert.deepEqual(cross.ways,[site+'/cross']);
  assert.ok(Math.abs(cross.metres-7.8)<0.01);
  assert.equal(up.fixture,a.id);
  assert.equal(up.from.label,'Arcade');
  assert.equal(up.to.label,'Platform');
  assert.deepEqual(up.from.p,up.to.p);
  assert.equal(platform.level,1);
  assert.deepEqual(platform.ways,[top.id]);

  const between = (fs,extra=[]) => indoorRoute(indoorGraph(fs,{...opts,closed:[...closed,...extra]}),start,end,opts);
  assert.ok(between(features));
  for (const id of [d.id,d.id+'/-1',site+'/cross',a.id,a.id+'/-1',a.id+'/1',site+'/deck']) {
    assert.equal(between(features,[id]),null,id);
    assert.equal(between(features.filter(f=>f.id!==id)),null,id);
  }
  const corner = clipFeatures([fixture('lift/D/-1')],centerBox(d.p[0],0.5));
  assert.equal(between([...features.filter(f=>f.id!==d.id+'/-1'),...corner]),null);
});

test('an observation deck has one real lift and a public gallery around the central mast', () => {
  const world = new World('Survey-ad0c9d70');
  const bay = coastalPlaces(world).find(t=>t.id === 'bay');
  const site = world.landmarkSites(bay).find(f=>f.type === 'observation_tower');
  const { arrival,viewing,design } = site.feature;
  const here = (x,y) => add(add(site.p,design.axis,x),normal(design.axis),y);
  const start = here(6,0), end = here(-10,-9);
  const options = { mode:'wheelchair',endLevel:1,maxSnap:0.01 };
  const plan = planIndoor(world,start,end,options);
  const [plaza,lift,gallery] = plan.legs;
  assert.equal(lift.fixture,viewing.lift);
  assert.equal(lift.metres,365);
  assert.deepEqual(lift.from.p,arrival);
  assert.deepEqual(lift.to.p,arrival);
  assert.equal(lift.to.label,'Deck');
  assert.deepEqual(plaza.ways,[viewing.lift+'/walk']);
  assert.deepEqual(gallery.ways,[viewing.deck+'/lobby',viewing.deck+'/gallery']);
  assert.ok(gallery.p.every(p=>dist(p,site.p)>6));
  const all = [site.feature,...site.parts];
  for (const key of ['/0','/1','/walk']) {
    const graph = indoorGraph(all.filter(f=>f.id!==viewing.lift+key),options);
    assert.equal(indoorRoute(graph,start,end,options),null);
  }
  const off = indoorGraph(all,{closed:[viewing.deck]});
  assert.equal(indoorRoute(off,start,end,options),null);
  const direct = indoorRoute(indoorGraph(all,options),arrival,arrival,options);
  assert.equal(direct.metres,365);
  assert.equal(direct.p.length,1);
});
