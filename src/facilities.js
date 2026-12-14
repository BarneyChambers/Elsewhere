// Civil aerodromes and restricted land are planned before individual farms.
// Each host searches a fixed area. Results are independent of tile order, zoom
// and the current camera. Nothing in this file comes from real-world sites.
import {add,sub,normal,unit,dot,dist2,dist,lerp,roll,hash,random,centerBox,bounds,pad,hits,contains,overlaps,rectangle,point,line,polygon,Grid} from './math.js';
import {placeName,streetName} from './names.js';
import {labelled,languages} from './languages.js';
import {coastBelt,coastalPlaces} from './coast.js';
import {metroLayout} from './metro.js';
import {roadSettlements} from './fringe.js';
import {land} from './terrain.js';
import {rivers} from './drainage.js';
import {findSites,transport} from './network.js';
import {corridorIndex,clearOfCorridors} from './blocks.js';

const restrictedNames=[
 'Zone militaire de @','Militärgebiet @','@ Military Area','Zona militar de @','@ militärområde',
 '@ Military Area','@演習場','@军事区','@ सैन्य क्षेत्र','منطقة @ العسكرية','@ সামরিক এলাকা',
 'Zona militar de @','Kawasan Militer @','@ فوجی علاقہ','Военная зона @','@ Askerî Bölgesi','Area militare di @'
];
const regionalHost=t=>!t.metro&&roll(t.s,271)<.118;
const campusReach=t=>t.metro?42100:t.head?12800:17400;
const minimumRadius=t=>t.metro?14800:t.head?0:3400;
const usableRoad=new Set(['primary','secondary','tertiary','unclassified']);
function headHost(w){
  const sites=coastalPlaces(w).filter(t=>t.head);
  return sites.find(t=>t.port)||sites[0];
}
// Rural sites own disjoint catchments. In a metropolitan region the major city
// has priority over regional candidates. Coastal towns share a single airport.
function independentHost(w,t){
  if(t.metro)return true;
  if(!t.head&&!regionalHost(t))return false;
  const head=headHost(w);
  if(!t.head&&head&&dist2(t.p,head.p)<34500**2)return false;
  for(const q of findSites(w,centerBox(t.p,71500),0)){
    if(q.id===t.id)continue;
    if(q.metro&&dist2(q.p,t.p)<67400**2)return false;
    if(!t.head&&regionalHost(q)&&q.id<t.id&&dist2(q.p,t.p)<37700**2)return false;
  }
  return true;
}
function recentered(t,plan){
  const {u,v,p}=plan;
  const d=sub(t.p,p);
  return [Math.max(0,Math.abs(dot(d,u))-plan.length/2),
    Math.max(0,Math.abs(dot(d,v))-plan.width/2)];
}
function reserveOverlaps(items,ring,box=bounds(ring)){
  return items.some(f=>hits(f.box,box)&&overlaps(f.p,ring));
}
export function facilityReservations(sites) {
  if(!sites.length)return null;
  const areas=sites.map(c=>c.zone);
  return (ring,box)=>reserveOverlaps(areas,ring,box);
}
function campusSites(w,t){
  if(!independentHost(w,t))return [];
  const limit=campusReach(t),b=centerBox(t.p,limit+2800);
  const towns=findSites(w,pad(b,8800),2);
  const roads=transport(w,b,2),buffers=[],parcels=new Grid(860);
  if(t.head)roads.push(...coastBelt(w).filter(f=>f.kind==='line'));
  if(t.metro){
    const m=metroLayout(w,t),ring=m.ground.planning;
    m.ribbon??=roadSettlements(w,t,m.network,m.nearby);
    roads.push(...m.network.filter(f=>!f.tags.tunnel),...m.ribbon.streets);
    buffers.push(line('metro-limit',ring.concat([ring[0]]),{}));
    for(const a of m.ribbon.blocks)parcels.add(a.box,a);
  }
  const water=rivers(w,b,14).filter(f=>f.tags.waterway||f.surface==='basin');
  const corridor=corridorIndex([...roads,...water,...buffers],b,515);
  const nearby=new Grid(1900);
  for(const v of towns)if(!v.metro)nearby.add(centerBox(v.p,v.r*1.65+190),v);
  const origin=t.head?w.earth.head.at(-5250,0):t.p;
  const min=minimumRadius(t),candidates=[];
  for(const f of roads){
    if(!usableRoad.has(f.tags.highway)||f.id.includes('/artery')||f.approach)continue;
    for(let j=1;j<f.p.length;j++){
      const a=f.p[j-1],q=f.p[j],r=dist2(a,q);
      if(r<43**2)continue;
      const p=lerp(a,q,.5),d=dist(p,t.p);
      if(d<min||d>limit-1700)continue;
      if(t.head&&dist2(p,origin)>8500**2)continue;
      const s=hash(f.id+'/'+j,t.s),dir=unit(sub(a,q));
      for(const side of [-1,1]){
        const u=side===1?dir:sub([0,0],dir);
        const cost=dist(p,origin)*.31+roll(s,side+13)*3560+
          (f.tags.highway==='unclassified'?340:0)+(t.head?Math.abs(dot(u,w.earth.head.v))*3200:0);
        candidates.push({gate:p,u,v:normal(u),s,road:f.id,cost});
      }
    }
  }
  candidates.sort((a,b)=>a.cost-b.cost||a.s-b.s);
  const sites=[],reserved=[];
  function choose(kind,sizes){
    const large=t.metro;
    for(const [length,width] of sizes){
      const reach=Math.hypot(length,width)*.5;
      for(const row of candidates){
        const {u,v,s,gate}=row,approach=110+roll(s,54)*(large?259:139);
        const p=add(gate,v,-(width*.5+approach));
        const d=dist2(p,t.p);
        if(d<(min+reach)**2||d>(limit-reach)**2||land(w,...p)<.014)continue;
        if(reserved.some(c=>dist2(p,c.p)<(reach+3100)**2))continue;
        const plan={...row,p,length,width,large,kind};
        const ps=rectangle(p,u,length+68,width+84),box=bounds(ps);
        if(nearby.test(pad(box,120),q=>{
          const [dx,dy]=recentered(q,plan);
          return dx*dx+dy*dy<(q.r*1.6+145)**2
            ||dist2(q.p,gate)<(q.r*1.59+175)**2;
        }))continue;
        if(t.metro&&contains(p,metroLayout(w,t).ground.planning))continue;
        if(!clearOfCorridors(ps,box,corridor))continue;
        if(parcels.test(box,a=>hits(a.box,box)&&overlaps(ps,a.ps)))continue;
        const roadEnd=add(p,v,width*.5+14);
        const link=rectangle(lerp(gate,roadEnd,.59),u,22,approach-44);
        if(!clearOfCorridors(link,bounds(link),corridor))continue;
        if(parcels.test(pad(bounds(link),32),a=>overlaps(link,a.ps)))continue;
        // The terrain check includes the full runway strip and its ends.
        const samples=[];
        let valid=true;
        for(let k=-5;k<=5&&valid;k++)for(let l=-2;l<=2;l++){
          const q=add(add(p,u,length*k/10),v,width*l/4);
          if(land(w,...q)<.003){valid=false;break}
          if((k%5===0)&&(l%2===0))samples.push(w.terrainAt(...q).elevation);
        }
        if(!valid||Math.max(...samples)-Math.min(...samples)>(large?109:91))continue;
        if(Math.min(...samples)>3500)continue;
        const campus=buildCampus(t,plan);
        sites.push(campus);reserved.push(plan);return true;
      }
    }
    return false;
  }
  const primary=t.metro||t.head||roll(t.s,272)<.68;
  if(primary&&candidates.length){
    choose('aerodrome',t.metro?[[4090,1710],[3680,1440],[3160,1270],[2770,1080],[2360,910]]:
      t.head?[[2570,908],[2170,790],[1680,710]]:[[2660,960],[2140,847],[1850,742]]);
  }
  if(t.metro&&!t.coast||!primary)
    choose('military',[[2030,1470],[1540,1320],[1270,970],[961,737]]);
  return sites;
}
export function facilitiesFor(w,t){
  return w.campuses.get(t.id,()=>campusSites(w,t));
}
export function facilitiesIn(w,b){
  const hosts=findSites(w,pad(b,42200),0);
  const head=headHost(w);if(head&&hits(centerBox(head.p,12900),b))hosts.push(head);
  const sites=[];
  for(const t of hosts){
    if(!(t.metro||t.head||regionalHost(t))||!hits(centerBox(t.p,campusReach(t)),b))continue;
    const radius=minimumRadius(t);
    if(radius&&Math.max((b[0]-t.p[0])**2,(b[2]-t.p[0])**2)+Math.max((b[1]-t.p[1])**2,(b[3]-t.p[1])**2)<radius*radius)continue;
    for(const c of facilitiesFor(w,t))if(hits(c.box,b))sites.push(c);
  }
  return sites;
}
function buildCampus(t,plan){
  const {kind,p,gate,u,v,length,width,s}=plan,airport=kind==='aerodrome';
  const id=t.id+'/'+kind,w=length*.5,h=width*.5,randomizer=random(s);
  const at=(x,y)=>add(add(p,u,x),v,y);
  const relative=(x,y)=>at(x*w,y*h);
  const local=ps=>ps.map(([x,y])=>relative(x,y));
  const name=airport?labelled(t.l,'airport',t.name):restrictedNames[t.l].replace('@',placeName(t.l,hash(id,t.s)));
  const tags=airport?{aeroway:'aerodrome','aerodrome:type':t.metro?'international':'regional',name}
    :{landuse:'military',access:'private',name};
  tags['name:'+languages[t.l].code]=name;
  const boundary=airport?local([
    [-1,-.92],[-.96,-1],[-.25,-.95],[.21,-1],[.94,-.96],[1,-.82],[.98,.29],
    [.74,.31],[.71,.68],[.45,.71],[.39,.96],[.09,.93],[-.17,1],[-.54,.95],[-.6,.74],[-.78,.72],[-.76,.36],[-.98,.29]
  ]):local([
    [-.94,-.83],[-.28,-.94],[-.13,-.74],[.15,-.8],[.16,-.95],[.93,-.89],[.94,-.43],
    [.77,-.31],[.97,.17],[.77,.63],[.41,.69],[.26,.99],[-.19,.9],[-.35,.67],[-.96,.77],[-.92,.38],[-.76,.28],[-.99,-.19]
  ].map(([x,y])=>[x+randomizer(-.053,.053),y+randomizer(-.044,.044)]));
  const zone=polygon(id,boundary,tags,{surface:'campus'}),features=[zone],roads=[];
  const site={id,kind,name,p,zone,features,roads,host:t.id,box:zone.box};
  if(!airport)return site;
  const areaFeature=(suffix,ps,tags,detail=12)=>features.push(polygon(id+'/'+suffix,ps,tags,{detail}));
  const flight=(suffix,ps,tags,detail)=>features.push(line(id+'/'+suffix,ps,tags,{detail}));
  const groundRoad=(suffix,ps,attrs={})=>roads.push(line(id+'/'+suffix,ps,{highway:'service',surface:'asphalt',maxspeed:'30',...attrs}));
  const runwayWidth=w>1500?58:39,dual=w>1760&&h>=700;
  const heading=Math.round(Math.atan2(u[0],-u[1])*18/Math.PI);
  const ref=n=>String((n+36)%36||36).padStart(2,'0');
  // A shared station table keeps turnoffs connected to both centre lines.
  const stations=[-.86,-.70,-.46,-.23,0,.23,.46,.70,.86];
  const tw=(suffix,ps,ref)=>flight('taxi/'+suffix,ps,{aeroway:'taxiway',ref,surface:'asphalt',width:dual?'23':'18'},12);
  const taxiLevel=.195;
  for(const [idx,y] of (dual?[-.67,-.074]:[-.44]).entries()){
    const d=idx===0?'L':'R',opposite=idx===0?'R':'L',number=ref(heading)+(dual?d:'')+'/'+ref(heading+18)+(dual?opposite:'');
    const span=idx===0?.932:.91;
    const xs=[-span,...stations,span];
    flight('runway/'+idx,xs.map(x=>relative(x,y)),{aeroway:'runway',ref:number,width:String(runwayWidth),surface:'asphalt'},9);
    const parallel=dual&&idx===0?-.41:taxiLevel;
    const letter=idx===0?'A':'B';
    tw(letter,stations.map(x=>relative(x,parallel)),letter);
    for(const [j,k] of [0,2,4,6,8].entries()){
      const x=stations[k],bend=k===0?.046:k===8?-.046:0;
      tw(letter+j,local([[x,y],[x,(y+parallel)*.5],[x+bend,parallel]]),letter+(j+1));
    }
  }
  if(dual)for(const [j,x] of [-.70,0,.70].entries())
    tw('cross'+j,local([[x,-.41],[x,-.074],[x,taxiLevel]]),'C'+(j+1));
  const apron=local([[-.66,.258],[.64,.258],[.64,.517],[.36,.517],[.34,.683],[-.35,.683],[-.35,.531],[-.66,.531]]);
  areaFeature('apron',apron,{aeroway:'apron',surface:'concrete'},11);
  const accesses=[-.46,-.23,0,.23,.46];
  for(const [i,x] of accesses.entries())tw('apron'+i,local([[x,taxiLevel],[x,.36]]),'P'+(i+1));
  tw('apron',local([[-.57,.36],...accesses.map(x=>[x,.36]),[.57,.36]]),'P');
  const terminal=local([[-.27,.556],[-.127,.556],[-.127,.502],[-.071,.502],[-.071,.569],
    [.073,.569],[.073,.502],[.131,.502],[.131,.56],[.26,.56],[.26,.65],[.09,.65],
    [.09,.714],[-.094,.714],[-.094,.65],[-.27,.65]]);
  areaFeature('terminal',terminal,{aeroway:'terminal',building:'transportation',ref:'1','building:levels':dual?'4':'2'},12);
  let number=1;
  for(const x of [-.23,-.177,-.115,-.057,0,.056,.11,.172,.23]){
    flight('stand/'+number,local([[x-.009,.36],[x,.405],[x,.46]]),{aeroway:'parking_position',ref:String(number)},15);
    const y=Math.abs(x)<.071?.569:Math.abs(x)<.14?.502:x<0?.556:.56;
    features.push(point(id+'/gate'+number,relative(x,y),{aeroway:'gate',ref:String(number++)},{detail:16}));
  }
  for(const [i,x] of [-.58,-.479,-.382,.40,.499,.598].entries()){
    areaFeature('hangar'+i,rectangle(relative(x,.593),u,w*.075,h*.121),{building:'hangar',aeroway:'hangar'},13);
  }
  for(const [i,x] of [-.247,.243].entries()){
    areaFeature('parking'+i,rectangle(relative(x,.798),u,w*.175,h*.142),{amenity:'parking',parking:'surface',access:'customers'},13);
  }
  // The access road begins on the exact segment that was used to site the field.
  const mid=relative(0,.86),drop=relative(0,.751);
  groundRoad('entrance',[gate,relative(0,.952),mid],{highway:'tertiary',name:streetName(t.l,hash(id),true,name),lanes:'2',maxspeed:'50'});
  groundRoad('forecourt',[mid,...local([[-.104,.86],[-.132,.83],[-.132,.781],[-.104,.751]]),drop,...local([[.104,.751],[.132,.79],[.132,.83],[.104,.86]]),mid],{oneway:'yes'});
  for(const sign of [-1,1]){
    groundRoad('aisle'+sign,local([[sign*.132,.798],[sign*.244,.798],[sign*.305,.798]]),{service:'parking_aisle'});
  }
  features.push(point(id+'/bus',relative(.037,.734),{highway:'bus_stop',public_transport:'platform',bus:'yes',name},{detail:15}));
  site.gate=gate;site.road=plan.road;site.terminal=relative(0,.631);
  site.box=bounds([...boundary,gate]);
  return site;
}

