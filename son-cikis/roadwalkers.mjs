import {ROADWALKER_CLIP_BANK} from './roadwalkers-clips.mjs?v=living1';

const NAMES=['Selin','Mert'];
const SPEAKERS=[
  ['receptionist','camper-f','barista','office-worker'],
  ['camper','student','detective','trucker'],
  ['yard-worker','trucker','camper']
];
const eyeHeight=1.70, REST_AT=1.15;
const finite=Number.isFinite;
const mod=(n,m)=>((n%m)+m)%m;
const lerp=(a,b,t)=>a+(b-a)*t;
const unit=n=>Math.max(0,Math.min(1,n));
const smooth=n=>{n=unit(n);return n*n*(3-2*n);};
const angleDelta=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
const toward=(a,b)=>Math.atan2(b.x-a.x,b.z-a.z);
const SCENE_TIMES=[[17,37,18],[20,39,16],[22,42,15],[17,44,19]];
const CYCLE=SCENE_TIMES.reduce((n,row)=>n+row[0]+row[1]+row[2],0);

export function planRoadwalkers(road){
  if(!road||![road.west,road.east,road.z,road.width].every(finite)||road.width<3||road.east-road.west<34)return null;
  const middle=finite(road.approach)?road.approach-8:(road.west+road.east)*.5;
  const center=Math.max(road.west+17,Math.min(road.east-17,middle));
  const shoulder=road.z+road.width*.5+1.10,y=finite(road.y)?Math.max(0,road.y):0;
  const west=Math.max(road.west+2,center-26),east=Math.min(road.east-2,center+26);
  const waypoints=[{x:west,z:shoulder+1.65},{x:east,z:shoulder+.30},
    {x:west+4,z:shoulder+2.05},{x:east-5,z:shoulder+.20}];
  const stops=[{x:center-3.75,z:shoulder+1.12,scene:4},{x:center+8.3,z:shoulder+1.4,scene:1},
    {x:center-11,z:shoulder+1.6,scene:2},{x:center+3.5,z:shoulder+.88,scene:3}];
  return {center,west,east,shoulder,y,waypoints,stops,rock:{x:stops[0].x+.91,y,z:stops[0].z+.89}};
}

function clockAt(elapsed){
  let t=mod(elapsed,CYCLE);
  for(let leg=0;leg<SCENE_TIMES.length;leg++){
    const [walk,pause,on]=SCENE_TIMES[leg],span=walk+pause+on;
    if(t<span)return {leg,epoch:Math.floor(elapsed/CYCLE)*SCENE_TIMES.length+leg,t,walk,pause,on};
    t-=span;
  }
}
function walkEase(t){
  const accel=.10, width=1-accel;
  if(t<accel)return .5*t*t/accel/width;
  if(t>1-accel){const end=1-t;return 1-.5*end*end/accel/width;}
  return (t-.5*accel)/width;
}
function traverse(from,to,t,i,seconds){
  const rate=Math.min(1,t/.10,(1-t)/.10)/.90;
  t=walkEase(t);
  const stagger=i===0?.40:-.40;
  const room=Math.min(t,1-t);
  const x=lerp(from.x,to.x,t)+Math.sign(to.x-from.x)*stagger*Math.min(1,room*13);
  const z=lerp(from.z,to.z,t)+Math.sin(t*Math.PI)*(.31+i*.16)+i*1.08;
  const dx=to.x-from.x,dz=to.z-from.z+Math.cos(t*Math.PI)*Math.PI*(.31+i*.16);
  return {x,z,yaw:Math.atan2(dx,dz),pace:Math.hypot(dx,dz)*rate/seconds};
}
export function roadwalkerPose(route,elapsed,actor=0){
  if(!route||!finite(elapsed)||elapsed<0)return null;
  if(actor===2){
    const phase=mod(elapsed+8,71), east=phase<33,t=east?phase/33:unit(1-(phase-35)/34);
    return {x:lerp(route.west,route.east,t),z:route.shoulder+4.50,yaw:east?Math.PI/2:-Math.PI/2,
      walking:phase<33||phase>35&&phase<69,pace:(route.east-route.west)/34,epoch:-1};
  }
  const c=clockAt(elapsed),start=route.waypoints[c.leg],stop=route.stops[c.leg],end=route.waypoints[(c.leg+1)%4];
  if(c.t<c.walk)return {...traverse(start,stop,c.t/c.walk,actor,c.walk),walking:true,epoch:c.epoch,stoppedFor:-1,scene:stop.scene};
  if(c.t>=c.walk+c.pause)return {...traverse(stop,end,(c.t-c.walk-c.pause)/c.on,actor,c.on),walking:true,epoch:c.epoch,stoppedFor:-1,scene:stop.scene};
  const stoppedFor=c.t-c.walk;
  const pos={x:stop.x,z:stop.z+actor*1.08};
  const other={x:stop.x,z:stop.z+(1-actor)*1.08};
  const examine=stop.scene===4&&(stoppedFor<4.5||stoppedFor>=12&&stoppedFor<17);
  const focus=examine?route.rock:other;
  return {...pos,yaw:toward(pos,focus),walking:false,epoch:c.epoch,stoppedFor,scene:stop.scene};
}

