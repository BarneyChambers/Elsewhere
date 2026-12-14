import test from 'node:test';
import assert from 'node:assert/strict';
import { World, languageList, chunkSize } from '../src/index.js';
import { centerBox, contains, roll } from '../src/math.js';

test('world chunks have a stable identity and coherent negative coordinates',()=>{
  const w=new World('Halcyon'),size=chunkSize(16);
  const one=w.chunk(-1,0,16);
  assert.deepEqual(one.bounds,[-size,0,0,size]);
  w.clear();
  assert.deepEqual(w.chunk(-1,0,16),one);
  assert.notEqual(new World('Mint').chunk(-1,0,16).id,one.id);
  assert.throws(()=>w.chunk(.25,0));
  assert.throws(()=>w.query([0,0,Infinity,500]));
  assert.throws(()=>w.query([0,0,5e6,5e6],16));
});
test('the home, bay and coast inherit their surrounding region',()=>{
  for(const name of ['Halcyon','barney','North','Arcadia','Solace','Vela','Orion']){
    const w=new World(name);
    const cities=w.languageDestinations();
    assert.equal(cities.length,languageList.length);
    assert.equal(new Set(cities.map(d=>d.language.code)).size,16);
    for(const d of cities)assert.equal(w.languageAt(...d.p).code,d.language.code);
    for(const d of w.destinations().slice(0,2)){
      const t=w.placesIn(centerBox(d.p,4),0)[0];
      assert.equal(t.tags['name:'+w.languageAt(...t.p).code],d.name);
    }
  }
  assert.equal(new World('Halcyon').home.name,'Northwick');
  assert.equal(new World('barney').languageAt(5922101,7531259).code,'es');
});
test('nearby places usually share a language and distant areas differ',()=>{
  let near=0,far=0;
  for(let i=0;i<8;i++){
    const w=new World('Language '+i);
    for(let j=0;j<300;j++){
      const x=(roll(w.s,2*j)-.5)*2e7,y=(roll(w.s,2*j+1)-.5)*2e7;
      const a=w.languageAt(x,y).code;
      if(a===w.languageAt(x+250000,y).code)near++;
      if(a===w.languageAt(x,y+4000000).code)far++;
    }
  }
  assert.ok(near>2400*.80&&far<2400*.34);
});
test('language overlay and settlements agree, with no internal borders',()=>{
  const w=new World('barney'),regions=w.languageRegions(centerBox([0,0],13e6),4.7);
  const borders=new Set();
  for(const f of regions){
    assert.ok(contains(f.anchor,f.p));
    assert.equal(w.languageAt(...f.anchor).code,f.lang.code);
    for(const e of f.edges){
      assert.notEqual(f.lang.code,e.other);
      borders.add([f.lang.code,e.other].sort().join('/'));
    }
  }
  for(const pair of ['ar/es','es/hi','ar/hi','fr/ja','bn/de'])assert.ok(!borders.has(pair),pair);
  for(const pair of ['es/pt','de/fr','hi/ur','bn/hi','ar/tr','ja/zh'])assert.ok(borders.has(pair),pair);
});
