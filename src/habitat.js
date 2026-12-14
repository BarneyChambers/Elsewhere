// Local land cover uses the same continuous climate as the atlas. Scores are
// relative suitability. Zero leaves open land for fields or settlement.
import {noise,clamp} from './math.js';
import {climatePoint} from './relief.js';

export const naturalCovers=['wood','bare_rock','glacier','sand','wetland','scrub','grassland','heath','scree'];
export function coverScores(w,x,y,climate,scores){
  const s=w.s,{wet,heat,height,forest}=climate;
  const coarse=noise(s+71,x/20800,y/20800)*.29+noise(s+72,x/4150,y/4150)*.30;
  const ground=noise(s+74,x/1430,y/1430)*.36+noise(s+78,x/510,y/510)*.24;
  const fine=noise(s+89,x/158,y/158)*.136+noise(s+82,x/62,y/62)*.075;
  const texture=coarse+ground+fine;
  const mountain=clamp((height-1510)/1160);
  const boreal=clamp((.374-heat)*15)*clamp((heat-.143)*18);
  const treeline=clamp((.196-heat)*14);
  const dry=clamp((.4-wet)*5);
  const tree=texture+Math.min(.309+clamp((heat-.62)*5)*.156,(forest-.68)*1.86)+.663*boreal-.98*treeline-.69*mountain-.35*dry;
  const exposed=noise(s+730,(x+.6*y)/790,(y-.6*x)/2730);
  const ice=(.056-heat)*15+texture*.42+mountain*.105;
  const highland=clamp((.332-heat)*12);
  const rock=Math.min(.624,(height-2740+highland*845)/713)+exposed*.41+fine+ground*.35;
  const sand=Math.min(.594,(.207-wet)*4.56)-.3*clamp((.32-heat)*9)+.18*exposed+.44*texture;
  const marsh=Math.min((wet-.74)*5.6,(215-height)/122)+.44*texture-.12*exposed;
  const brush=.13-Math.abs(wet-.34)*2.2+ground*.83+.26*exposed+fine;
  const grass=-.11-Math.abs(forest-.432)*1.46-.53*treeline+.089*mountain-texture*.85+exposed*.16;
  const heath=Math.min((.163-heat)*9,(heat-.026)*6)-.142+.61*texture;
  scores[0]=tree;
  scores[1]=Math.max(rock,Math.min((.21-wet)*2.67,(heat-.35)*3.4)-.212-.52*exposed-.29*texture);
  scores[2]=ice;
  scores[3]=Math.min(sand,(heat-.22)*4);
  scores[4]=Math.min(marsh,(heat-.123)*8);
  scores[5]=Math.min(brush,(heat-.184)*6);
  scores[6]=Math.min(grass,(wet-.28)*6);
  scores[7]=heath;
  scores[8]=Math.min(.289,(height-2280+highland*694)/808)-.43*exposed+.56*ground-.5*fine;
  return scores;
}
// The same sample drives parcels, farmhouses, water and game inspection.
export function habitatAt(w,x,y){
  const climate=climatePoint(w,x,y,{}),scores=coverScores(w,x,y,climate,[]);
  let strength=0,natural=null;
  for(let j=0;j<scores.length;j++)if(scores[j]>strength){strength=scores[j];natural=naturalCovers[j]}
  const {wet,heat,height}=climate;
  const cold=clamp((heat-.207)/.249),arable=clamp((wet-.223)/.244),high=clamp((2460-height)/1210);
  const cleared=clamp((.162-strength)*6.2);
  const fertile=cold*arable*high*cleared*clamp((1.036-wet)*5);
  return {natural,strength,fertile,heat,wet,height,biome:climate.biome};
}
export function settlementSuitability(w,p){
  const {biome,wet,height,heat}=climatePoint(w,...p,{});
  if(biome==='ice'||height>3780||heat<.065)return 0;
  if(biome==='alpine')return .077;
  if(biome==='tundra')return .085;
  if(biome==='dunes')return .039;
  if(biome==='desert')return .135;
  if(biome==='taiga')return .343;
  if(biome==='wetland'||biome==='rainforest')return .478;
  if(biome==='upland')return .322;
  if(biome==='scrub'||biome==='steppe')return .52+clamp((wet-.26)*3)*.374;
  return 1;
}

