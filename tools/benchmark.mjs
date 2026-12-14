// Run with node --expose-gc tools/benchmark.mjs [seed] [rounds] [width] [height].
// Times include the display LOD, climate image and the one-way structured clone.
import { World, metersPerPixel, VERSION } from '../src/index.js';
import { centerBox } from '../src/math.js';
import { performance } from 'node:perf_hooks';
const [seed='Halcyon',rounds='1',width='1440',height='840']=process.argv.slice(2);
const median=arr=>arr.slice().sort((a,b)=>a-b)[Math.floor(arr.length/2)];
const w=new World(seed,{cacheScale:.82}),views=w.destinations(),start=views[0].p;
const scenes=[
 ['overview',[8832886,-1924215],4],
 ['ocean',views[5].p,4.94],
 ['peninsula',views[4].p,6.02],
 ['region',start,8.3],
 ['metropolis',start,10.88],
 ['headland',views[2].p,12.84],
 ['bay',views[1].p,14.25],
 ['downtown',[0,-165],15.65],
 ['shops',start,17.4],
 ['harbour',views[3].p,15.12]
];
const report=[],mb=bytes=>Math.round(bytes/1048576);
for(const [name,p,z] of scenes){
  const records=[],m=metersPerPixel(z),b=centerBox(p,(width/2+155)*m,(height/2+155)*m);
  for(let i=0;i<Number(rounds);i++){
    w.clear();global.gc?.();
    const m0=process.memoryUsage().heapUsed,t=performance.now();
    let fs=w.query(b,z,{display:true}),t1=performance.now();
    let relief=w.terrainRaster(b,z),t2=performance.now();
    const n=fs.length;
    structuredClone({fs,relief},{transfer:relief?[relief.data.buffer]:[]});
    const t3=performance.now();
    fs=null;relief=null;global.gc?.();
    const m1=process.memoryUsage().heapUsed,t4=performance.now();
    const moved=b.map((v,i)=>v+(i%2?0:m*100));
    w.query(moved,z,{display:true});w.terrainRaster(moved,z);const t5=performance.now();
    records.push({features:n,generate:t1-t,relief:t2-t1,clone:t3-t2,cold:t3-t,pan:t5-t4,retainedMiB:mb(m1-m0)});
  }
  report.push({name,z,...Object.fromEntries(Object.keys(records[0]).map(k=>[k,Math.round(median(records.map(r=>r[k])))]))});
  console.error(name,report.at(-1).cold,'ms');
}
console.log(JSON.stringify({version:VERSION,node:process.version,seed,rounds:+rounds,width:+width,height:+height,explicitGC:!!global.gc,scenes:report},null,2));