const clipKey=(scene,i)=>'roadwalkers_'+scene+'_'+(i+1);
const sex=i=>i%2===0?'f':'m';
function beatsFor(scene){
  let beginning=REST_AT;
  return Array.from({length:4},(_,i)=>{
    const clip=ROADWALKER_CLIP_BANK[clipKey(scene,i)]?.[sex(i)]?.[0];
    const duration=clip?.duration??0;
    const beat={i,start:beginning,stop:beginning+duration,duration};
    beginning+=duration+.18;
    return beat;
  });
}

export function createRoadwalkers({road,mobile=false,createActor=()=>null,setAnimation=()=>{},
    groundAt,play=()=>false,roadRock=()=>{}, rockReady=()=>true}={}){
  const route=planRoadwalkers(road),actors=Array(mobile?2:3).fill(null),beats={};
  let age=3, spawnAt=0, synced=false, lastDialogue=-1, plans=[], scenePose=null;
  if(route){
    const gy=groundAt?.(route.rock.x,route.rock.z);
    if(finite(gy))route.rock.y=gy;
    roadRock({...route.rock});
  }
  function poseFor(poses,i){
    const current=poses[i],entry=actors[i];
    if(!current||!entry?.instance.visible||i>1)return;
    const now=current.stoppedFor;
    if(now<0){
      const front={x:current.x+Math.sin(current.yaw)*1.7,z:current.z+Math.cos(current.yaw)*1.7};
      if(current.scene===4&&Math.hypot(current.x-route.rock.x,current.z-route.rock.z)<3.5){
        const turn=smooth((3.5-Math.hypot(current.x-route.rock.x,current.z-route.rock.z))/2)*.75;
        plans.push({instance:entry.instance,lookAt:{x:route.rock.x,y:route.rock.y+.10,z:route.rock.z},gesture:'inspect',amount:turn});
      }else plans.push({instance:entry.instance,lookAt:{...front,y:entry.instance.position.y+1.55},gesture:null,amount:.3});
      return;
    }
    const partner=actors[1-i]?.instance?.position,beat=(beats[current.scene]??=beatsFor(current.scene))
      .find(b=>now>=b.start&&now<b.stop);
    const talk=beat?.i%2===i;
    const inspect=current.scene===4&&(now<4.5||now>=12&&now<17);
    const gesture=inspect?(talk&&i===0?'point':'inspect'):talk?'talk':'listen';
    const span=beat?now-beat.start:now;
    const breath=.78+.17*Math.sin(span*(talk?4.6:2.0)+i*1.6);
    const amount=(beat?.duration?smooth(span/.26)*smooth((beat.stop-now)/.29):smooth(now/.45))*(talk?breath:.52);
    const lookAt=inspect?{x:route.rock.x,y:route.rock.y+.12,z:route.rock.z}:partner?
      {x:partner.x,y:partner.y+eyeHeight,z:partner.z}:{x:current.x,y:entry.instance.position.y+1.55,z:current.z+1};
    plans.push({instance:entry.instance,lookAt,gesture,amount});
  }
  function tick(dt,listener,{guest=false,speaking=true}={}){
    plans=[];scenePose=null;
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
      const near=finite(listener?.x)&&finite(listener?.z)&&Math.hypot(listener.x-pose.x,listener.z-pose.z)<(mobile?32:57);
      instance.visible=near;
      entry.facing=entry.facing===null?pose.yaw:entry.facing+angleDelta(entry.facing,pose.yaw)*Math.min(1,dt*6);
      instance.rotation.y=entry.facing;
      if(entry.walking!==pose.walking){
        entry.walking=pose.walking;
        setAnimation(instance,pose.walking?'walk':'idle');
      }
      const gait=pose.walking?Math.max(.55,Math.min(1.42,(pose.pace||0)/1.48)):1;
      instance.userData?.animationController?.current?.setEffectiveTimeScale?.(gait);
      return pose;
    });
    poseFor(poses,0);poseFor(poses,1);
    const pose=poses[0];
    scenePose=pose;
    if(pose.scene===4)return;
    if(!speaking||!finite(listener?.x)||!finite(listener?.z)||!actors[0]?.instance.visible||!actors[1]?.instance.visible||
        pose.stoppedFor<REST_AT||pose.stoppedFor>REST_AT+4||pose.epoch===lastDialogue)return;
    const x=(poses[0].x+poses[1].x)/2,z=(poses[0].z+poses[1].z)/2;
    if(Math.hypot(listener.x-x,listener.z-z)>11.9)return;
    const lines=Array.from({length:4},(_,i)=>{
      const index=i%2;
      return {name:NAMES[index],voice:sex(i),key:clipKey(pose.scene,i),
        anchor:()=>{
          const p=actors[index]?.instance.position;
          return p&&{x:p.x,y:p.y+eyeHeight,z:p.z};
        }};
    });
    lastDialogue=pose.epoch;
    play({id:'roadwalkers-'+pose.epoch,x,z,listener,lines,startOffset:Math.max(0,pose.stoppedFor-REST_AT),timeline:true});
  }
  function timeline(listener){
    const pose=scenePose;
    if(!route||!pose||pose.scene!==4||pose.stoppedFor<0||!rockReady()||
       !finite(listener?.x)||!finite(listener?.z)||!actors[0]?.instance.visible||!actors[1]?.instance.visible)return null;
    const other=actors[1].instance.position,x=(pose.x+other.x)/2,z=(pose.z+other.z)/2;
    if(Math.hypot(listener.x-x,listener.z-z)>11.9)return null;
    const schedule=(beats[4]??=beatsFor(4));
    if(!schedule.every(b=>b.duration>0)||pose.stoppedFor>schedule.at(-1).stop+.3)return null;
    return {id:'roadwalkers-'+pose.epoch,elapsed:pose.stoppedFor,x,z,listener,range:11.9,
      lines:schedule.map(({i,start})=>{
        const index=i%2;
        return {at:start,name:NAMES[index],voice:sex(i),key:clipKey(4,i),
          anchor:()=>{const p=actors[index]?.instance.position;return p&&{x:p.x,y:p.y+eyeHeight,z:p.z};}};
      })};
  }
  return {tick,timeline,posePlans:()=>plans,actors:()=>actors.flatMap((actor,i)=>actor?.instance.visible?[{key:'road-walker:'+i,instance:actor.instance}]:[]),
    snapshot:()=>route?{age:Math.round(age*100)/100}:null,
    sync(state){
      const next=state?.age;
      if(!finite(next)||next<0||next>1e7)return;
      if(!synced||Math.abs(age-next)>2.3){
        if(synced&&next<age-2.3){lastDialogue=-1;spawnAt=0;}
        age=next;
      }else if(next>age+.22)age=next;
      synced=true;
    },
    resetConversation(){age=3;spawnAt=0;synced=false;lastDialogue=-1;plans=[];scenePose=null;}
  };
}
