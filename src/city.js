import {add,sub,mix,lerp,dist,dist2,dot,dir,normal,unit,noise,nearest,hash,roll,random,TAU,area,centroid,contains,pad,bounds,hits,intersection,segDist2,key,line,point,simplify,smooth} from './math.js';
import {dryCorridors} from './coast.js';
import {profiles,streetName,placeName,facilityName} from './names.js';
import {footprint,anchors} from './network.js';
import {riverEdge} from './drainage.js';
import {faces,segments} from './topology.js';

function localRoad(town,id,ps,type='residential',seedKey=id){
  const major=type==='tertiary'||type==='secondary';
  const s=hash(seedKey,town.s);
  const tags={highway:type,name:streetName(town.l,s,major),surface:'asphalt',maxspeed:major?'50':'30'};
  if(major)tags.lanes='2';
  if(!major&&town.k!==5&&roll(s,7)<.12)tags.oneway='yes';
  if(type==='footway'||type==='service'){
    delete tags.maxspeed;delete tags.oneway;
    if(type==='footway'){delete tags.name;tags.surface='paving_stones'}
    else if(roll(s,40)<.62)tags.service='alley';
  }
  if(type==='living_street'){tags.maxspeed='20';tags.surface='paving_stones'}
  return line(id,ps,tags,{tier:major?2:3});
}
// Secondary and orbital streets join the regional spokes. A gridded town
// instead starts with long, continuous avenues at a common local bearing.
function skeleton(town,shape,roads,hydro) {
  const {p,s,r,t,id,rotation}=town,rnd=random(s+1021);
  const plan=[],emit=(ps,kind)=>plan.push(localRoad(town,id+'/spine/'+plan.length,ps,kind));
  if(town.form==='grid'||town.form==='seaside'||town.form==='harbour'&&rnd()<.52){
    for(const d of [rotation,rotation+Math.PI/2]){
      const u=dir(d),n=normal(u),step=rnd(408,643);
      for(let j=-Math.floor(.82*r/step);j<=.82*r/step;j++){
        const center=add(p,n,j*step);
        const hits=[];
        for(let m=0;m<shape.length;m++){
          const a=intersection(add(center,u,-r*2),add(center,u,r*2),shape[m],shape[(m+1)%shape.length]);
          if(a)hits.push(a);
        }
        hits.sort((a,b)=>a.t-b.t);
        for(let i=1;i<hits.length;i+=2)if(dist(hits[i-1].p,hits[i].p)>r*.3)
          emit([hits[i-1].p,hits[i].p],j%2?'tertiary':'secondary');
      }
    }
  }else if(t<2&&town.form!=='radial'){
    const valley=town.form==='valley',rural=town.form==='terraces';
    const axis=valley?town.angle:town.rotation;
    const count=t===0?rnd.int(5,9):rnd.int(2,5);
    for(let j=0;j<count;j++){
      const a=axis+(valley?rnd(-.18,.18):j%2?rnd(.9,1.93):rnd(-.5,.5));
      const u=dir(a),v=normal(u),base=add(p,v,((j+.5)/count-.5)*r*(valley?.72:1.42));
      const side=add(base,u,-2*r),end=add(base,u,2*r),points=[];
      for(let m=0;m<shape.length;m++){
        const x=intersection(side,end,shape[m],shape[(m+1)%shape.length]);if(x)points.push(x);
      }
      points.sort((a,b)=>a.t-b.t);
      for(let m=0;m+1<points.length;m+=2){
        const first=points[m].p,last=points[m+1].p,ps=[first],l=dist(first,last);
        for(let q=1;q<6;q++){
          const h=add(lerp(first,last,q/6),v,Math.min(185,l*.074)*rnd(-1,1));
          if(contains(h,shape))ps.push(h);
        }
        ps.push(last);
        if(l>.38*r)emit(simplify(smooth(ps,1),3),j===2&&t===0?'secondary':rural&&rnd()<.45?'residential':'tertiary');
      }
    }
  }else if(t<2){
    const count=t===0?rnd.int(1,2):rnd()<.77?1:0;
    for(let i=0;i<count;i++){
      const radius=r*(count===1?rnd(.37,.64):i===0?rnd(.25,.37):rnd(.57,.72)),n=t===0?rnd.int(14,22):9;
      const ring=[];
      for(let j=0;j<n;j++){
        const u=dir(rotation+TAU*j/n);
        ring.push(add(p,u,radius*(1+.18*noise(s+i,u[0]*2.5,u[1]*2.5)+rnd(-.082,.089))));
      }
      // Some belts only developed between two major approach roads.
      const full=i===0&&rnd()<.62;
      const path=full?ring.concat([ring[0]]):ring.slice(0,rnd.int(Math.ceil(n*.58),n));
      emit(simplify(smooth(path,1),2),i===0&&t===0?'secondary':'tertiary');
    }
    const radial=roads.filter(f=>f.tags.highway&&(f.from===id||f.to===id));
    const spokes=radial.map(f=>unit(sub(f.from===id?f.p.at(-1):f.p[0],p)));
    for(let i=0;i<(t===0?20:10);i++){
      const u=dir(rnd(0,TAU));
      if(spokes.some(v=>dot(v,u)>(t===0?.937:.845)))continue;
      spokes.push(u);
      const a=town.rim.reduce((a,b)=>dot(sub(b,a),u)>0?b:a);
      const middle=add(add(p,u,r*rnd(.4,.65)),normal(u),r*rnd(-.122,.122));
      const end=add(p,u,r*1.6),candidates=[];
      for(let i=0;i<shape.length;i++){
        const x=intersection(middle,end,shape[i],shape[(i+1)%shape.length]);
        if(x)candidates.push(x);
      }
      const q=candidates.sort((a,b)=>a.t-b.t)[0];
      if(!q||!contains(middle,shape))continue;
      const ps=smooth([a,lerp(a,middle,.64),add(middle,normal(u),rnd(-38,38)),lerp(middle,q.p,.47),q.p],2);
      emit(simplify(ps,2.6),rnd()<.77?'tertiary':'residential');
    }
  }
  // River banks are promenades. Local streets end at these lines.
  for(const f of hydro)if(f.tags.waterway&&f.width>15){
    for(const side of [-1,1]){
      const bank=riverEdge(f,side,14);
      let path=contains(bank[0],shape)?[bank[0]]:[];
      function complete(){
        if(path.length>1){
          const type=side===1?'tertiary':'residential';
          emit(simplify(path,3.5),type);
          plan.at(-1).bank=side;
        }
        path=[];
      }
      for(let j=1;j<bank.length;j++){
        const a=bank[j-1],q=bank[j],start=contains(a,shape),end=contains(q,shape);
        if(start!==end){
          for(let i=0;i<shape.length;i++){
            const x=intersection(a,q,shape[i],shape[(i+1)%shape.length]);
            if(x){path.push(x.p);break}
          }
        }
        if(end)path.push(q);else complete();
      }
      complete();
    }
  }
  return plan;
}

