// node tools/railway-boarding.mjs [--inventory] [--halts]
// Choose towns from service endpoints and stations from the complete line
// catalogue before looking for a platform, an entrance or a suitable street.
import { World, extract, roadGraph, pathfind, roadWidth, toOSM } from '../src/index.js';
import { centerBox, dist2, segDist2, contains, intersection, overlaps } from '../src/math.js';
import { coastalPlaces } from '../src/coast.js';
import { findSites, transport } from '../src/network.js';
import { metroLayout } from '../src/metro.js';
import { walkConnection } from '../src/topology.js';

const inventory = process.argv.includes('--inventory');
const halts = process.argv.includes('--halts');
const config = { mode: 'walk', maxSnap: 0.02 };
const road = new Set(['primary','secondary','tertiary','residential','unclassified','living_street']);
const publicWay = f => !['private','no','customers'].includes(f.tags.access);
function sample(w, home) {
  const box = centerBox(home.p, 360000);
  const routes = transport(w, box, 0).filter(f => f.tags.railway === 'rail');
  const linked = new Set(routes.flatMap(f => [f.from, f.to]));
  const mainline = findSites(w, box, 0)
    .filter(t => t.stop && linked.has(t.id))
    .sort((a,b) => dist2(a.p,home.p) - dist2(b.p,home.p) || a.id.localeCompare(b.id))
    .slice(0,36)
    .map(t => ({ id: t.id + '/station', p: t.stop, type: 'mainline' }));
  const surface = metroLayout(w,home).stops
    .filter(f => f.tags.train === 'yes')
    .map(f => ({ id: f.id, p: f.p[0], type: 'surface' }));
  return mainline.concat(surface);
}

// Demand an actual connected public street at least sixty metres away,
// including the return path. A single isolated station footway cannot pass.
function reachesStreet(platform, walk, features, graph) {
  const start = graph.nodes.find(n => !n.level && dist2(n.p,platform)<0.02**2);
  if (!start) return false;
  const through = new Set(features.filter(f => road.has(f.tags.highway) && publicWay(f)).map(f => f.id));
  const queue = new Set([start]);
  for (const node of queue) {
    if (dist2(node.p,platform)>=60**2 && node.next.some(e => through.has(e[2]))) {
      return [[platform,node.p],[node.p,platform]].every(([a,b]) => {
        const trip = pathfind(graph,a,b,config);
        return trip?.ways.includes(walk.id) && trip.snap.every(m => m < 0.02);
      });
    }
    for (const [to] of node.next) queue.add(graph.nodes[to]);
  }
  return false;
}

function obstruction(p, walk, fs) {
  let track = Infinity;
  for (const f of fs) {
    const t = f.tags;
    if (f.kind === 'area' && (t.building || t.access === 'private' || t.natural === 'water') &&
        overlaps(walk,f.p) && !f.holes?.some(h => walk.every(q => contains(q,h)))) return 'through ' + f.id;
    if (f.kind !== 'line' || t.tunnel || t.bridge) continue;
    for (let i = 1; i < f.p.length; i++) {
      const a=f.p[i-1], b=f.p[i];
      if (t.railway === 'rail') track = Math.min(track, Math.sqrt(segDist2(p,a,b)));
      if (t.railway === 'rail' || t.barrier || t.waterway) {
        if (walk.some((q,j) => j && intersection(q,walk[j-1],a,b))) return 'crosses ' + f.id;
      }
      if (road.has(t.highway) && segDist2(p,a,b) < (roadWidth(t)/2+0.6)**2) return 'in traffic ' + f.id;
    }
  }
  if (track < 3 || track > 8) return 'track separation ' + track.toFixed(2) + ' m';
}

