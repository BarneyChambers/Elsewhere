import {booleanRings,ringExterior} from './geometry.js';
import {boxMid,hits,lerp,dist2,area,segDist2,polygon,line,Grid} from './math.js';
import {nodeLines} from './topology.js';
import {VERSION} from './world.js';

export const ANCHOR={lat:50.63,lon:-30};
const RAD=Math.PI/180,R=6378137;
export function projection(origin,anchor=ANCHOR) {
  const k=1/(R*Math.cos(anchor.lat*RAD)),phi=Math.asinh(Math.tan(anchor.lat*RAD));
  return p=>[anchor.lon+(p[0]-origin[0])*k/RAD,Math.atan(Math.sinh(phi-(p[1]-origin[1])*k))/RAD];
}
// Liang-Barsky clips a line without fusing the two sides of a boundary.
export function clipLine(ps,b) {
  const lines=[];let path=[];
  const done=()=>{if(path.length>=2)lines.push(path);path=[]};
  for(let j=1;j<ps.length;j++){
    const a=ps[j-1],c=ps[j];let t0=0,t1=1;
    for(let i=0;i<2;i++){
      const d=c[i]-a[i];
      if(d===0){if(a[i]<b[i]||a[i]>b[i+2]){t0=2;break}}
      else{
        const x=(b[i]-a[i])/d,y=(b[i+2]-a[i])/d;
        t0=Math.max(t0,Math.min(x,y));t1=Math.min(t1,Math.max(x,y));
      }
    }
    if(t1<=t0){done();continue}
    const p=t0?lerp(a,c,t0):a,q=t1===1?c:lerp(a,c,t1);
    if(path.length&&dist2(p,path.at(-1))>1e-10)done();
    if(!path.length)path.push(p);
    path.push(q);
    if(t1<1)done();
  }
  done();return lines;
}
function cleanRing(ps) {
  const out=[];
  for(const p of ps)if(!out.length||dist2(p,out.at(-1))>.000004)out.push(p);
  if(out.length>1&&dist2(out[0],out.at(-1))<.000004)out.pop();
  return out;
}
function pieceFeature(f,rings,i){
  const [p,...holes]=rings.map(cleanRing);
  if(p.length<3||Math.abs(area(p))<.18)return;
  const extra=holes.length?{holes:holes.filter(h=>h.length>2&&Math.abs(area(h))>.18)}:{};
  if(f.surface)extra.surface=f.surface;
  return polygon(f.id+(i?'#'+i:''),p,f.tags,extra);
}
export function clipFeatures(features,b){
  const out=[],rect=[[[b[0],b[1]],[b[2],b[1]],[b[2],b[3]],[b[0],b[3]],[b[0],b[1]]]];
  for(const f of features){
    if(!hits(f.box,b))continue;
    const contained=f.box[0]>=b[0]&&f.box[1]>=b[1]&&f.box[2]<=b[2]&&f.box[3]<=b[3];
    if(f.kind==='point'){out.push(f);continue}
    if(f.kind==='line'){
      if(contained){out.push(f);continue}
      clipLine(f.p,b).forEach((ps,i)=>out.push(line(f.id+(i?'#'+i:''),ps,f.tags)));
    }else if(contained&&!f.surface&&f.p.length<26)out.push(f);
    else{
      const clipped=booleanRings(ringExterior(f),[rect],'intersect');
      clipped.forEach((rings,i)=>{const a=pieceFeature(f,rings,i);if(a)out.push(a)});
    }
  }
  return out;
}
// Carto orders land cover by visible surface area. Clip underlying forest
// and fields so they cannot redraw through built-up land or waterways.
function eraseUnderlays(fs) {
  const mask=new Grid(400);
  for(const f of fs)if(f.kind==='area'&&(f.tags.aeroway==='aerodrome'||f.tags.landuse==='military'||f.tags.landuse==='residential'||f.tags.natural==='water'||f.tags.landuse==='industrial'||f.tags.landuse==='commercial'||f.tags.landuse==='retail'||f.tags.amenity||f.tags.leisure==='park'))mask.add(f.box,f);
  const result=[];
  for(const f of fs){
    if(f.surface!=='cover'&&f.surface!=='field'){result.push(f);continue}
    const cover=mask.query(f.box).filter(e=>hits(e.box,f.box));
    if(!cover.length){result.push(f);continue}
    const rings=booleanRings(ringExterior(f),cover.map(ringExterior),'subtract');
    rings.forEach((p,i)=>{
      const piece=pieceFeature(f,p,0);
      if(piece&&Math.abs(area(piece.p))>12){piece.id=f.id+'~'+i;result.push(piece)}
    });
  }
  return result;
}
function attachEntrances(fs){
  const doors=new Map();
  for(const f of fs){
    const id=f.tags.entrance?f.id.slice(0,-5):f.tags.aeroway==='gate'?f.id.split('/gate')[0]+'/terminal':null;
    if(!id)continue;
    if(!doors.has(id))doors.set(id,[]);
    doors.get(id).push(f.p[0]);
  }
  return fs.map(f=>{
    const points=f.tags.building&&doors.get(f.id);
    if(!points)return f;
    const p=[];
    for(let i=0;i<f.p.length;i++){
      const a=f.p[i],b=f.p[(i+1)%f.p.length];
      p.push(a,...points.filter(q=>segDist2(q,a,b)<1e-5).sort((u,v)=>dist2(a,u)-dist2(a,v)));
    }
    return {...f,p};
  });
}
export function extract(world,b,{zoom=19,anchor=ANCHOR,origin=boxMid(b)}={}){
  if(Math.abs(anchor.lon)>179||Math.abs(anchor.lat)>83)throw new RangeError('Choose an anchor clear of the map edges');
  const clipped=eraseUnderlays(clipFeatures(world.query(b,zoom),b));
  const network=[],other=[];
  for(const f of clipped){
    if(f.kind==='line'&&(f.tags.highway||f.tags.railway||f.tags.waterway||f.tags.aeroway))network.push(f);
    else other.push(f);
  }
  const stations=other.filter(f=>f.tags.railway==='station'||f.tags.highway==='crossing'||f.tags.highway==='traffic_signals').map(f=>f.p[0]);
  const {lines,crossings}=nodeLines(network,{spacers:stations});
  const byId=new Map(attachEntrances(other).map(f=>[f.id,f]));
  for(const f of lines.concat(crossings))byId.set(f.id,f);
  const features=Array.from(byId.values()).sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
  return {version:VERSION,seed:world.seed,bounds:b,origin,anchor,zoom,features};
}
export function toGeoJSON(bundle) {
  const project=projection(bundle.origin,bundle.anchor);
  const map=p=>project(p).map(x=>Number(x.toFixed(7)));
  const items=bundle.features.map(f=>{
    const t=f.kind==='point'?'Point':f.kind==='line'?'LineString':'Polygon';
    const coords=t==='Point'?map(f.p[0]):t==='LineString'?f.p.map(map):[f.p,...(f.holes||[])].map((ring,i)=>{
      const out=ring.map(map);
      if((area(out)>0)!==(i===0))out.reverse();
      out.push(out[0]);return out;
    });
    return {type:'Feature',id:f.id,properties:{...f.tags},geometry:{type:t,coordinates:coords}};
  });
  return {type:'FeatureCollection',generator:'Elsewhere '+bundle.version,synthetic:true,seed:bundle.seed,origin:bundle.origin,anchor:bundle.anchor,features:items};
}
function xmlEscape(s){
  return String(s).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'})[ch]);
}
function xmlTags(tags){
  let str='';
  for(const [k,v] of Object.entries(tags))if(v!==null&&v!==undefined&&v!=='')str+='<tag k="'+xmlEscape(k)+'" v="'+xmlEscape(v)+'"/>';
  return str;
}
// IDs are positive, consecutive, local to this file, and ordered by object type.
// They never refer to real OSM objects. Do not merge or upload generated data.
export function toOSM(bundle) {
  const project=projection(bundle.origin,bundle.anchor);
  const nodes=[],ways=[],relations=[],lookup=new Map();
  function node(p,tags){
    const coord=project(p),x=coord[0].toFixed(7),y=coord[1].toFixed(7),k=x+','+y;
    if(lookup.has(k)){
      const id=lookup.get(k);
      if(tags)nodes[id-1].tags={...nodes[id-1].tags,...tags};
      return id;
    }
    const id=nodes.length+1;
    nodes.push({x,y,tags,id,X:Math.round(+x*1e7),Y:Math.round(+y*1e7)});lookup.set(k,id);return id;
  }
  function way(refs,tags={}){
    const id=ways.length+1;
    ways.push('<way id="'+id+'" version="1">'+refs.map(i=>'<nd ref="'+i+'"/>').join('')+xmlTags(tags)+'</way>');
    return id;
  }
  function chain(refs,tags){
    const members=[];
    for(let i=0;i<refs.length-1;i+=1999)members.push(way(refs.slice(i,i+2000),tags));
    return members;
  }
  function refs(ps,closed){
    const a=[];
    for(const p of ps){
      const id=node(p);
      if(id!==a.at(-1))a.push(id);
    }
    if(closed){
      if(a.length>1&&a.at(-1)===a[0])a.pop();
      // Remove folds created when very short clipped edges collapse on the
      // WGS84 10^-7 degree coordinate lattice. Preserve tagged entrances.
      for(let changed=true;changed&&a.length>=3;){
        changed=false;
        for(let i=0;i<a.length;i++){
          const p=nodes[a[(i-1+a.length)%a.length]-1],q=nodes[a[i]-1],r=nodes[a[(i+1)%a.length]-1];
          const x=q.X-p.X,y=q.Y-p.Y,u=r.X-q.X,v=r.Y-q.Y;
          if(x*v===y*u&&(x*u+y*v<=0||!q.tags)){
            a.splice(i,1);changed=true;break;
          }
        }
      }
      if(a.length<3||new Set(a).size<3)return [];
      a.push(a[0]);
    }
    return a;
  }
  const routeMembers=new Map();
  for(const f of bundle.features){
    if(f.kind==='point'){node(f.p[0],f.tags);continue}
    if(f.kind==='line'){
      const ids=refs(f.p,false);
      if(ids.length<2)continue;
      const members=chain(ids,f.tags);
      if(f.tags.highway&&f.tags.ref){
        const k=f.id.split('/part/')[0].split('/bridge/')[0].split('#')[0].split(':')[0];
        if(!routeMembers.has(k))routeMembers.set(k,{ref:f.tags.ref,members:[]});
        routeMembers.get(k).members.push(...members);
      }
      continue;
    }
    const outer=refs(f.p,true);if(!outer.length)continue;
    if(outer.length<=2000&&!f.holes?.length)way(outer,f.tags);
    else {
      const members=chain(outer).map(id=>[id,'outer']);
      for(const r of f.holes||[]){
        const h=refs(r,true);if(h.length)members.push(...chain(h).map(id=>[id,'inner']));
      }
      relations.push({tags:{type:'multipolygon',...f.tags},members});
    }
  }
  for(const r of routeMembers.values())if(r.members.length>1)relations.push({tags:{type:'route',route:'road',ref:r.ref},members:r.members.map(i=>[i,''])});
  const [x1,y2]=project(bundle.bounds.slice(0,2)),[x2,y1]=project(bundle.bounds.slice(2,4));
  const lines=['<?xml version="1.0" encoding="UTF-8"?>',
    '<osm version="0.6" generator="Elsewhere '+bundle.version+' synthetic game data" upload="never" download="never">',
    '<bounds minlat="'+y1.toFixed(7)+'" minlon="'+x1.toFixed(7)+'" maxlat="'+y2.toFixed(7)+'" maxlon="'+x2.toFixed(7)+'"/>'];
  for(const n of nodes){
    const tag='<node id="'+n.id+'" version="1" lon="'+n.x+'" lat="'+n.y+'"';
    lines.push(n.tags?tag+'>'+xmlTags(n.tags)+'</node>':tag+'/>');
  }
  for(const s of ways)lines.push(s);
  relations.forEach((r,i)=>lines.push('<relation id="'+(i+1)+'" version="1">'+
    r.members.map(([id,role])=>'<member type="way" ref="'+id+'" role="'+role+'"/>').join('')+xmlTags(r.tags)+'</relation>'));
  lines.push('</osm>');return lines.join('\n');
}
