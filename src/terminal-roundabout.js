// A through road at a two-hall airport has four arms, but the two
// forecourts return and depart in opposite directions. Use the surveyed
// axes so mirrored land plots still circulate counter-clockwise.
import { TAU, add, bounds, contains, dir, dist, dot, intersection, line, nearest, normal, point, polygon, sub, unit } from './math.js';
import { droppedKerbs } from './active-streets.js';

const distributorRadius = 16;
const distributorAngle = 25 * Math.PI / 180;
const distributorLane = {
  lanes:'1', oneway:'yes', maxspeed:'20', surface:'asphalt', foot:'no', bicycle:'no'
};
const distributorPath = {
  highway:'footway', footway:'sidewalk', width:'2.5', surface:'paving_stones',
  bicycle:'designated', foot:'designated', segregated:'no', wheelchair:'yes'
};

// Retain each original join exactly on both incident ways, including the
// join either side of ±π. The closed ring repeats just its starting node.
function distributorArc(centre, a, b, sense) {
  const v = sub(a,centre), w = sub(b,centre);
  const start = Math.atan2(v[1],v[0]), end = Math.atan2(w[1],w[0]);
  const sweep = (sense*(end-start)+TAU)%TAU;
  const n = Math.ceil(sweep*45/TAU), radius = dist(a,centre);
  const path = [a];
  for (let i = 1; i < n; i++) path.push(add(centre,dir(start+sense*sweep*i/n),radius));
  return [...path,b];
}

function distributorArm(centre, road, last, name) {
  const d = unit(sub(road.p.at(last ? -2 : 1),centre)), v = normal(d);
  return {
    d, v, angle:Math.atan2(d[1],d[0]), road, last, name,
    at:(r,z=0)=>add(add(centre,d,r),v,z)
  };
}

// The refuge separates the streams, with a level gap shared by the two
// lowered kerbs. A single one-way approach needs just one crossing.
function distributorCrossing(roads, features, id, a, b, lanes, kind) {
  const along = unit(sub(b,a)), points = [];
  for (const [i,{road,p,u}] of lanes.entries()) {
    const mark = point(id+'/mark'+i,p,{
      highway:'crossing', crossing:'uncontrolled', crossing_ref:'zebra',
      bicycle:'yes', tactile_paving:'yes', wheelchair:'yes'
    },{detail:15,rotary:{kind:'mark',road:id,host:road.id}});
    const ramps = [];
    droppedKerbs(mark.id,p,road,u,along,ramps,16);
    features.push(mark,...ramps);
    points.push(p,...ramps.map(f=>f.p[0]));
  }
  points.sort((p,q)=>dot(sub(p,q),along));
  const split = lanes.length>1;
  roads.push(line(id,[a,...points,b],{
    ...distributorPath, footway:'crossing', crossing:'uncontrolled', 'crossing:island':split?'yes':'no'
  },{detail:13,rotary:{kind,split}}));
}

function distributorRefuge(features, arm, id) {
  const parts = [
    [[20.6,-0.35],[21.4,-1.04],[26.1,-1.04],[26.8,-0.62]],
    [[31.2,-0.62],[31.9,-1.04],[37,-1.04],[41.5,-0.25]]
  ];
  for (const [i,side] of parts.entries()) {
    const ps = [...side,...side.slice().reverse().map(([r,z])=>[r,-z])];
    features.push(polygon(id+'/splitter'+i,ps.map(([r,z])=>arm.at(r,z)),{
      traffic_calming:'island', surface:'concrete'
    },{detail:14,rotary:{kind:'island',role:'splitter'}}));
  }
}

