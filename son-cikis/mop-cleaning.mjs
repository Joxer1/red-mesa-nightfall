import {workMopPath} from './cmu-work-motion-data.mjs?v=1';
// Distances in metres. Keep the two grips apart on the same shaft and the
// head low and in front of the feet, with a compact overlapping figure eight.
export const MOP_RANGES=Object.freeze({near:.34,far:1.03,padWidth:.34,padDepth:.108,shaftRadius:.016});
export const MOP_GRIPS=Object.freeze({right:1.185,left:.88});
export const scrubUnit=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{x=scrubUnit(x);return x*x*(3-2*x);};
const mix=(a,b,t)=>a+(b-a)*t;

export function mopScrubFrame(progress){
  const p=scrubUnit(Number(progress)||0),work=scrubUnit((p-.14)/.72);
  const sample=work*(workMopPath.length-1),i=Math.floor(sample);
  const [x,z]=workMopPath[i].map((v,k)=>mix(v,workMopPath[Math.min(i+1,workMopPath.length-1)][k],sample-i)/8000);
  return {progress:p,work,side:(x+.1205)*.85,fore:(z+.13325)*.63,
    floorContact:smooth(p/.14)*(1-smooth((p-.86)/.14)),
    tracks:p>=.14&&p<=.86};
}

export function mopStroke(origin,spot,frame,carryYaw=0,held=false){
  const dx=spot.x-origin.x,dz=spot.z-origin.z;
  const yaw=!held&&Math.hypot(dx,dz)>.01?Math.atan2(dx,dz):carryYaw;
  const fx=Math.sin(yaw),fz=Math.cos(yaw),sx=-fz,sz=fx;
  const offset=held?.10:frame.side;
  const depth=held?.65:Math.hypot(dx,dz)+frame.fore;
  return {x:origin.x+fx*depth+sx*offset,z:origin.z+fz*depth+sz*offset,
    fx,fz,sx,sz,yaw,headYaw:yaw+(held?.15:.28*Math.sin(frame.work*Math.PI*4+.7)),
    // Both arms guide the same upper shaft, not two independent wrist lerps.
    tilt:held?.09:Math.atan2(Math.max(.14,depth-.18),1.10),roll:held?-.12:-offset*.74,
    lift:held?.065:.15*(1-frame.floorContact)};
}

export function garageMopDock(leftWall,rearWall){
  return {x:leftWall+.65,z:rearWall-.53};
}

// Damp marks use the actual head path. Head cover test is independent of
// frame rate and stable for a spectator who joined midway through a stroke.
export function mopTileProgress(origin,spot,wx,wz,elapsed){
  if(elapsed<.14)return 0;
  const final=scrubUnit((elapsed-.14)/.72);
  let previous=-1;
  for(let step=0;step<=Math.floor(final*40+1e-6);step++){
    const f=mopScrubFrame(.14+.72*step/40);
    const q=mopStroke(origin,spot,f);
    const x=wx-q.x,z=wz-q.z,c=Math.cos(q.headYaw),s=Math.sin(q.headYaw);
    if(Math.abs(x*c-z*s)<=MOP_RANGES.padWidth*.5+.055&&
       Math.abs(x*s+z*c)<=MOP_RANGES.padDepth*.5+.05){previous=step/40;break;}
  }
  if(previous<0)return 0;
  return scrubUnit((final-previous+.025)*16);
}

export function mopDropFrame(age){
  const t=Math.max(0,Number(age)||0),air=Math.min(t,.40);
  const fall=Math.max(0,.20-4.9*air*air);
  const d=Math.max(0,t-.21);
  const bounce=t<.21?0:Math.max(0,.049*Math.sin(d*25)*Math.exp(-d*9));
  return {lift:fall+bounce,tilt:mix(.24,Math.PI*.5,smooth(t/.58)),yawOffset:.24*smooth(t/.7)};
}