function extents(ps,o,u) {
  const v=normal(u);let l=Infinity,r=-Infinity,b=r,t=l;
  for(const p of ps){
    const x=(p[0]-o[0])*u[0]+(p[1]-o[1])*u[1],y=(p[0]-o[0])*v[0]+(p[1]-o[1])*v[1];
    if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y;
  }
  return {l,r,t,b,w:r-l,h:b-t};
}
function axial(ps,preferred){
  let best=Infinity,axis=preferred,span;
  const score=u=>{
    const a=extents(ps,ps[0],u),size=a.w*a.h;
    if(size<best){best=size;axis=u;span=a}
  };
  score(preferred);
  for(let i=0;i<ps.length;i+=Math.max(1,Math.floor(ps.length/37))){
    const a=ps[i],b=ps[(i+1)%ps.length];
    if(dist2(a,b)>196)score(unit(sub(b,a)));
  }
  return span.w>=span.h?axis:normal(axis);
}
// Return a chord through a simple face. Prefer genuine cross streets and
// penalize cuts that create narrow strips, tiny blocks or acute junctions.
function divide(ps,roads,axis,ratio,s,spacing,warp) {
  const n=ps.length,v=normal(axis),span=extents(ps,ps[0],axis),r=random(s);
  const origin=add(ps[0],axis,mix(span.l,span.r,ratio)),xs=[];
  for(let i=0;i<n;i++){
    const a=ps[i],b=ps[(i+1)%n],h=dot(sub(a,origin),axis),k=dot(sub(b,origin),axis);
    if((h<0)===(k<0))continue;
    const p=lerp(a,b,h/(h-k));
    xs.push({i,p,d:dot(sub(p,origin),v),oblique:Math.abs(dot(unit(sub(b,a)),axis))});
  }
  xs.sort((a,b)=>a.d-b.d);
  let best;
  for(let i=1;i<xs.length;i+=2){
    let a=xs[i-1],b=xs[i];
    const size=b.d-a.d;
    if(size<spacing*.41||Math.min(a.oblique,b.oblique)<.29)continue;
    if(a.i>b.i)[a,b]=[b,a];
    const cut=[a.p];
    if(warp&&size>195){
      const m=add(lerp(a.p,b.p,r(.42,.58)),axis,Math.min(46,size*.115)*r(-1,1));
      if(contains(m,ps)&&!ps.some((p,j)=>j!==a.i&&j!==b.i&&(intersection(a.p,m,p,ps[(j+1)%n])||intersection(m,b.p,p,ps[(j+1)%n])))){
        cut.push(m);
      }
    }
    cut.push(b.p);
    const m1=[a.p,...ps.slice(a.i+1,b.i+1),b.p,...cut.slice(1,-1).reverse()];
    const m2=[b.p,...ps.slice(b.i+1),...ps.slice(0,a.i+1),a.p,...cut.slice(1,-1)];
    const x=area(m1),y=area(m2);
    if(Math.min(x,y)<.245*spacing**2)continue;
    const quality=(.5+.5*Math.min(a.oblique,b.oblique))*Math.pow(Math.min(x,y)/Math.max(x,y),.15);
    if(best&&best.q>quality)continue;
    best={cut,q:quality,m1,m2,left:roads.slice(a.i,b.i+1),right:[...roads.slice(b.i),...roads.slice(0,a.i+1)]};
  }
  return best;
}
// Keep the subdivision path separate from the base-36 ward identifier. For
// instance, branch a of ward e and the root of ward ea must never share a key.
export function parcelate(town,face,plan,blocks,root,branch='',orientation=null) {
  const depth=branch.length,base=branch?root+'~'+branch:root,seedKey=root+branch;
  const {ps,roads}=face,A=area(ps),prof=profiles[town.k];
  if(A<115||town.minimumCutArea&&A<town.minimumCutArea)return;
  const c=centroid(ps),density=town.intensity?town.intensity(c):dist(c,town.p)/town.r;
  const s=hash(seedKey,town.s),rnd=random(s);
  const spacing=(town.blockScale||1)*prof.spacing*(density<.24?.78:density>.63?1.23:1)*(town.t===2?1.29:town.t===1?1.09:1);
  let axis=dir(town.rotation);
  if((town.pattern??prof.grid)<.85){
    if(!orientation||A>255000||rnd()<.23)axis=axial(ps,axis);
    else axis=orientation;
  }
  let span=extents(ps,ps[0],axis);
  if(span.h>span.w){axis=normal(axis);span=extents(ps,ps[0],axis)}
  const stretch=span.w/spacing;
  if(depth<18&&stretch>1.42&&A>spacing*spacing*(stretch>2.8?.87:rnd(1.33,2.15))){
    let choice,chosen;
    for(let test=0;test<5;test++){
      const tilt=(1-(town.pattern??prof.grid))*(density<.36?.135:.10);
      const u=test<3?unit(add(axis,normal(axis),rnd(-tilt,tilt))):test===3?axial(ps,axis):normal(axis);
      const ratio=(town.pattern??prof.grid)>.85?(test===0?.5:test===1?.333:.667):rnd(.37,.63);
      const trial=divide(ps,roads,u,ratio,s+test,spacing,rnd()>(town.pattern??prof.grid));
      if(trial&&(!choice||trial.q>choice.q)){choice=trial;chosen=u}
      if(choice?.q>.798)break;
    }
    if(choice){
      const {cut,m1,m2,left,right}=choice;
      let type=A>195000&&rnd()<.43?'tertiary':density<.31&&rnd()<.16?'living_street':'residential';
      const kindRoll=roll(s,340);
      if(A<56500&&kindRoll<(density<.4?.28:.14))type=kindRoll<.037?'footway':'service';
      const f=localRoad(town,base+'/s',cut,type,seedKey+'/s');plan.push(f);
      for(let i=1;i<cut.length;i++){left.push(f);right.push(f)}
      parcelate(town,{ps:m1,roads:left},plan,blocks,root,branch+'a',chosen);
      parcelate(town,{ps:m2,roads:right},plan,blocks,root,branch+'b',chosen);
      return;
    }
  }
  if(town.minimumCutArea)return;
  const actual=roads.filter(f=>f.tags.highway&&!['motorway','path','footway','cycleway'].includes(f.tags.highway));
  if(!actual.length||A<315)return;
  const near=dist(town.stop,c)<town.r*.205,centre=density<.302;
  const industrial=!centre&&(noise(town.s+77,c[0]/820,c[1]/820)>.56||near&&density>.44);
  let kind='residential';
  const chance=rnd();
  if(A>2600&&chance<.041)kind='park';
  else if(A>6200&&chance<.063)kind='school';
  else if(A>9800&&chance<.0645)kind='hospital';
  else if(A>3300&&chance<.079)kind=rnd()<.62?'pitch':'allotments';
  else if(A>1600&&chance<.088&&town.t!==2)kind='church';
  else if(industrial&&A>3200)kind='industrial';
  else if(centre&&chance<.45||near&&chance<.37)kind=rnd()<.53?'retail':'commercial';
  else if(density>.71&&chance<.32)kind='meadow';
  else if(A<1600&&chance<.64)kind=rnd()<.48?'grass':'parking';
  const block={ps,roads,c,box:bounds(ps),id:base,s,A,density,kind,axis};
  blocks.push(block);
}
// The planning unit is the whole settlement. A viewport never chooses the road
// orientation or the recursion depth, so adjacent requests see identical blocks.
export function planTown(w,town,transport,waters){
  const shape=footprint(w,town),limit=pad(shape.box,125);
  const regional=transport.filter(f=>hits(f.box,limit));
  const hydro=waters.filter(f=>f.tags.waterway&&hits(f.box,limit));
  const ring=anchors(w,town).filter(f=>f.kind==='line');
  let plan=skeleton(town,shape.p,regional,hydro);const blocks=[],extra=[];
  if(town.coast)plan=dryCorridors(w,plan,42);
  const rim=line(town.id+'/edge',shape.p.concat([shape.p[0]]),{});
  const fs=faces([rim,...regional,...ring,...plan],limit);
  const wet=segments(hydro,160,limit).grid;
  const lakes=waters.filter(f=>f.surface==='basin'&&hits(f.box,limit));
  for(const face of fs){
    const a=face.ps[0],b=face.ps[1],c=add(lerp(a,b,.5),normal(unit(sub(b,a))),.1);
    if(!contains(c,shape.p))continue;
    // A concave channel can have a centroid on dry land. Classify using
    // the inward-facing side of an actual quay edge before cutting blocks.
    const waterSide=face.roads.findIndex(f=>f.bank);
    if(waterSide!==-1){
      const p=face.ps[waterSide],q=face.ps[(waterSide+1)%face.ps.length],m=lerp(p,q,.5);
      const near=wet.query(pad(bounds([m]),127)).filter(g=>g.f.width>15)
        .sort((a,b)=>segDist2(m,a.a,a.b)-segDist2(m,b.a,b.b))[0];
      if(near&&dot(sub(nearest(m,near.a,near.b),m),normal(sub(q,p)))>0)continue;
    }
    const center=centroid(face.ps);
    if(wet.test(pad(bounds([center]),124),s=>segDist2(center,s.a,s.b)<(.5*s.f.width+9)**2)&&area(face.ps)<185000)continue;
    const id=town.id+'/b'+hash(key(c)).toString(36);
    parcelate(town,face,plan,blocks,id);
  }
  // Development thins in pockets near the edge and reaches farther along
  // arterial corridors. Service lanes are served by real occupied blocks.
  const arterials=segments(regional.filter(f=>f.tags.highway&&f.tags.highway!=='motorway'),375,limit).grid;
  const occupied=new Set();
  for(const b of blocks){
    const [x,y]=b.c;
    if(lakes.some(f=>hits(f.box,b.box)&&contains(b.c,f.p))){b.fringe=1;b.kind='open';continue}
    const connected=arterials.test(pad(b.box,168),edge=>segDist2(b.c,edge.a,edge.b)<195**2);
    const rough=noise(town.s+440,x/534,y/534)*.16+noise(town.s+441,x/970,y/970)*.246+noise(town.s+449,x/165,y/165)*.079;
    const edge=town.t===2?1.46:Math.max(.56,.802+rough+(connected?.42:0));
    if(b.density>edge){
      b.fringe=1;
      b.kind=roll(b.s,806)<.67?'open':'meadow';
    }else{
      b.fringe=Math.min(1,Math.max(0,(b.density-.41+rough*.48-(connected?.12:0))/.61));
      for(const road of b.roads)occupied.add(road.id);
    }
  }
  const limits={church:731,hospital:1950,school:640,pitch:458,park:265},locations={};
  for(const b of blocks){
    const kind=b.kind;
    if(!limits[kind])continue;
    const list=locations[kind]??=[];
    if(list.some(p=>dist(p,b.c)<limits[kind]))b.kind='residential';
    else list.push(b.c);
  }
  const districtCenters=[];
  if(town.t<2){
    for(const block of blocks)if(block.density>.35&&block.density<.84&&block.A>3500&&block.kind==='residential'){
      if(districtCenters.every(p=>dist(p,block.c)>Math.max(697,town.r*.44))){
        districtCenters.push(block.c);
        extra.push(point(block.id+'/district',block.c,{place:town.t?'neighbourhood':'suburb',name:placeName(town.l,block.s)}));
      }
    }
  }
  if(regional.some(f=>f.tags.railway&&(f.to===town.id||f.from===town.id))){
    extra.push(point(town.id+'/station',town.stop,{railway:'station',public_transport:'station',train:'yes',name:facilityName(town.l,town.s,'station',town.name)}));
  }
  // Only the established avenues cross navigable water. Independent
  // residential cuts are not allowed to create bridges by accident.
  const streets=plan.filter(f=>{
    if(f.bank||f.id.includes('/spine/'))return true;
    if(!occupied.has(f.id)&&f.tags.highway!=='tertiary')return false;
    return !wet.test(pad(f.box,86),g=>g.f.width>10&&f.p.some((p,i)=>segDist2(p,g.a,g.b)<(g.f.widths[g.i]*.5+3)**2||i&&intersection(f.p[i-1],p,g.a,g.b)));
  });
  const joined=new Set(streets.map(f=>f.id));
  for(const b of blocks)if(!b.fringe&&b.roads.some(f=>f.id.startsWith(town.id+'/b')&&!joined.has(f.id))){
    b.roads=b.roads.map(f=>f.id.startsWith(town.id+'/b')&&!joined.has(f.id)?{...f,tags:{}}:f);
  }
  return {plan:streets,blocks,extra};
}
