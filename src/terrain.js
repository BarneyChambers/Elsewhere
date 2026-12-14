import {namingStyle} from './languages.js';
import {naturalCovers,coverScores} from './habitat.js';
import {climatePoint} from './relief.js';
import {continentalField} from './geography.js';
import {hashInt,roll,random,noise,TAU,sub,add,normal,dot,dir,dist,dist2,area,contains,gridHash,bounds,hits,pad,inside,lerp,eachCell,offset,point,line,polygon,simplify} from './math.js';
import {placeName} from './names.js';

const REGION=178000, BASIN=57400;
export function climate(world,i,j) {
  const s=gridHash(world.s^4129,i,j);
  return {id:'zone/'+i+'/'+j,s,k:Math.floor(roll(s,2)*6),
    p:[(i+.66*(roll(s,3)-.5))*REGION,(j+.66*(roll(s,4)-.5))*REGION]};
}
export function regionAt(w,p) {
  const x=p[0],y=p[1], i=Math.round(x/REGION),j=Math.round(y/REGION);
  let d=Infinity,nearest;
  for(let r=i-1;r<=i+1;r++)for(let c=j-1;c<=j+1;c++){
    const a=climate(w,r,c),cost=dist2(p,a.p);
    if(cost<d){d=cost;nearest=a}
  }
  return nearest;
}
// Analytical coastline. The opening settlement has a broad inland catchment.
export const land=continentalField;
// Trace a signed scalar field on a fixed triangulation. The edge keys are local
// grid indexes, so neighbouring sheets use exactly the same interpolated vertices.
export function contour(ix,iy,N,step,value) {
  const stride=N+1,v=[],xy=[],paths=new Map(),edge=new Map();
  for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
    const x=(ix*N+i)*step,y=(iy*N+j)*step;
    v.push(value(x,y));xy.push([x,y]);
  }
  let all=true,none=true;
  for(const a of v){if(a>=0)none=false;else all=false}
  if(none)return [];
  if(all)return [[xy[0],xy[N],xy.at(-1),xy[stride*N]]];
  const cut=(a,b)=>{
    const lo=Math.min(a,b),hi=Math.max(a,b),id=(lo+1)*v.length+hi;
    if(!edge.has(id))edge.set(id,lerp(xy[lo],xy[hi],v[lo]/(v[lo]-v[hi])));
    return id;
  };
  const tri=(a,b,c)=>{
    const A=v[a]>=0,B=v[b]>=0,C=v[c]>=0;
    if(A===B&&A===C)return;
    if(A!==B&&B!==C)A?paths.set(cut(a,b),cut(b,c)):paths.set(cut(b,c),cut(a,b));
    else if(B!==C&&C!==A)B?paths.set(cut(b,c),cut(c,a)):paths.set(cut(c,a),cut(b,c));
    else C?paths.set(cut(c,a),cut(a,b)):paths.set(cut(a,b),cut(c,a));
  };
  const rim=(a,b)=>{
    const A=v[a]>=0,B=v[b]>=0;
    if(A&&B)paths.set(a,b);
    else if(A)paths.set(a,cut(a,b));
    else if(B)paths.set(cut(a,b),b);
  };
  for(let j=0;j<N;j++){
    for(let i=0;i<N;i++){
      const a=j*stride+i,b=a+1,c=b+stride,d=a+stride;
      if((i+j)%2){tri(a,b,c);tri(a,c,d)}else{tri(a,b,d);tri(b,c,d)}
    }
    rim(j,j+1);rim((j+1)*stride-1,(j+2)*stride-1);
    rim(stride*N+j+1,stride*N+j);rim((j+1)*stride,j*stride);
  }
  const rings=[];
  while(paths.size){
    const start=paths.keys().next().value,ps=[];
    let t=start;
    do{ps.push(xy[t]||edge.get(t));const next=paths.get(t);paths.delete(t);t=next}while(t!==start&&t!==undefined);
    if(t===start&&ps.length>=3&&Math.abs(area(ps))>.0005*step*step)rings.push(ps);
  }
  return rings;
}
function fieldSheet(w,x,y,step,type) {
  const id=type+'/'+step+'/'+x+'/'+y;
  if(type==='sea'){
    const rings=contour(x,y,32,step,(a,b)=>-land(w,a,b));
    return contourAreas(rings,id,step*.015,{natural:'water',water:'sea'},'sea');
  }
  const N=32,total=(N+1)**2;
  const layers=naturalCovers.map(()=>new Float32Array(total)),active=new Set(),out=[];
  const climate={},scores=[];
  // Sample every climate value once. Winner minus runner-up is positive for
  // exactly one cover and changes sign along the common boundary.
  let cursor=0;
  for(let j=0;j<=N;j++)for(let i=0;i<=N;i++){
    const a=(x*N+i)*step,b=(y*N+j)*step;
    coverScores(w,a,b,climatePoint(w,a,b,climate),scores);
    let high=0,next=0,winner=-1;
    for(let k=0;k<scores.length;k++){
      if(scores[k]>high){next=high;high=scores[k];winner=k}
      else if(scores[k]>next)next=scores[k];
    }
    if(winner!==-1)active.add(winner);
    for(let k=0;k<layers.length;k++)layers[k][cursor]=scores[k]-(k===winner?next:high);
    cursor++;
  }
  for(const k of active){
    const natural=naturalCovers[k],values=layers[k],tags={natural};
    if(natural==='wood'){
      const q=climatePoint(w,(x+.5)*step*N,(y+.5)*step*N,{});
      tags.leaf_type=q.heat<.31?'needleleaved':q.heat>.67?'broadleaved':'mixed';
    }
    if(natural==='wetland')tags.wetland='marsh';
    cursor=0;
    const rings=contour(x,y,N,step,()=>values[cursor++]);
    out.push(...contourAreas(rings,id+'/'+natural,step*.018,tags,'cover'));
  }
  return out;
}
// Keep islands and interior clearings associated with the smallest containing
// outer ring. The same rule applies to water, vegetation and built-up areas.
export function contourAreas(rings,id,tolerance,tags,surface,minArea=0){
  const out=[],holes=[];
  for(const ring of rings){
    const a=area(ring);
    if(Math.abs(a)<minArea)continue;
    if(a<0){holes.push(ring);continue}
    let p=simplify(ring,tolerance);
    if(p.length<3)p=ring;
    out.push(polygon(id+'/'+out.length,p,tags,{surface}));
  }
  for(const ring of holes){
    const parent=out.filter(f=>inside(ring[0],f.box)&&contains(ring[0],f.p)).sort((a,b)=>area(a.p)-area(b.p))[0];
    if(parent){parent.holes??=[];parent.holes.push(ring)}
  }
  return out;
}
export function sheets(w,b,z,only=null) {
  let step=z>=14?50:z>=12?100:z>=10?400:z>=9?800:z>=8?1600:z>=7?3200:z>=6?5800:z>=5?10300:20000;
  const out=[];
  eachCell(b,step*32,(x,y)=>{
    for(const t of only?[only]:['sea','cover']){
      const list=w.sheets.get(t+x+'/'+y+'/'+step,()=>fieldSheet(w,x,y,step,t));
      for(const f of list)if(hits(f.box,b))out.push(f);
    }
  });
  return out;
}
// Stable Voronoi borders. Both sides use the same endpoints and undulation.
export function borders(w,b,z) {
  const out=[];
  eachCell(pad(b,1.35*REGION),REGION,(i,j)=>{
    const a=climate(w,i,j);
    if(inside(a.p,b)&&land(w,...a.p)>0)out.push(point(a.id,a.p,{place:'state',name:placeName(namingStyle(w,a.p,a.k),a.s)}));
    let ring=[[-2,-2],[2,-2],[2,2],[-2,2]].map(p=>add(a.p,p,REGION));
    const others=[];
    for(let x=-2;x<=2;x++)for(let y=-2;y<=2;y++)if(x||y){
      const f=climate(w,i+x,j+y);others.push(f);
      const n=sub(f.p,a.p),mid=lerp(a.p,f.p,.5),clipped=[];
      for(let k=0;k<ring.length;k++){
        const p=ring[k],q=ring[(k+1)%ring.length],s=dot(sub(p,mid),n),t=dot(sub(q,mid),n);
        if(s<=0)clipped.push(p);
        if((s<=0)!==(t<=0))clipped.push(lerp(p,q,s/(s-t)));
      }
      ring=clipped;
    }
    ring.forEach((p,e)=>{
      const q=ring[(e+1)%ring.length],m=lerp(p,q,.5);
      const f=others.find(r=>Math.abs(dist(m,r.p)-dist(m,a.p))<.01);
      if(!f||f.id<a.id||!hits(pad(bounds([p,q]),23000),b))return;
      const warp=([x,y])=>{
        const offsets=[54000,18600,5200,1470,437,110];
        return offsets.reduce((p,v,l)=>add(p,[noise(w.s+481+l,x/v,y/v),noise(w.s+581+l,x/v,y/v)],.205*v),[x,y]);
      };
      const n=Math.ceil(dist(p,q)/(z<8?1800:z<10?680:z<12?260:100));
      const ps=Array.from({length:n+1},(_,j)=>warp(lerp(p,q,j/n)));
      out.push(line(a.id+'-'+f.id,ps,{boundary:'administrative',admin_level:a.k===f.k?'4':'2'},{surface:'border'}));
    });
  });
  return out;
}

