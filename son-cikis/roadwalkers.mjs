const WALK_TIME=16, PAUSE_TIME=46, HALF=WALK_TIME*2+PAUSE_TIME;
const NAMES=['Selin','Mert'];
const SPEAKERS=[
  ['receptionist','camper-f','barista','office-worker'],
  ['camper','student','detective','trucker'],
  ['yard-worker','trucker','camper']
];
const eyeHeight=1.70;
const finite=Number.isFinite;
const mod=(n,m)=>((n%m)+m)%m;
const lerp=(a,b,t)=>a+(b-a)*t;
const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));

export function planRoadwalkers(road){
  if(!road||![road.west,road.east,road.z,road.width].every(finite)||road.width<3||road.east-road.west<18)return null;
  const middle=finite(road.approach)?road.approach-8:(road.west+road.east)*.5;
  const center=Math.max(road.west+9,Math.min(road.east-9,middle));
  return {center,west:Math.max(road.west+2,center-19),east:Math.min(road.east-2,center+19),
    shoulder:road.z+road.width*.5+1.10,y:finite(road.y)?Math.max(0,road.y):0};
}

export function roadwalkerPose(route,elapsed,actor=0){
  if(!route||!finite(elapsed)||elapsed<0)return null;
  if(actor===2){
    const phase=mod(elapsed+8,62), east=phase<31,t=east?phase/31:(62-phase)/31;
    return {x:lerp(route.west,route.east,t),z:route.shoulder+2.35,yaw:east?Math.PI/2:-Math.PI/2,walking:true,epoch:-1};
  }
  const epoch=Math.floor(elapsed/HALF),half=mod(elapsed,HALF),east=epoch%2===0;
  const from=east?route.west:route.east,to=east?route.east:route.west;
  const stop=half>=WALK_TIME&&half<WALK_TIME+PAUSE_TIME;
  const x=stop?route.center:half<WALK_TIME?lerp(from,route.center,half/WALK_TIME):
    lerp(route.center,to,(half-WALK_TIME-PAUSE_TIME)/WALK_TIME);
  const stagger=stop?0:(east?1:-1)*(actor===0?.58:-.58)*
    Math.min(1,Math.abs(route.center-x)*.7);
  return {x:x+stagger,z:route.shoulder+actor*1.05,
    yaw:stop?(actor===0?0:Math.PI):(east?Math.PI/2:-Math.PI/2),
    walking:!stop,epoch,stoppedFor:stop?half-WALK_TIME:-1};
}

export function createRoadwalkers({road,mobile=false,createActor=()=>null,setAnimation=()=>{},
    groundAt,play=()=>false}={}){
  const route=planRoadwalkers(road);
  const actors=Array(mobile?2:3).fill(null);
  let age=3, spawnAt=0, synced=false, lastDialogue=-1;
  function tick(dt,listener,{guest=false,speaking=true}={}){
    if(!route)return;
    if(guest&&!synced){
      for(const actor of actors)if(actor)actor.instance.visible=false;
      return;
    }
    dt=finite(dt)?Math.min(.25,Math.max(0,dt)):0;
    age+=dt;
    if(age>=spawnAt){
      spawnAt=age+1.3;
      for(let i=0;i<actors.length;i++)if(!actors[i]){
        const instance=createActor(SPEAKERS[i]);
        if(instance){actors[i]={instance,walking:null,facing:null};instance.visible=false;}
      }
    }
    const poses=actors.map((entry,i)=>{
      const pose=roadwalkerPose(route,age,i);
      if(!entry)return pose;
      const {instance}=entry,p=instance.position;
      const ground=groundAt?.(pose.x,pose.z);
      p.set(pose.x,(finite(ground)?ground:route.y)+(instance.userData?.characterGroundOffsetY||0),pose.z);
      const near=finite(listener?.x)&&finite(listener?.z)&&Math.hypot(listener.x-pose.x, listener.z-pose.z)<(mobile?32:57);
      instance.visible=near;
      entry.facing=entry.facing===null?pose.yaw:entry.facing+angleDelta(entry.facing,pose.yaw)*Math.min(1,dt*6);
      instance.rotation.y=entry.facing;
      if(entry.walking!==pose.walking){
        entry.walking=pose.walking;
        setAnimation(instance,pose.walking?'walk':'idle');
      }
      return pose;
    });
    const pose=poses[0];
    if(!speaking||!finite(listener?.x)||!finite(listener?.z)||!actors[0]?.instance.visible||!actors[1]?.instance.visible||
        pose.stoppedFor<.3||pose.stoppedFor>8||pose.epoch===lastDialogue)return;
    const x=route.center,z=route.shoulder+.52;
    if(Math.hypot(listener.x-x,listener.z-z)>11.9)return;
    const count=1+pose.epoch%3;
    const lines=Array.from({length:4},(_,i)=>{
      const speaker=i%2;
      return {name:NAMES[speaker],voice:speaker===0?'f':'m',key:'roadwalkers_'+count+'_'+(i+1),
        anchor:()=>{
          const p=actors[speaker]?.instance.position;
          return p&&{x:p.x,y:p.y+eyeHeight,z:p.z};
        }};
    });
    lastDialogue=pose.epoch;
    play({id:'roadwalkers-'+pose.epoch,x,z,listener,lines});
  }
  return {tick,actors:()=>actors.flatMap((actor,i)=>actor?.instance.visible?[{key:'road-walker:'+i,instance:actor.instance}]:[]),snapshot:()=>route?{age:Math.round(age*100)/100}:null,
    sync(state){
      const next=state?.age;
      if(!finite(next)||next<0||next>1e7)return;
      if(!synced||Math.abs(age-next)>2.3){
        if(synced&&next<age-2.3)lastDialogue=-1;
        age=next;
      }else if(next>age+.22)age=next;
      synced=true;
    },
    resetConversation(){age=3;spawnAt=0;synced=false;lastDialogue=-1;}
  };
}
