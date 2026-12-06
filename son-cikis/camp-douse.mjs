const unit=x=>Math.max(0,Math.min(1,x));
const smooth=x=>{const t=unit(x);return t*t*(3-2*t);};
export const CAMP_DOUSE_WATER_AT=2.62,CAMP_DOUSE_HISS_AT=2.78;
export function campDouseFrame(t){
  if(!Number.isFinite(t))return null;
  const lift=smooth((t-1.69)/.75)*(1-smooth((t-4.08)/.76));
  const tilt=smooth((t-2.28)/.40)*(1-smooth((t-3.67)/.39));
  const grab=smooth((t-1.30)/.47)*smooth((5.14-t)/.51);
  const pour=smooth((t-CAMP_DOUSE_WATER_AT)/.19)*smooth((3.68-t)/.22);
  const steam=smooth((t-CAMP_DOUSE_HISS_AT)/.29)*smooth((4.94-t)/1.00);
  const fire=1-smooth((t-CAMP_DOUSE_HISS_AT)/.95);
  return {grab,lift,tilt,pour,steam,fire};
}
export function campWaterPoint(spout,hearth,t,spread=0){
  const u=unit(t),v=1-u;
  // Gravity-like acceleration makes the drops leave the tilted rim
  // forward, then bend down to the fire instead of fading in mid-air.
  return {
    x:spout.x*v+hearth.x*u+spread*u*.14,
    y:spout.y*v+hearth.y*u+.31*u*v,
    z:spout.z*v+hearth.z*u+spread*u*.077
  };
}