export function terminalRoundabout(site) {
  const road = name=>site.roads.find(f=>f.id===site.id+'/'+name);
  const entrance = road('entrance'), transfer = road('transfer');
  const centre = entrance.p.at(-1), id = site.id+'/roundabout';
  const gate = distributorArm(centre,entrance,true,'gate');
  const spine = distributorArm(centre,road('terminal-link'),false,'spine');
  const first = distributorArm(centre,road('forecourt'),true,'T1');
  const second = distributorArm(centre,road('forecourt2'),false,'T2');
  const arms = [gate,spine,first,second].sort((a,b)=>a.angle-b.angle);
  const features = [], roads = [], changes = [], joins = [];
  const sidewalk = (suffix,ps)=>roads.push(line(id+'/'+suffix,ps,{...distributorPath},{
    detail:13,rotary:{kind:'pavement'}
  }));
  for (const [i,arm] of arms.entries()) {
    const {road:f,last,name,at,d} = arm;
    const next = arms[(i+1)%arms.length];
    if (dist(f.p.at(last?-2:1),centre)<70 || dot(d,next.d)>0.48) return;
    const trunk = at(54), end = arm===gate ? [at(64),trunk] : [trunk];
    const p = last ? [...f.p.slice(0,-1),...end] : [trunk,...f.p.slice(1)];
    changes.push([f,p]);
    const stem = id+'/'+name;
    const twoWay = !f.tags.oneway, lanes = [];
    if (twoWay) distributorRefuge(features,arm,stem);
    for (const side of twoWay?[-1,1]:[last?-1:1]) {
      const inbound = side<0;
      const join = at(distributorRadius*Math.cos(distributorAngle),side*distributorRadius*Math.sin(distributorAngle));
      const path = [trunk,at(45,side*1.7),at(38,side*3.5),at(29,side*3.5),at(23,side*3.5),
        at(20,side*3.5),at(17.8,side*3.9),at(16.2,side*4.7),join];
      const destination = inbound ? (arm===gate ? 'T1;T2' : 'Exit') : arm===gate ? 'Exit' : arm===spine ? 'T1' : 'T2';
      const lane = line(stem+(inbound?'/in':'/out'),inbound?path:path.slice().reverse(),{
        ...distributorLane, highway:'unclassified', width:'4.4', destination
      },{detail:12,rotary:{kind:'arm',inbound,side:name,axis:d,crossing:path[3]}});
      roads.push(lane);
      lanes.push({road:lane,p:path[3],u:d});
      joins.push({p:join,angle:arm.angle+side*distributorAngle});
      if (inbound) features.push(point(stem+'/yield',path[5],{
        highway:'give_way', direction:'forward'
      },{detail:15,rotary:{kind:'yield',axis:d}}));
    }
    distributorCrossing(roads,features,stem+'/crossing',at(29,-9),at(29,9),lanes,'crossing');
    sidewalk(name+'/arc',distributorArc(centre,at(29,9),next.at(29,-9),1));
  }

  // Both sides of the arrival road join the walking circuit. On the far
  // side, continue beside the spine and cross one forecourt to reach the
  // inter-terminal walk without sending a pedestrian onto the ring.
  for (const side of [-1,1]) sidewalk('gate/walk'+side,[gate.at(64,side*9),gate.at(29,side*9)]);
  distributorCrossing(roads,features,id+'/gate/join',gate.at(64,-9),gate.at(64,9),
    [{road:entrance,p:gate.at(64),u:gate.d}],'approach');
  const a = spine.at(29,9), b = nearest(a,...transfer.p);
  const upper = [first.road,second.road].map((f,i)=>{
    const [p,q] = i ? f.p.slice(-2) : f.p;
    const hit = intersection(a,b,p,q);
    return hit && {road:f,p:hit.p,u:unit(sub(q,p))};
  }).find(Boolean);
  if (!upper) return;
  const near = add(upper.p,spine.d,-6), far = add(upper.p,spine.d,6);
  sidewalk('spine/walk',[a,near]);
  distributorCrossing(roads,features,id+'/spine/join',near,far,[upper],'approach');
  sidewalk('spine/transfer',[far,b]);

  joins.sort((a,b)=>b.angle-a.angle);
  const ring = [joins[0].p], arrows = [];
  for (const [i,{p}] of joins.entries()) {
    const arc = distributorArc(centre,p,joins[(i+1)%joins.length].p,-1);
    ring.push(...arc.slice(1));
    arrows.push(arc[Math.floor(arc.length/2)]);
  }
  roads.push(line(id,ring,{
    ...distributorLane, highway:'tertiary', junction:'roundabout', width:'5.2'
  },{detail:12,rotary:{kind:'ring',centre,arrows}}));
  const island = ring.slice(0,-1).map(p=>add(centre,unit(sub(p,centre)),12.6));
  features.push(polygon(id+'/island',island,{landuse:'grass',surface:'grass'},{
    detail:12,rotary:{kind:'island',role:'centre',centre}
  }));

  // Keep the old four-way junction intact if a smaller site cannot fit
  // the whole crossing and both approaches within the public frontage.
  if ([...roads,...features].some(f=>f.p.some(p=>!contains(p,site.zone.p)))) return;
  for (const [f,p] of changes) {
    f.p = p;
    f.box = bounds(p);
    // Keep the original approach furniture and parked-vehicle IDs for
    // the unaffected length between the city gate and the new crossing.
    if (f!==entrance) {
      f.rotary = {kind:'feeder'};
      // The public walks reach both kerbs. A tie at the upper zebra
      // must not send a pedestrian along the two forecourt traffic lanes.
      f.tags = {...f.tags, foot:'no', bicycle:'no'};
    }
    if (f===spine.road) f.tags.width = '7.1';
  }
  site.roads.push(...roads);
  site.features.push(...features);
}
