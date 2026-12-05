export const PANIC_RUN_MS=5100;
export const PANIC_RETURN_LIMIT_MS=9700;
export const PANIC_SPEED=2.85;
const len=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export function panicWithinStore(point,store,rotation,bounds){
  if(!point||!store||!bounds)return false;
  const dx=point.x-store.x,dz=point.z-store.z,c=Math.cos(rotation),s=Math.sin(rotation);
  const x=dx*c-dz*s,z=dx*s+dz*c;
  return x>bounds.min.x+.52&&x<bounds.max.x-.52&&
    z>Math.max(-4.3,bounds.min.z+.52)&&z<Math.min(4.17,bounds.max.z-.52);
}
export function panicSegmentClear(from,to,check){
  const steps=Math.max(1,Math.ceil(len(from,to)/.15));
  for(let k=1;k<=steps;k++){
    const t=k/steps;
    if(!check({x:from.x+(to.x-from.x)*t,z:from.z+(to.z-from.z)*t}))return false;
  }
  return true;
}
export function pickPanicTarget(pos,yaw,previous,clear){
  const angles=[.68,-.68,1.3,-1.3,1.9,-1.9,2.55,-2.55,Math.PI,0];
  const choose=avoid=>{
    for(const radius of [2.45,1.55,.86])for(const turn of angles){
      const a=yaw+turn,p={x:pos.x+Math.sin(a)*radius,z:pos.z+Math.cos(a)*radius};
      if(avoid&&previous&&len(p,previous)<.66)continue;
      if(clear(pos,p))return p;
    }
    return null;
  };
  return choose(true)||choose(false);
}
export function panicPoseFrame(age,returning){
  const lift=Math.min(1,Math.max(0,age)/310)*(returning?.78:1);
  return {lift,sway:Math.sin(age*.011),cadence:Math.sin(age*.019)};
}
