import {key,dist,dist2,pad,bounds} from './math.js';
import {nodeLines} from './topology.js';

class Heap {
  constructor(){this.items=[]}
  put(node,score){
    const heap=this.items,item=[node,score];
    let i=heap.length;
    while(i>0){
      const parent=(i-1)>>1;
      if(heap[parent][1]<=score)break;
      heap[i]=heap[parent];i=parent;
    }
    heap[i]=item;
  }
  pop(){
    const a=this.items,out=a[0],tail=a.pop();if(!a.length)return out[0];
    let i=0;
    for(;;){
      const l=2*i+1,r=l+1;
      if(l>=a.length)break;
      const j=r<a.length&&a[r][1]<a[l][1]?r:l;
      if(a[j][1]>=tail[1])break;
      a[i]=a[j];i=j;
    }
    a[i]=tail;return out[0];
  }
}
export function roadGraph(features,{mode='drive',noded=false}={}){
  const walk=mode==='walk';
  const usable=features.filter(f=>f.kind==='line'&&f.tags.highway&&
    (walk?f.tags.highway!=='motorway':!['cycleway','path','footway','track'].includes(f.tags.highway))&&
    f.tags.access!=='private');
  const ways=noded?usable:nodeLines(usable).lines;
  const nodes=[],lookup=new Map(),edges=[];
  function idOf(p){
    const k=key(p,100);if(lookup.has(k))return lookup.get(k);
    const id=nodes.length;lookup.set(k,id);nodes.push({id,p,next:[]});return id;
  }
  for(const f of ways){
    for(let i=1;i<f.p.length;i++){
      const a=idOf(f.p[i-1]),b=idOf(f.p[i]);if(a===b)continue;
      const len=dist(nodes[a].p,nodes[b].p);
      const speed=walk?4.8:Number(f.tags.maxspeed)||30;
      const one=!walk&&f.tags.oneway==='yes';
      edges.push({a,b,metres:len,seconds:len*3.6/speed,oneway:one,way:f.id});
      nodes[a].next.push([b,len,f.id]);
      if(!one)nodes[b].next.push([a,len,f.id]);
    }
  }
  return {nodes,edges};
}
// A* on a finite window. The result also records where the requests snapped.
export function pathfind(graph,start,end){
  const nodes=graph.nodes;
  if(!nodes.length)return null;
  const nearest=p=>nodes.reduce((a,b)=>dist2(p,a.p)<dist2(p,b.p)?a:b);
  const source=nearest(start),target=nearest(end);
  const best=new Float64Array(nodes.length).fill(Infinity),parent=new Int32Array(nodes.length).fill(-1);
  const closed=new Uint8Array(nodes.length),open=new Heap(),way=[];
  best[source.id]=0;open.put(source.id,dist(source.p,target.p));
  while(open.items.length){
    const a=open.pop();if(closed[a])continue;closed[a]=1;
    if(a===target.id){
      const path=[],ways=[];
      for(let i=a;i!==-1;i=parent[i]){
        path.push(nodes[i].p);
        if(way[i]&&way[i]!==ways.at(-1))ways.push(way[i]);
      }
      return {p:path.reverse(),ways:ways.reverse(),metres:best[a],snap:[dist(start,source.p),dist(end,target.p)]};
    }
    for(const [b,cost,id] of nodes[a].next){
      const next=best[a]+cost;
      if(closed[b]||best[b]<=next)continue;
      parent[b]=a;way[b]=id;best[b]=next;
      open.put(b,next+dist(nodes[b].p,target.p));
    }
  }
  return null;
}
export function route(world,start,end,{mode='drive',buffer=1300}={}){
  const b=pad(bounds([start,end]),buffer);
  return pathfind(roadGraph(world.query(b,13),{mode}),start,end);
}
