export const FLASHLIGHT_FACE_MS=2100, FLASHLIGHT_WINDUP_MS=860, FLASHLIGHT_STUN_MS=1050;
export const FLASHLIGHT_RANGE=8, FLASHLIGHT_REACH=2.05;
const cooldownMs=7000, lockGrace=210, responseLife=4100;
export function faceBeamScore(beam,face){
  const x=face.x-beam.x,y=face.y-beam.y,z=face.z-beam.z,d=Math.hypot(x,y,z);
  if(d<.12||d>FLASHLIGHT_RANGE)return Infinity;
  const cos=(x*beam.dx+y*beam.dy+z*beam.dz)/d;
  return cos>=.984?d*(1+(1-cos)*13):Infinity;
}
export function createFlashlightReactions(){
  const rooms=new Map(),events=new Map();
  let token=0;
  return {
    tick(now,hits,inReach,isDriver=()=>false){
      for(const [key,entry] of rooms){
        if(entry.swingAt!==null && !entry.impacted && now>=entry.swingAt+FLASHLIGHT_WINDUP_MS*.56){
          entry.impacted=true;
          if(now-entry.swingAt<=FLASHLIGHT_WINDUP_MS+210&&inReach(key,entry.target)){
            const hit={id:++token,until:now+FLASHLIGHT_STUN_MS};
            events.set(entry.target,hit);
          }
        }
        if(now-entry.last>cooldownMs && (entry.swingAt===null||now-entry.swingAt>cooldownMs))rooms.delete(key);
      }
      for(const [pid,event] of events)if(event.until<=now)events.delete(pid);
      for(const [key,pid] of hits){
        let entry=rooms.get(key);
        if(!entry){entry={target:pid,first:now,last:now,swingAt:null,cooldownAt:0,impacted:false};rooms.set(key,entry);}
        if(entry.swingAt!==null&&now-entry.swingAt<FLASHLIGHT_WINDUP_MS)continue;
        if(entry.target!==pid||now-entry.last>lockGrace){
          entry.target=pid;entry.first=now;
        }
        entry.last=now;
        if(now-entry.first>=(isDriver(key)?1100:FLASHLIGHT_FACE_MS)&&now>=entry.cooldownAt&&inReach(key,pid)){
          entry.swingAt=now;entry.cooldownAt=now+cooldownMs;entry.impacted=false;
        }
      }
    },
    focus(key){return rooms.get(key)?.target;},
    snapshot(now){
      return {
        actors:Array.from(rooms,([key,e])=>{
          const swinging=e.swingAt!==null&&now-e.swingAt<FLASHLIGHT_WINDUP_MS;
          const shield=now-e.last<lockGrace&&(e.swingAt===null||now-e.swingAt>FLASHLIGHT_WINDUP_MS+420);
          if(!swinging&&!shield)return null;
          const age=swinging?now-e.swingAt:now-e.first;
          return {key,target:e.target,age:Math.min(responseLife,age),swinging,warn:!swinging&&age>260&&age<1850};
        }).filter(Boolean),
        events:Array.from(events,([target,event])=>({target,id:event.id,remaining:event.until-now}))
      };
    },
    reset(){rooms.clear();events.clear();}
  };
}
export function flashlightGesture(state,dt){
  if(!state)return {shield:0,strike:0,warn:false};
  const age=Math.max(0,state.age+dt);
  const smooth=x=>{const t=Math.max(0,Math.min(1,x));return t*t*(3-2*t);};
  if(state.swinging){
    const t=age/FLASHLIGHT_WINDUP_MS;
    return {shield:(1-smooth(t/.31))*.55,strike:smooth((t-.20)/.35)*(1-smooth((t-.58)/.42)),warn:false};
  }
  return {shield:smooth(age/190),strike:0,warn:state.warn};
}