function inspect(w,{id,p}) {
  const box=centerBox(p,280), fs=w.query(box,19);
  const station=fs.find(f => f.id === id);
  if (!station) return { failure: 'missing station' };
  const pads=fs.filter(f => f.tags.railway === 'platform' && (f.id === id + '/platform' || f.railStop?.id === id));
  if (!pads.length) return { failure: station.railStop?.blocked || 'missing platform' };
  const record=station.railStop;
  if (!record?.calls.length || record.platforms.length !== pads.length) return { failure:'missing station service' };
  for (const call of record.calls) {
    const served=pads.filter(p => p.railStop?.calls.some(c => c.line === call.line && c.sign === call.sign));
    if (served.length !== 1) return { failure:'ambiguous boarding edge for ' + call.line };
  }
  const data=extract({seed:w.seed,generatorId:w.generatorId,query:()=>fs},box);
  const live=roadGraph(fs.filter(publicWay),config);
  const exported=roadGraph(data.features.filter(publicWay),{...config,noded:true});
  const xml=toOSM(data).split('\n');
  const nodes=xml.filter(l=>l.startsWith('<node ') && l.includes('k="railway" v="platform"'));
  for (const pad of pads) {
    const walk=fs.find(f=>f.id === (pad.railStop?.access || id + '/access'));
    if (!walk || !publicWay(walk)) return { failure:'missing public access' };
    if (!pad.tags.wheelchair || walk.tags.wheelchair !== pad.tags.wheelchair)
      return { failure:'unrecorded approach gradient' };
    const edge=fs.find(f=>f.id === pad.id + '/edge');
    if (edge?.tags.railway !== 'platform_edge' || edge.tags.tactile_paving !== 'yes' ||
        edge.tags.ref !== pad.tags.local_ref) return { failure:'missing tactile edge' };
    const at=pad.p[0], path=walkConnection(walk).p;
    const failure=obstruction(at,path,fs);
    if (failure) return {failure};
    if (!reachesStreet(at,walk,fs,live)) return {failure:'disconnected on map'};
    if (!reachesStreet(at,walk,data.features,exported)) return {failure:'disconnected in export'};
  }
  if (nodes.length<pads.length) return {failure:'lost platform in XML'};
  for (const row of nodes) {
    const id=row.match(/id="(\d+)"/)[1];
    const ways=xml.filter(l=>l.includes('<nd ref="'+id+'"'));
    if (!ways.some(l=>l.includes('k="highway" v="footway"')) ||
        ways.some(l=>l.includes('k="railway" v="rail"'))) return {failure:'unjoined XML platform'};
  }
  return {platforms:pads.length,layout:record.layout};
}

const totals = halts ? { halt: 0 } : { mainline: 0, surface: 0 };
const seeds = halts ? ['barney','Halcyon','Ember-Field','Survey-2e9b09eb','Survey-68271ec3','Jolier']
  : ['Halcyon','Survey-5e84131d','tidal-5'];
for (const seed of seeds) {
  const w=new World(seed);
  const home=seed==='tidal-5'?coastalPlaces(w).find(t=>t.metro):w.home;
  const stops=halts ? coastalPlaces(w).filter(t=>t.head).map(t=>({id:t.id+'/halt',p:t.stop,type:'halt'}))
    : sample(w,home);
  const rows=stops.map(stop=>{
    const result={ seed,...stop,...inspect(w,stop) };
    if (inventory || result.failure) console.log(JSON.stringify(result));
    return result;
  });
  for (const type of Object.keys(totals)) {
    const batch=rows.filter(r=>r.type===type), seen=batch.length;
    const served=batch.filter(r=>r.platforms), connected=served.length;
    const paired=served.filter(r=>r.platforms>1).length;
    const percent=Math.round(connected/seen*10000)/100;
    totals[type]+=seen;
    console.log(JSON.stringify({seed,type,seen,connected,paired,percent}));
    if (!seen || connected < seen*0.98) process.exitCode=1;
  }
}
if (halts ? totals.halt<1 : totals.mainline<100 || totals.surface<30) process.exitCode=1;
