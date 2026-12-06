// Host plans the run only once; guests ease between authoritative actor samples.
export const THIEF_ESCAPE_SPEED=4.35;
export const THIEF_ESCAPE_OUTDOOR_METERS=34;
const rad=Math.PI/180;
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

export function planThiefEscape(exit,normal,blocked,goal=THIEF_ESCAPE_OUTDOOR_METERS){
  const length=Math.hypot(normal?.x,normal?.z);
  if(!exit||!Number.isFinite(exit.x+exit.z+length)||length<.01||
    typeof blocked!=='function'||!Number.isFinite(goal)||goal<12)return [];
  const forward={x:normal.x/length,z:normal.z/length};
  const along=p=>(p.x-exit.x)*forward.x+(p.z-exit.z)*forward.z;
  const clear=(start,end)=>{
    const count=Math.max(1,Math.ceil(distance(start,end)/.40));
    for(let i=1;i<=count;i++){
      const t=i/count;
      if(blocked(start.x+(end.x-start.x)*t,start.z+(end.z-start.z)*t))return false;
    }
    return true;
  };
  const target=(start,angle,meters)=>{
    const a=angle*rad,c=Math.cos(a),s=Math.sin(a);
    return {x:start.x+meters*(forward.x*c+forward.z*s),z:start.z+meters*(forward.z*c-forward.x*s)};
  };
  let best=[],bestScore=-Infinity;
  const finish=(start,path,walked)=>{
    for(const angle of [0,-23,23,-45,45,-70,70,-90,90]){
      for(const factor of [1.12,.9,.70,.50,.32]){
        const end=target(start,angle,Math.max(7,goal-walked)*factor),away=distance(exit,end);
        if(along(end)<1||!clear(start,end))continue;
        const score=Math.min(away,goal)+.16*Math.min(along(end),goal)-.65*path.length;
        if(score>bestScore){bestScore=score;best=[...path,end];}
      }
    }
  };
  finish(exit,[],0);
  for(const angle of [0,-32,32,-60,60,-83,83])for(const length of [6.5,10,15.5]){
    const bend=target(exit,angle,length);
    if(along(bend)<.5||!clear(exit,bend))continue;
    finish(bend,[bend],length);
  }
  return best;
}

export function advanceThiefEscape(position,waypoints,startIndex,delta,speed=THIEF_ESCAPE_SPEED){
  let step=startIndex,travel=Math.max(0,delta)*speed,bearing=null;
  while(step<waypoints.length&&travel>0){
    const target=waypoints[step],dx=target.x-position.x,dz=target.z-position.z;
    const range=Math.hypot(dx,dz);
    if(range<1e-4){step++;continue;}
    const pace=Math.min(range,travel);
    bearing=Math.atan2(dx,dz);
    position.x+=dx*pace/range;position.z+=dz*pace/range;
    travel-=pace;
    if(pace===range)step++;
  }
  return {step,bearing,done:step>=waypoints.length};
}

export function easeThiefEscapeGuest(position,target,yaw,targetYaw,delta){
  const d=Math.hypot(target.x-position.x,target.z-position.z);
  if(d>5){position.copy(target);return targetYaw;}
  const amount=1-Math.exp(-Math.max(0,delta)*15);
  position.lerp(target,amount);
  const turn=Math.atan2(Math.sin(targetYaw-yaw),Math.cos(targetYaw-yaw));
  return yaw+turn*amount;
}
