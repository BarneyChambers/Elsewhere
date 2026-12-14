import '../vendor/clipper.js';
// Boolean operations use a local integer grid to avoid near-coincident
// street edges and to keep precision independent of distance from the origin.
export function booleanRings(subject,clips,op){
  const L=globalThis.ClipperLib,clipper=new L.Clipper(),tree=new L.PolyTree();
  clipper.StrictlySimple=true;
  const origin=subject[0][0],factor=1000;
  function pack(rings){
    return rings.map((ps,i)=>{
      const path=ps.map(p=>({X:Math.round((p[0]-origin[0])*factor),Y:Math.round((p[1]-origin[1])*factor)}));
      if(L.Clipper.Orientation(path)!==(i===0))path.reverse();
      return path;
    });
  }
  const unpack=path=>(op==='intersect'?path:L.Clipper.CleanPolygon(path,135)).map(p=>[p.X/factor+origin[0],p.Y/factor+origin[1]]);
  clipper.AddPaths(pack(subject),L.PolyType.ptSubject,true);
  if(op==='intersect')for(const f of clips)clipper.AddPaths(pack(f),L.PolyType.ptClip,true);
  else{
    // A half-metre clearance removes the hairline slivers left by split blocks.
    const expander=new L.ClipperOffset(2,.25*factor);
    for(const f of clips)expander.AddPaths(pack(f),L.JoinType.jtMiter,L.EndType.etClosedPolygon);
    const expanded=new L.Paths();expander.Execute(expanded,.55*factor);
    clipper.AddPaths(expanded,L.PolyType.ptClip,true);
  }
  const ok=clipper.Execute(op==='intersect'?L.ClipType.ctIntersection:L.ClipType.ctDifference,tree,
    L.PolyFillType.pftNonZero,L.PolyFillType.pftNonZero);
  return ok?L.JS.PolyTreeToExPolygons(tree).map(poly=>[unpack(poly.outer),...poly.holes.map(unpack)]):[];
}
export function ringExterior(f) {
  const p=f.p;
  return [p,...(f.holes||[])].map(p=>p.concat([p[0]]));
}
