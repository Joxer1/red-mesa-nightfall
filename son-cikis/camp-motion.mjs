// Deterministic, room-clock motion. Every blend begins and ends at an authored
// contact pose, rather than hoping a locally looping clip reaches the target.
export const unit=t=>Math.max(0,Math.min(1,t));
export const ease=t=>{t=unit(t);return t*t*(3-2*t);};
export const lerp=(a,b,t)=>a+(b-a)*t;
export const mix=(a,b,t)=>({x:lerp(a.x,b.x,t),z:lerp(a.z,b.z,t)});
export const at=(p,x,z)=>({x:p.x+x,z:p.z+z});
export const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
export const yaw=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z);
export function easeTravel(t){
  t=unit(t);const e=.14;
  return t<e?t*t/(2*e*(1-e)):t>1-e?1-(1-t)**2/(2*e*(1-e)):(t-e/2)/(1-e);
}
function course(points,u){
  const lens=points.slice(1).map((p,i)=>dist(p,points[i]));let meter=unit(u)*lens.reduce((a,n)=>a+n,0);
  let i=0;for(;i<lens.length-1&&meter>lens[i];i++)meter-=lens[i];
  return mix(points[i],points[i+1],unit(meter/Math.max(.0001,lens[i])));
}
export function campRabbitPoints(map,caught){
  const grass=at(map.brush,.51,.34), bolt=at(grass,-.27,.68), mid=at(map.brush,-1.25,1.30);
  const bend=at(map.hide,1.62,.95), grip=at(map.hide,-.52,.62);
  const cover=at(map.finish,-.58,.1), opening=at(cover,-.12,-.50);
  return {grass,bolt,mid,bend,grip,cover,opening,exit:at(cover,-.25,.14),
    run:caught?[bolt,mid,bend,grip]:[bolt,mid,bend,at(map.hide,1.8,2.65),opening]};
}
export function rabbitMotion(map,activity,t,duration,caught){
  const pts=campRabbitPoints(map,caught), u=unit(t/duration);
  if(activity==='release'){
    const start=at(map.camp,1.63,.43), edge=at(map.camp,2.36,.38), burrow=at(map.camp,2.91,.94);
    if(t<1.12)return {pos:start,mode:'graze',yaw:yaw(start,edge),clock:t,alert:.42};
    if(t>=3.48)return null;
    const u=unit((t-1.12)/2.36),pos=course([start,edge,burrow],easeTravel(u));
    return {pos,mode:'bolt',yaw:yaw(start,burrow),clock:(t-1.12)*1.25,
      run:ease((t-1.16)/.32),rise:.05*Math.max(0,Math.sin(t*16))*(1-u)-.42*ease((u-.69)/.31),alert:.90};
  }
  if(!['tracks','sneak','chase','hunt-end'].includes(activity))return null;
  const pose=(pos,mode,heading,extra={})=>({pos,mode,yaw:heading,...extra});
  if(activity==='tracks'){
    // Radius is smaller than the grass cover; wait, sniff, then ears lead the head.
    const shift=Math.sin(Math.PI*u)**2;
    return pose(at(pts.grass,.09*Math.sin(t*2)*shift,.06*shift),'graze',yaw(pts.grass,pts.bolt),{clock:t,alert:ease((u-.73)/.27)*.45});
  }
  if(activity==='sneak'){
    const p=ease(u);
    return pose(mix(pts.grass,pts.bolt,p),'stalk',yaw(pts.grass,pts.bolt),{clock:p*.75,alert:lerp(.45,.85,p)});
  }
  if(activity==='chase'){
    const flight=unit((t-.24)/Math.max(.3,duration-.24));
    const prog=easeTravel(flight),p=course(pts.run,prog);
    const aim=course(pts.run,Math.max(0,Math.min(1,prog+(prog>.97?-.035:.035))));
    const heading=prog>.97?yaw(aim,p):yaw(p,aim);
    const stretch=ease((t-.20)/.32)*(caught?ease((duration-t)/.53):1);
    const clock=prog*(caught?3.08:4.45);
    return pose(p,'bolt',heading,{clock,run:stretch,
      rise:.058*Math.max(0,Math.cos((clock/.8-.81)*2*Math.PI))*stretch,
      alert:1,load:Math.sin(Math.PI*unit(t/.29))*(t<.29?1:0)});
  }
  const heading=yaw(pts.run.at(-2),pts.run.at(-1));
  if(caught)return pose(pts.grip,'settled',heading,{clock:t,alert:.55});
  // The uncaught animal takes its last steps toward the mouth of the burrow,
  // then dips below the ground while still moving. No in-air removal.
  if(t>=1.15)return null;
  const p=mix(pts.opening,pts.exit,ease(t/1.15));
  return pose(p,'bolt',yaw(pts.opening,pts.exit),{clock:4.45+t*1.15,run:1,
    rise:-.43*ease((t-.16)/.99),pitch:.72*ease((t-.11)/.66),alert:1});
}
export function tripMotion(t,duration){
  const u=unit(t/duration);
  // Follow the root only after the toe catches. A separate recovery step
  // takes the weight while the caught foot stays in the same world position.
  const curve=u<.43?.49*easeTravel(u/.43):u<.60?.49+.19*ease((u-.43)/.17):.68+.32*easeTravel((u-.60)/.40);
  const hit=ease((u-.33)/.12)*ease((.90-u)/.29);
  const recover=ease((u-.49)/.16)*ease((.87-u)/.24);
  return {curve,hit,recover,lean:.58*hit,arm:.93*hit,toeLock:ease((u-.27)/.15)*ease((.74-u)/.19),u};
}
// Meter-based gait. While the weight is on a foot, its target is constant
// in world space. The swing lifts that foot before its next plant.
export function groundTrack(from,to,progress,side,{run=false,slow=false}={}){
  const length=dist(from,to);if(length<.12)return null;
  const heading=yaw(from,to), forward={x:Math.sin(heading),z:Math.cos(heading)};
  const across={x:Math.cos(heading),z:-Math.sin(heading)};
  const stride=run?1.78:slow?.86:1.35, z=unit(progress)*length;
  const offset=side<0?0:.5;
  const step=z/stride+offset,h=Math.floor(step),f=step-h,hold=run?.44:.63;
  const lengthAhead=run?.36:slow?.18:.23;
  const strike=loop=>Math.min(length+.16,Math.max(-.11,(loop-offset)*stride+lengthAhead));
  const track=f<hold?strike(h):lerp(strike(h),strike(h+1),ease((f-hold)/(1-hold)));
  const height=f<hold?0:(run?.19:slow?.11:.14)*Math.sin(Math.PI*(f-hold)/(1-hold));
  return {x:from.x+forward.x*track+side*.14*across.x,z:from.z+forward.z*track+side*.14*across.z,height};
}
export function preferAnimalClip(clips,names){
  for(const name of names){
    const exact=clips.find(c=>c.name.toLowerCase()===name);
    if(exact)return exact;
    const partial=clips.find(c=>c.name.toLowerCase().includes(name));if(partial)return partial;
  }
  return null;
}
