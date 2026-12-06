const clamp=n=>Math.max(0,Math.min(1,n));
const ease=n=>{const t=clamp(n);return t*t*(3-2*t);};
const gate=(t,a,b,c,d)=>ease((t-a)/(b-a))*(1-ease((t-c)/(d-c)));
const v=(x,y,z)=>({x,y,z});
const add=(a,b)=>v(a.x+b.x,a.y+b.y,a.z+b.z);
const sub=(a,b)=>v(a.x-b.x,a.y-b.y,a.z-b.z);
const mix=(a,b,w)=>v(a.x+(b.x-a.x)*w,a.y+(b.y-a.y)*w,a.z+(b.z-a.z)*w);

export const HOME_LEADING_LIPS=Object.freeze({
  'player-female':Object.freeze(v(0,.032,.106)),
  'player-male':Object.freeze(v(0,.020,.111))
});
export const HOME_GLASS_RIM=Object.freeze(v(0,.105,.051));
export const HOME_VIEW_LIPS=Object.freeze(v(.001,-.156,-.245));
export function homeContactBeat(key,t){
  if(key==='wash')return {
    reach:gate(t,.055,.195,.82,.98),scoop:gate(t,.126,.25,.73,.90),
    transfer:gate(t,.322,.497,.655,.78),water:t>=.242&&t<.665,
    catchWater:t>=.192&&t<.348,spit:clamp((t-.667)/.165)
  };
  const drink=key==='drink',putBack=drink?.862:.785;
  const taking=t>=.22&&t<putBack;
  return {reach:gate(t,.05,.215,drink?.862:.82,.985),taking,putBack,
    lift:gate(t,.224,.312,drink?.746:.755,putBack),
    foodScale:drink?1:1-.29*ease((t-.435)/.068)-.33*ease((t-.724)/.070)};
}
export function rotateHomeX(p,angle){
  const c=Math.cos(angle),s=Math.sin(angle);
  return v(p.x,p.y*c-p.z*s,p.y*s+p.z*c);
}
export function homeHandheldPose(key,fixture,mouth,frame){
  const drink=key==='drink',amount=clamp(frame.mouth||0),beat=homeContactBeat(key,frame.t);
  const angle=drink?.82*amount:.29*amount;
  const scale=beat.foodScale,contact=rotateHomeX(drink?HOME_GLASS_RIM:v(0,.018*scale,.076*scale),angle);
  const home=add(fixture,v(0,(drink?.087:.102)*beat.lift,.064*beat.lift));
  const center=mix(home,sub(mouth,contact),amount);
  // The wrist, not the prop's center, is the inverse palm contact; the
  // original grip guides extend towards -Z from this same anchor.
  const offset=rotateHomeX(drink?v(.102,-.004,.111):v(.048,-.026,.072),drink?angle:angle*.62);
  return {angle,center,wrist:add(center,offset),centerFromWrist:sub(center,add(center,offset)),contact,scale,...beat};
}
export function homeWashTargets(fixture,mouth,frame){
  const f=homeContactBeat('wash',frame.t);
  const water=mix(add(fixture,v(0,.085,.05)),add(mouth,v(0,-.065,-.035)),f.transfer);
  const side=.062+.016*(1-f.transfer);
  return {...f,water,
    left:add(water,v(-side,-.025,.055)),right:add(water,v(side,-.025,.055))};
}