export function makeBasin(w) {
  const axis=dir(TAU*roll(w.s,401)),side=normal(axis);
  const move=roll(w.s,408)*530+200;
  return {axis,side,move};
}
function channel(w,id,t) {
  const s=hashInt(w.s+id*38197),warp=(j,len,amplitude)=>{
    const off=roll(s,j)*77;
    return amplitude*(noise(s+j,t/len+off,1.618)-noise(s+j,off,1.618));
  };
  return id*BASIN+w.basin.move+warp(12,93000,12890)+warp(13,31000,6420)+
    warp(14,9900,2400)+warp(15,2950,1020)+warp(16,980,360)+warp(17,420,87)+warp(18,155,23)+warp(19,66,4);
}
export function riverProximity(w,p) {
  const t=dot(p,w.basin.axis),x=dot(p,w.basin.side),i=Math.round(x/BASIN);
  return Math.min(...[i-1,i,i+1].map(j=>Math.abs(x-channel(w,j,t))));
}
function riverPiece(w,i,j,step,branch) {
  const {axis,side}=w.basin,span=11400,t0=j*span,rng=random(gridHash(w.s+8,i,j)),sign=(j%2)?-1:1;
  const anchor=t0+span*rng(.18,.83),reach=rng(7800,23400),fall=rng(4300,16300);
  const nameSeed=branch?gridHash(w.s+15,i,j):hashInt(w.s+51*i+730);
  const p0=add(add([0,0],axis,branch?anchor:0),side,channel(w,i,branch?anchor:0));
  const k=regionAt(w,p0).k,name=placeName(namingStyle(w,p0,k),nameSeed),width=branch?rng(4.5,16):49+roll(nameSeed,13)*70;
  const id=(branch?'branch/':'river/')+i+'/'+j;
  const n=Math.max(4,Math.ceil((branch?reach:span)/step)),ps=[],ws=[];
  for(let m=0;m<=n;m++){
    let t=t0+span*m/n,x=channel(w,i,t);
    if(branch){
      const v=1-m/n;
      t=anchor-fall*v+Math.min(1,v*25)*(noise(nameSeed,v*6,1)*810+noise(nameSeed+3,v*24,1)*220+noise(nameSeed+4,v*76,1)*59+noise(nameSeed+8,v*176,1)*19);
      x=channel(w,i,anchor)+sign*reach*v;
    }
    ps.push(add(add([0,0],axis,t),side,x));
    ws.push(width*(1+.26*noise(nameSeed+4,t/2100,1.5)+.11*noise(nameSeed+6,t/425,1.3))*(branch?.4+.6*m/n:1));
  }
  const river=line(id,ps,{waterway:branch&&width<9?'stream':'river',name,width:String(Math.round(width))},{width,widths:ws});
  if(step>90)return [river];
  if(!branch){
    river.ends=[t0,t0+span].map(t=>{
      const slope=(channel(w,i,t+8)-channel(w,i,t-8))/16;
      return add(side,axis,-slope).map(d=>d/Math.hypot(slope,1));
    });
  }
  const p=riverEdge(river,-1).concat(riverEdge(river,1).reverse());
  return [river,polygon(id+'/banks',p,{natural:'water',water:'river',name},{surface:'river'})];
}
// The centreline derivative at each boundary is shared by both neighbouring
// pieces. Quays and bank-side roads must use the same normal as the water.
export function riverEdge(f,side,setback=0){
  const width=i=>side*(f.widths[i]/2+setback),ps=offset(f.p,width);
  if(f.ends){
    const n=ps.length-1;
    ps[0]=add(f.p[0],f.ends[0],width(0));ps[n]=add(f.p[n],f.ends[1],width(n));
  }
  return ps;
}
export function rivers(w,b,z) {
  const {axis,side}=w.basin,span=11400;
  const box=bounds([[b[0],b[1]],[b[2],b[1]],[b[0],b[3]],[b[2],b[3]]].map(p=>[dot(p,side),dot(p,axis)]));
  const step=z>=12?30:z>=10?150:z>=9?380:z>=8?850:1750,out=[];
  for(let i=Math.floor((box[0]-49000)/BASIN);i<=Math.ceil((box[2]+49000)/BASIN);i++)
    for(let j=Math.floor(box[1]/span)-1;j<=Math.floor((box[3]+17500)/span);j++){
      for(const br of z>=10?[0,1]:[0]){
        const fs=w.hydro.get([i,j,step,br].join('/'),()=>riverPiece(w,i,j,step,br));
        for(const f of fs)if(hits(pad(f.box,120),b))out.push(f);
      }
    }
  return out;
}
