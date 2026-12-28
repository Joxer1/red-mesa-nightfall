import {captureVacuumDriver,wreckVacuumCar,stepVacuumCar,vacuumCarExpired,vacuumVehicleFrame,makeVacuumStains} from './cartoon-vacuum.mjs';
import {buildRouteWheelRig,createRouteWheelMotion} from './route-wheel-visual.mjs';
import {registerMotor,prepareRoadCabin} from './toon-motors.mjs?v=vehicle-rig2';
import {gameAudioDestination} from './game-master-audio.mjs?v=1';
import {ANGER,angerMeter,tickAnger,queueAngerTarget,beginAnger,disableAngryDriver,stepAngryDriver,paintAngerMeter,driverAngerFace} from './driver-anger.mjs?v=rage-recovery1';
import {fuelDriverRoster,fuelDriverForSale} from './driver-cast.mjs';
import {COMIC_DRIVER_CLIPS} from './comic-driver-clips.mjs?v=1';
import {spatialBatches} from './frame-optimization.mjs?v=1';
import {normalizeTrafficCheckpoint,trafficDayProfile} from './traffic-day.mjs?v=1';
import {recordedDriverFace,trafficSpeechDuration} from './station-speech.mjs?v=road3';
import {npcVoiceEnabled} from './assets/station-scenery/npc-dialogue.mjs?v=masteraudio1';
import {recordedNpcSpeechFrame} from './npc-speech-face.mjs?v=1';
import {planStationCrossing,newCrossingSignal,stepCrossingSignal,crossingFrame,crossingRoadOccupied,
  crossingVehicleOccupies,crossingVehicleNose,crossingStopGap,createStationCrossingView} from './station-crossing.mjs?v=zebra1';
// Lane geometry follows the authored road tiles and two sample lane offsets.
import {TRAFFIC_BRAKE,TRAFFIC_CRASH,TRAFFIC_PUNCH,trafficPunchFrame,trafficPunchTrajectory,trafficBypassFrame,createTrafficIncidentView,trafficBrakeMotion,trafficCrashFrame,trafficCrashTrajectory,trafficFrontBuffer,trafficSensingRange} from "./traffic-skid-crash.mjs?v=masteraudio1";
const STATION_ROAD_TILES=18,OPEN_ROAD_TILES=43,ROAD_END_RUNOUT=30;
const OUTER_VIEW=130,OUTER_APPROACH=24,OUTER_TURNOUT=35;
export function stationRoadPlan(layout) {
  const items=layout?.items||[];
  const roads=items.filter(item=>item.part==='road-tile').sort((a,b)=>a.position[0]-b.position[0]);
  const road=roads.at(-1);
  if(!road)return null;
  const [last,y,z]=road.position,first=roads[0].position[0];
  const length=road.params?.length||10,width=road.params?.width||8;
  const find=id=>items.find(item=>item.id===id)?.position;
  const approach=find('kerb-4')?.[0]??last-20;
  const near=find('road-sedan')?.[2]??z-width*.25;
  const far=find('road-pickup')?.[2]??z+width*.25;
  const extra=OPEN_ROAD_TILES,tiles=[];
  for(let n=1;n<=extra;n++)tiles.push(first-n*length,last+n*length);
  const plan={
    west:first-(extra+.5)*length,east:last+(extra+.5)*length,
    stationWest:first-(STATION_ROAD_TILES+.5)*length,stationEast:last+(STATION_ROAD_TILES+.5)*length,
    first,last,z,y,width,length,
    yaw:(road.rotY||0)*Math.PI/180,tiles,near,far,approach,
    pullStart:approach+14,pullEnd:approach+4.4,
    holdZ:near-2.9,mergeEnd:approach-12
  };
  plan.crossing=planStationCrossing(plan);
  return plan;
}

// Let the car leave the asphalt and turn in a sandy runout before
// reaching the playable perimeter. Don't resize unrelated north/south routes.
export function stationDriveBounds(bounds,road){
  if(!bounds||!road||![bounds.minX,bounds.maxX,road.west,road.east].every(Number.isFinite))return bounds;
  return {...bounds,minX:Math.min(bounds.minX,road.west-ROAD_END_RUNOUT),
    maxX:Math.max(bounds.maxX,road.east+ROAD_END_RUNOUT)};
}
const coreWest=road=>road.stationWest??road.west;
const coreEast=road=>road.stationEast??road.east;

const CAPACITY=3, QUEUE_GAP=6.4, MAX_HIGHWAY=10;
const clamp=(n,min,max)=>Math.max(min,Math.min(max,n));
const smooth=t=>t*t*(3-2*t);
const wrapLane=(plan,direction)=>direction>0?coreWest(plan)+2:coreEast(plan)-2;
const queueGoal=(plan,index)=>plan.pullEnd+index*QUEUE_GAP;
function turnTick(car,plan,dt,merging=false){
  const startX=car.turnX;
  const endX=merging?plan.mergeEnd:car.queueX;
  const startZ=merging?plan.holdZ:plan.near;
  const endZ=merging?plan.near:plan.holdZ;
  const duration=merging?4.1:3.6;
  car.age+=dt;
  const t=clamp(car.age/duration,0,1),ease=smooth(t);
  car.x=startX+(endX-startX)*t;
  car.z=startZ+(endZ-startZ)*ease;
  car.yaw=Math.atan2(endX-startX,(endZ-startZ)*6*t*(1-t));
  if(t===1){car.phase=merging?'cruise':'waiting';car.age=0;}
}
export function newHighwayState(){
  return {clock:0,signal:newCrossingSignal(),nextWest:2,nextEast:4,resumeDemand:0,westTrips:0,eastTrips:0,serial:0,sequence:0,queue:[],cars:[],horn:null,shout:null,skid:null,rageHit:null,rageHits:new Map(),rageRecoveries:new Map(),voiceTurns:{blocked:0,glare:0,queue:0,departure:0},lastQueueHorn:-Infinity,outerCars:[],outerLanes:new Map(),outerSerial:0};
}
// One bounded cartoon impact per player. Other players have independent
// clocks, so a second player's event cannot accidentally reopen the first.
export const RAGE_RECOVERY_SECONDS=4.5;
export function issueTrafficRageHit(state,target,yaw,kind='bat'){
  if(typeof target!=='string'||!target||!Number.isFinite(yaw))return false;
  const recovery=state.rageRecoveries??=new Map(),hits=state.rageHits??=new Map();
  if((recovery.get(target)??-Infinity)>state.clock)return false;
  const e={id:++state.sequence,target,yaw,kind:kind==='fist'?'fist':kind==='blaster'?'blaster':'bat',until:state.clock+TRAFFIC_PUNCH.daze};
  recovery.set(target,e.until+RAGE_RECOVERY_SECONDS);hits.set(target,e);
  state.rageHit=e;return true;
}
function expireTrafficRageEvents(state){
  for(const [id,e] of state.rageHits??[])if(e.until<=state.clock)state.rageHits.delete(id);
  for(const [id,until] of state.rageRecoveries??[])if(until<=state.clock)state.rageRecoveries.delete(id);
}
function horn(state,car,repeat,kind){
  state.horn={id:++state.sequence,x:car.x,z:car.z,repeat,...(kind?{kind}:null)};
}
// Timing is in host simulation seconds and the whole reaction is mirrored.
const comicDuration=2.45,hornDuration=.98,comicContact=1.72,plainContact=.27;
export const QUEUE_MELTDOWN={wait:43,contact:.72,yell:1.03,duration:2.93};
export const QUEUE_DEPARTURE=Object.freeze({contact:.41,yell:.71,duration:2.84});
export const queuePatience=id=>[71,84,97,109][Math.abs(Number.isSafeInteger(id)?id:0)%4];

export const ROAD_RAGE=Object.freeze({warning:.55,anger:2.10,horn:.28,shout:.78,departure:2.04,duration:2.59});
// Pick on the host, not on each client: one key identifies both the recorded line and caption.
const DRIVER_LINES=Object.freeze({
  blocked:['Önümden çekilir misin?','Hadi, yolu aç!','Yolun ortasında durma!'],
  glare:['Uzunları kapat!','Gözümü aldın!','Kıs şu farları!'],
  queue:['Bu sıra niye ilerlemiyor?','Daha çok bekler miyiz?','Hadi ama, sıra bizde!'],
  departure:["Lanet olsun. Ben gidiyorum!","Bu ne biçim sıra? Ben gidiyorum!"]
});
const angryRoadLines=Object.freeze({
  'road-m':'Çekilsene lan, orospu çocuğu! Çekil lan, sikik!',
  'road-f':'Ne dikiliyorsun lan yolun ortasında? Siktir git önümden!'
});
export function trafficDriverLine(key){
  if(typeof key!=='string')return null;
  if(Object.hasOwn(angryRoadLines,key))return angryRoadLines[key];
  if(Object.hasOwn(COMIC_DRIVER_CLIPS,key))return COMIC_DRIVER_CLIPS[key].text;
  const match=/^(blocked|glare|queue|departure)-([1-3])$/.exec(key);
  return match?.[0]===key?(DRIVER_LINES[match[1]][Number(match[2])-1]??null):null;
}
function driverShout(state,car,reaction,context){
  const cycle=state.voiceTurns[context]++;
  // Visitors have fixed seats. Through traffic uses the same seeded cast as makeRoadDriver.
  const appearance=car.appearance||car.id,role=(appearance-1)%4;
  const angry=context==='blocked'&&(appearance%5===0||cycle%7===4);
  const model=car.style==='visitor'?fuelDriverRoster[role]:fuelDriverForSale(appearance);
  const key=angry?(['gas-attendant-f','office-worker'].includes(model)?'road-f':'road-m'):context+'-'+(1+cycle%(DRIVER_LINES[context].length+4));
  reaction.lineKey=key;
  state.shout={id:++state.sequence,x:car.x,z:car.z,key};
  reaction.voiceId=state.shout.id;
}
export function frontBlockingPlayer(car,actors,distance=4.6){
  const dx=Math.sin(car.yaw),dz=Math.cos(car.yaw);
  let best=null;
  for(const actor of actors){
    if(typeof actor?.id!=='string'||!Number.isFinite(actor.x)||!Number.isFinite(actor.z))continue;
    const x=actor.x-car.x,z=actor.z-car.z;
    const gap=x*dx+z*dz,side=Math.abs(x*dz-z*dx);
    if(gap<-.05||gap>distance||side>(car.style==='truck'?1.37:1.24))continue;
    if(!best||gap<best.gap||(gap===best.gap&&actor.id<best.id))best={id:actor.id,x:actor.x,z:actor.z,gap};
  }
  return best;
}
export function highwayHeadlightExposure(car,beam){
  if(car.phase!=='cruise'||![beam?.x,beam?.z,beam?.yaw].every(Number.isFinite))return false;
  const x=car.x-beam.x,z=car.z-beam.z,fx=Math.sin(beam.yaw),fz=Math.cos(beam.yaw);
  const ahead=x*fx+z*fz,side=Math.abs(x*fz-z*fx),oncoming=Math.sin(car.yaw)*fx+Math.cos(car.yaw)*fz;
  return oncoming<-.70&&ahead>=4&&ahead<=34&&side<=.235*ahead+1.12;
}
function tickHeadlightGlare(car,beam,dt,now){
  if(!highwayHeadlightExposure(car,beam)){
    car.glareTime=0;return;
  }
  if(car.roadBlocked||(!car.reaction?.glare&&isRoadReaction(car))||now<(car.glareCooldown||0))return;
  const before=car.glareTime||0;
  car.glareTime=before+dt;
  const target={id:'high-beams',x:beam.x,z:beam.z};
  if(before<.54&&car.glareTime>=.54){
    car.glareCooldown=now+7;
    car.reaction={kind:'road-rage',glare:true,elapsed:0,target,repeat:true};
  }else if(before<.16&&car.glareTime>=.16){
    car.reaction={kind:'road-warning',glare:true,elapsed:0,target,repeat:false};
  }
}
function isRoadReaction(car){
  return car.reaction?.kind==='road-warning'||car.reaction?.kind==='road-rage';
}
function roadBlockTick(state,car,dt,target){
  const {warning,anger,shout,departure,duration}=ROAD_RAGE;
  const before=car.blockTime||0;
  car.roadBlocked=Boolean(target);
  let r=isRoadReaction(car)?car.reaction:null;
  if(target){
    car.blockTime=before+dt;
    if(before<anger&&car.blockTime>=anger){
      r=car.reaction={kind:'road-rage',elapsed:0,target,repeat:true};
      car.raged=true;
    }else if(before<warning&&car.blockTime>=warning){
      r=car.reaction={kind:'road-warning',elapsed:0,target,repeat:false};
    }
  }else if(r?.kind!=='road-rage'){
    car.blockTime=0;
  }
  if(r){
    if(target)r.target=target;
    const previous=r.elapsed;
    r.elapsed+=dt;
    const angry=r.kind==='road-rage',contact=angry?ROAD_RAGE.horn:.18;
    if(previous<contact&&r.elapsed>=contact)horn(state,car,r.repeat,angry?'road-rage':'road-warning');
    if(angry&&previous<shout&&r.elapsed>=shout)
      driverShout(state,car,r,r.glare?'glare':car.phase==='waiting'?'queue':'blocked');
    if(r.elapsed>=(Object.hasOwn(angryRoadLines,r.lineKey)?4.4:angry?duration:.86))car.reaction=null;
    if(angry&&!r.glare&&r.elapsed<departure)return true;
  }
  if(!target){car.blockTime=0;car.roadBlocked=false;}
  return Boolean(target);
}
export function waitingDriverTarget(car,actors){
  let best=null;
  const c=Math.cos(car.yaw),s=Math.sin(car.yaw);
  for(const actor of Array.isArray(actors)?actors:[]){
    if(typeof actor?.id!=='string'||!Number.isFinite(actor.x)||!Number.isFinite(actor.z))continue;
    const dx=actor.x-car.x,dz=actor.z-car.z,x=c*dx-s*dz,z=s*dx+c*dz;
    const distance=(x+.82)**2+(z-.2)**2;
    if(x>-.68||Math.abs(z-.20)>2.2||distance>3.5**2)continue;
    if(!best||distance<best.distance||(distance===best.distance&&actor.id<best.id))
      best={id:actor.id,x:actor.x,z:actor.z,distance};
  }
  return best&&{id:best.id,x:best.x,z:best.z};
}
function startDriverReaction(car,target,repeat,meltdown=false){
  const comic=Boolean(target)&&!meltdown;
  if(comic)car.comicShown=true;
  car.reaction={kind:meltdown?'meltdown':comic?'comic':'horn',elapsed:0,target,repeat};
}
export function queueDriverFrame(reaction){
  const empty={look:0,flip:0,hornArm:0,hornPress:0,target:null,bonk:0,stars:0,yell:0};
  if(!reaction||!['comic','horn','meltdown','road-warning','road-rage','queue-exit'].includes(reaction.kind)||!Number.isFinite(reaction.elapsed))return empty;
  const {elapsed:t,kind,target,repeat}=reaction,isComic=kind==='comic';
  const ramp=(a,b)=>smooth(clamp((t-a)/(b-a),0,1));
  const line=Object.hasOwn(COMIC_DRIVER_CLIPS,reaction.lineKey)?COMIC_DRIVER_CLIPS[reaction.lineKey]:null;
  const beat=kind==='queue-exit'?QUEUE_DEPARTURE.yell:kind==='meltdown'?QUEUE_MELTDOWN.yell:ROAD_RAGE.shout;
  const comic=line?ramp(beat-.12,beat+.09)*(1-ramp(beat+.72,beat+1.26)):0;
  // Telegraph, accent, settle. The host's clip id doubles as the pose
  // selector, so observers never roll a different animation.
  const style=line?.gesture??0;
  const appeal=comic*(style===0?1:style===1?.42:.18);
  const doubleTake=comic*(style===1?1:style===2?.38:.15)*Math.sin((t-beat)*10);
  const recoil=comic*(style===2?1:style===0?.32:.14)*Math.sin(clamp((t-beat+.1)/.63,0,1)*Math.PI);
  if(kind==='road-warning'||kind==='road-rage'){
    const angry=kind==='road-rage',contact=angry?ROAD_RAGE.horn:.18;
    const strike=(at)=>ramp(at-.09,at)*(1-ramp(at+.08,at+.21));
    const pulse=Math.max(strike(contact),angry?strike(contact+.39):0);
    const extra=Object.hasOwn(angryRoadLines,reaction.lineKey)?1.85:0;
    const uproar=angry?ramp(.10,.32)*(1-ramp(2.06+extra,2.51+extra)):0;
    return {...empty,target,elapsed:t,road:true,rage:uproar,look:ramp(0,.18)*(1-ramp(angry?2.14+extra:.51,angry?2.48+extra:.84)),
      hornArm:ramp(0,contact-.02)*(1-ramp(angry?.80:.43,angry?1.13:.70)),
      hornPress:pulse,appeal,doubleTake,recoil,shrug:appeal*.82,flip:angry?ramp(.73,.98)*(1-ramp(1.37,1.65)):0,
      bonk:angry?.41*pulse-.18*Math.sin(t*19)*uproar:0,
      yell:angry?ramp(.64,.86)*(1-ramp(2.13+extra,2.43+extra)):0};
  }
  if(kind==='queue-exit'){
    const {contact,yell,duration}=QUEUE_DEPARTURE;
    const press=ramp(contact-.075,contact)*(1-ramp(contact+.10,contact+.28));
    const frustration=ramp(.17,.36)*(1-ramp(2.43,duration));
    return {...empty,target,elapsed:t,look:frustration,hornArm:ramp(0,.30)*(1-ramp(.56,.86)),
      hornPress:press,yell:ramp(yell-.03,yell+.09)*(1-ramp(2.61,2.75)),
      shrug:clamp(frustration*(.58+.25*Math.sin(Math.PI*(t-.43)))+appeal*.38,0,1),appeal,doubleTake,recoil,exit:true};
  }
  if(kind==='meltdown'){
    const {contact,yell}=QUEUE_MELTDOWN;
    return {...empty,elapsed:t,appeal,doubleTake,recoil,shrug:appeal*.68,
      // Brief anticipation, one soft head-to-wheel tap, then recoil.
      bonk:-.19*ramp(.04,.28)*(1-ramp(.28,.42))+ramp(.35,contact)*(1-ramp(contact+.075,1.04)),
      hornPress:ramp(contact-.035,contact)*(1-ramp(contact+.065,contact+.17)),
      stars:ramp(contact-.025,contact+.024)*(1-ramp(.94,1.20)),
      yell:ramp(yell-.04,yell+.08)*(1-ramp(2.51,2.78))
    };
  }
  const contact=isComic?comicContact:plainContact;
  const press=(x)=>ramp(x-.080,x)*(1-ramp(x+.085,x+.22));
  const pulse=Math.max(press(contact),repeat?press(contact+.39):0);
  return {
    target:isComic?target:null,
    look:isComic?ramp(0,.32)*(1-ramp(2.03,comicDuration)):0,
    flip:isComic?ramp(.29,.67)*(1-ramp(1.20,1.56)):0,
    hornArm:ramp(contact-.25,contact-.12)*(1-ramp(contact+(repeat?.50:.16),contact+(repeat?.67:.36))),
    hornPress:pulse,
  };
}
function tickDriverReaction(state,car,dt,actors,moving){
  if(moving){car.reaction=null;return;}
  const reaction=car.reaction;
  if(!reaction)return;
  const before=reaction.elapsed;
  if(reaction.kind==='queue-exit'){
    const {contact,yell,duration}=QUEUE_DEPARTURE;
    reaction.elapsed+=dt;
    if(!car.exitHonked&&before<contact&&reaction.elapsed>=contact){car.exitHonked=true;state.lastQueueHorn=state.clock;horn(state,car,false,'queue-exit');}
    if(!car.exitSpoken&&before<yell&&reaction.elapsed>=yell){car.exitSpoken=true;driverShout(state,car,reaction,'departure');}
    if(reaction.elapsed>=duration){car.exitReady=true;car.reaction=null;}
    return;
  }
  const comic=reaction.kind==='comic',tantrum=reaction.kind==='meltdown';
  const contact=tantrum?QUEUE_MELTDOWN.contact:comic?comicContact:plainContact;
  reaction.elapsed+=dt;
  if(reaction.target){
    const current=waitingDriverTarget(car,actors?.filter?.(a=>a.id===reaction.target.id));
    if(current)reaction.target=current;
  }
  if(before<contact&&reaction.elapsed>=contact){state.lastQueueHorn=state.clock;horn(state,car,reaction.repeat,tantrum?'meltdown':null);}
  if(tantrum&&before<QUEUE_MELTDOWN.yell&&reaction.elapsed>=QUEUE_MELTDOWN.yell)driverShout(state,car,reaction,'queue');
  if(reaction.elapsed>=(tantrum?QUEUE_MELTDOWN.duration:comic?comicDuration:hornDuration))car.reaction=null;
}
function trafficCanAppear(state,plan,car,actors,isBlocked,minGap){
  if(car.x<=coreWest(plan)+1||car.x>=coreEast(plan)-1)return false;
  const myLength=car.style==='truck'?2.69:2.27;
  for(const offset of [0,-myLength,myLength])if(isBlocked(car,car.x+offset,car.z))return false;
  if(actors.some(a=>Number.isFinite(a?.x)&&Number.isFinite(a?.z)&&Math.hypot(a.x-car.x,a.z-car.z)<minGap))return false;
  return !state.cars.some(c=>Math.abs(c.z-car.z)<2.05&&Math.abs(c.x-car.x)<(car.phase==='waiting'?QUEUE_GAP-.02:14));
}
function putTrafficCar(state,car){
  car.id=++state.serial;
  state.cars.push(car);
  return car;
}
function laneVehicle(plan,direction,style,x,speed){
  return {direction,join:false,phase:'cruise',age:0,x,z:direction>0?plan.far:plan.near,
    yaw:direction>0?Math.PI/2:-Math.PI/2,speed,honks:0,wait:0,style};
}
export function trafficCheckpoint(state,unpaid=false){
  const active=Number.isInteger(unpaid)?Math.max(0,unpaid):Number(unpaid===true);
  return {version:1,queued:Math.min(CAPACITY,state.queue.length+(state.resumeDemand||0)+active)};
}
export function restoreHighway(state,plan,checkpoint,day,actors=[],isBlocked=()=>false,random=Math.random,fuelPumps){
  if(!plan||state.resumePrepared)return state;
  state.resumePrepared=true;
  // Old saves had no traffic fields. A modest starter priority demand prevents
  // the resumed shop from looking abandoned, without awarding a sale twice.
  const restored=normalizeTrafficCheckpoint(checkpoint);
  const profile=trafficDayProfile(day);
  const wanted=Math.min(fuelQueueCapacity(profile,fuelPumps),restored?.queued??(profile.quiet?0:1));
  for(let q=0;q<wanted;q++){
    const x=queueGoal(plan,q),car=laneVehicle(plan,-1,'visitor',x,14);
    car.phase='waiting';car.z=plan.holdZ;car.queueX=x;car.turnX=x;
    // If the player resumed here, keep missing slots as arriving customers;
    // never materialize even a stationary bumper next to their avatar.
    if(!trafficCanAppear(state,plan,car,actors,isBlocked,8))break;
    state.queue.push(putTrafficCar(state,car).id);
  }
  state.resumeDemand=Math.max(0,wanted-state.queue.length);
  const starts=profile.quiet?[[-1,59],[1,60]]:[[-1,52],[1,54],[1,96]];
  const walker=actors.find(a=>Number.isFinite(a?.x)&&Number.isFinite(a?.z)&&Math.abs(a.z-plan.z)<33&&
    Math.abs(a.x-plan.approach)>70&&a.x>coreWest(plan)+7&&a.x<coreEast(plan)-7);
  for(const [i,[direction,distance]] of starts.entries()){
    // On save loads outside the station, use another valid position if a
    // player or parked car occupies an otherwise safe oncoming lane point.
    const base=(i<2?walker?.x:null)??plan.approach;
    const choices=walker&&i<2?[base-direction*36,base-direction*55,base+direction*41]:[];
    choices.push(...[distance,distance+27,distance+55].map(gap=>plan.approach-direction*gap));
    for(const x of choices){
      const style=state.serial%3===2?'truck':'sedan';
      const car=laneVehicle(plan,direction,style,x,13.5+random()*2.4);
      if(!trafficCanAppear(state,plan,car,actors,isBlocked,25))continue;
      putTrafficCar(state,car);break;
    }
  }
  // Early refill both lanes from their usual approach, staggered, before
  // resuming standard trips from the highway ends.
  state.westTrips=state.eastTrips=0;
  state.nextWest=state.clock+(state.resumeDemand>0?2:profile.quiet?12:7.5);
  state.nextEast=state.clock+(profile.quiet?16:9.5);
  return state;
}
export function fuelQueueCapacity(profile,pumps){
  return Number.isInteger(pumps)?Math.min(profile.capacity,Math.max(0,pumps)):profile.capacity;
}
export function wantsFuelStop(trip,quiet,pumps){
  if(!Number.isInteger(pumps))return quiet?trip%3===1:trip%3!==2;
  return pumps>0&&trip%(Math.min(4,pumps)+(quiet?3:1))<=Math.min(4,pumps)&&trip%(Math.min(4,pumps)+(quiet?3:1))>0;
}
function spawnLane(state,plan,direction,random,actors,isBlocked,profile,fuelPumps){
  const counter=direction>0?'eastTrips':'westTrips';
  const timer=direction>0?'nextEast':'nextWest';
  const trip=state[counter]+1;
  const resumeLine=direction<0&&state.resumeDemand>0&&fuelQueueCapacity(profile,fuelPumps)>0;
  // Near-lane traffic can either leave the highway for the pumps or pass by.
  const join=direction<0&&(resumeLine||wantsFuelStop(trip,profile.quiet,fuelPumps));
  const style=join?'visitor':(state.serial+1)%3===0?'truck':'sedan';
  const starts=trip===1?[64,91,118]:[];
  const options=[...starts.map(gap=>clamp(plan.approach-direction*gap,coreWest(plan)+2,coreEast(plan)-2)),wrapLane(plan,direction)];
  for(const x of options){
    const car=laneVehicle(plan,direction,style,x,0);
    if(!trafficCanAppear(state,plan,car,actors,isBlocked,24))continue;
    state[counter]=trip;
    state[timer]=state.clock+(direction>0?profile.eastBase+random()*profile.eastSpread:profile.westBase+random()*profile.westSpread);
    car.join=join;car.resumeLine=resumeLine;car.speed=13.5+random()*2.9;
    putTrafficCar(state,car);return;
  }
  // Occupied safe entry: pause briefly rather than retrying every RAF or
  // deleting existing cars to force a spawn.
  state[timer]=state.clock+1.4;
}
function queueIndex(state,car){return state.queue.indexOf(car.id);}
function queryLaneAhead(state,car,x){
  return state.cars.find(other=>other!==car&&Math.abs(other.z-car.z)<1.9&&
    car.direction*(other.x-car.x)>0&&car.direction*(other.x-x)<7.3);
}
function followingGap(cars,car){
  let gap=Infinity;
  for(const lead of cars){
    if(lead===car||!Number.isFinite(lead?.x)||!Number.isFinite(lead?.z))continue;
    const side=lead.halfZ??1.07;
    if(Math.abs(lead.z-car.z)>=side+1.02)continue;
    const ahead=car.direction*(lead.x-car.x);
    if(ahead<0)continue;
    gap=Math.min(gap,Math.max(0,ahead-crossingVehicleNose(car)-crossingVehicleNose(lead)-1.15));
  }
  return gap;
}
function capMotion(car,motion,gap,dt){
  if(!Number.isFinite(gap))return motion;
  if(gap<.019)return {...motion,speed:0,travel:0};
  const speed=car.roadSpeed??car.speed;
  const envelope=Math.sqrt(2*5.7*gap);
  const safeSpeed=Math.min(motion.speed,envelope);
  const travel=Math.min(motion.travel,gap,(Math.min(speed,envelope)+safeSpeed)*.5*dt);
  return {...motion,speed:travel>=gap-.003?0:safeSpeed,travel};
}
function angryDriverNeighbors(state,car){
  return [...state.cars,...(state.outerCars||[])].filter(other=>other!==car&&other.punch?.dynamic&&
    (other.punch.stage!=='exit'||other.punch.time>=.55)).map(other=>({
      x:other.punch.atX,z:other.punch.atZ,radius:other.punch.stage==='down'?.92:.80
    })).filter(p=>Number.isFinite(p.x)&&Number.isFinite(p.z));
}
// The original front driver fights first. Its blocked followers take
// stable, separated semicircle slots and do not strike until that driver
// falls or retreats; the same host state is mirrored to each guest.
function angryDriverArena(state,car,actors){
  const p=car.punch;if(!p?.group)return null;
  const active=[...state.cars,...(state.outerCars||[])];
  const leader=active.filter(c=>c!==car&&c.punch?.dynamic&&!c.punch.group&&
    c.punch.target===p.target&&['exit','chase','strike'].includes(c.punch.stage))
    .sort((a,b)=>Math.hypot(a.x-car.x,a.z-car.z)-Math.hypot(b.x-car.x,b.z-car.z)||a.id-b.id)[0];
  const actor=actors.find(a=>a.id===p.target);
  if(!leader||!actor)return {leaderActive:false};
  const spectators=active.filter(c=>c.punch?.dynamic&&c.punch.group&&c.punch.target===p.target&&
    ['exit','cheer'].includes(c.punch.stage)).sort((a,b)=>a.id-b.id);
  const slot=Math.max(0,spectators.indexOf(car)),angle=Math.atan2(actor.x-leader.x,actor.z-leader.z);
  // Slots fan away from the parked lead car; player remains free to walk.
  const offset=spectators.length<=1?1.25:-1.35+2.70*slot/(spectators.length-1);
  const radius=4.0;
  return {leaderActive:true,spot:{x:actor.x+Math.sin(angle+offset)*radius,z:actor.z+Math.cos(angle+offset)*radius}};
}
// Exactly one host-selected speaker per scene phase, with a shared
// refractory interval. Mirrored guests receive the event in the same punch
// snapshot rather than independently rolling a voice.
function updateAngerArenaCues(state){
  const active=[...state.cars,...(state.outerCars||[])].filter(c=>c.punch?.dynamic);
  const groups=new Map();
  for(const car of active)if(car.punch.group){
    const key=car.punch.target,list=groups.get(key)||[];list.push(car);groups.set(key,list);
  }
  const scenes=state.arenaVoices??=new Map();
  for(const key of scenes.keys())if(!groups.has(key))scenes.delete(key);
  for(const [key,list] of groups){
    const scene=scenes.get(key)||{lead:false,cheer:false,swarm:false};
    scenes.set(key,scene);
    if(state.clock<(state.nextArenaVoiceAt||0))continue;
    const leader=active.find(c=>!c.punch.group&&c.punch.target===key&&
      ['exit','chase','strike'].includes(c.punch.stage));
    const sorted=list.sort((a,b)=>a.id-b.id);
    let who=null,kind='';
    if(leader&&leader.age>=3.6&&!scene.lead){who=leader;kind='lead';}
    else if(leader&&scene.lead&&!scene.cheer){
      who=sorted.find(c=>c.punch.stage==='cheer'&&!c.punch.cheerMoving);
      kind='cheer';
    }else if(!leader&&!scene.swarm){who=sorted.find(c=>['chase','strike'].includes(c.punch.stage));kind='swarm';}
    if(!who)continue;
    scene[kind]=true;state.nextArenaVoiceAt=state.clock+4.3;
    who.punch.arenaCue={kind,id:++state.sequence,age:who.age};
  }
}
// Outer lanes are separate traffic, not extra drives to the fuel queue.
// Only a relevant observer starts each 2-car stretch, including a room guest.
// An empty stretch contributes no moving cars, collision objects or audio.
function stepOuterHighway(state,plan,dt,random,isBlocked,actors,observers,driverBlocked){
  const cars=state.outerCars??=[],timers=state.outerLanes??=new Map();
  if(!Number.isFinite(plan.stationWest)||!Number.isFinite(plan.stationEast)||!observers.length){
    if(cars.length)cars.length=0;
    if(timers.size)timers.clear();
    return;
  }
  const zones=[
    {side:'west',a:plan.west+3,b:plan.stationWest-3},
    {side:'east',a:plan.stationEast+3,b:plan.east-3}
  ];
  for(const {side,a,b} of zones){
    const eyes=observers.filter(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z)&&
      p.x>=a-OUTER_APPROACH&&p.x<=b+OUTER_APPROACH&&Math.abs(p.z-plan.z)<=OUTER_TURNOUT);
    if(!eyes.length||b-a<80){
      for(let i=cars.length-1;i>=0;i--)if(cars[i].side===side)cars.splice(i,1);
      timers.delete(side);
      continue;
    }
    const clock=timers.get(side)||{next:[.55,1.45],time:0};
    timers.set(side,clock);clock.time+=dt;
    const near=(x,max)=>eyes.some(p=>Math.abs(p.x-x)<=max);
    for(let i=cars.length-1;i>=0;i--){
      const car=cars[i];if(car.side!==side)continue;
      if(stepVacuumCar(car,dt)){if(vacuumCarExpired(car))cars.splice(i,1);continue;}
      if(!near(car.x,OUTER_VIEW)){cars.splice(i,1);continue;}
      if(car.punch?.dynamic){
        const p=car.punch,hit=stepAngryDriver(car,dt,actors,(x,z)=>driverBlocked?.(car,x,z)??false,angryDriverNeighbors(state,car),angryDriverArena(state,car,actors));
        if(hit?.target)issueTrafficRageHit(state,hit.target,hit.yaw,hit.kind);
        if(hit?.done){car.phase='bypass';car.age=0;car.bypass={x:car.x,z:car.z,dir:car.direction,sign:p.sign,laneZ:car.direction>0?plan.far:plan.near};car.escapeRage=hit.escaped;car.punch=null;car.angerTime=0;car.angerTarget=null;car.opponentCooldown=state.clock+12;}
        continue;
      }
      if(car.phase==='bypass'){
        const age=car.age+dt,p=trafficBypassFrame(car.bypass,age);
        const travel=Math.abs(p.x-car.x),laneReturn=Number.isFinite(car.bypass.laneZ);
        const playerInLine=laneReturn&&actors.find(a=>Number.isFinite(a?.x)&&Number.isFinite(a?.z)&&
          Math.abs(a.x-p.x)<2.7&&Math.abs(a.z-p.z)<1.45&&Math.abs(a.z-p.z)<=Math.abs(a.z-car.z));
        const clear=!isBlocked(car,p.x,p.z)&&(!laneReturn||travel<=followingGap(cars,car));
        if(clear&&car.escapeRage&&playerInLine&&!(car.escapeImpactUntil>state.clock)){
          issueTrafficRageHit(state,playerInLine.id,p.yaw);car.escapeImpactUntil=state.clock+6;
        }
        if(clear&&(!playerInLine||car.escapeRage)){car.age=age;car.x=p.x;car.z=p.z;car.yaw=p.yaw;}
        if(car.age>=4.35){car.phase='cruise';car.age=0;car.bypass=null;car.roadSpeed=car.escapeRage?Math.min(car.speed,12):5.5;car.escapeRage=false;}
        continue;
      }
      const reach=car.speed*dt,person=frontBlockingPlayer(car,actors,7),
        rest=person?Math.max(0,person.gap-(car.style==='truck'?3.05:2.72)):Infinity;
      const safeGap=Math.min(rest,followingGap(cars,car));
      const travel=Math.min(reach,safeGap),ahead=car.x+car.direction*travel;
      car.roadSpeed=travel/dt;
      const direct=person&&rest<.33?person:null,queued=!direct&&safeGap<.6?queueAngerTarget(car,cars,actors):null;
      if(direct)roadBlockTick(state,car,dt,direct);else roadBlockTick(state,car,dt,null);
      if(tickAnger(car,dt,direct||queued,state.clock)&&[...cars,...state.cars].filter(c=>c.punch?.dynamic).length<ANGER.groupLimit){
        beginAnger(car,direct||queued,plan,Boolean(queued));continue;
      }
      if(!isBlocked(car,ahead+car.direction*(car.style==='truck'?2.73:2.28),car.z))car.x=ahead;
      if(car.x<=a||car.x>=b)cars.splice(i,1);
    }
    for(const [slot,direction] of [-1,1].entries()){
      if(clock.time<clock.next[slot]||cars.some(c=>c.side===side&&c.direction===direction))continue;
      // Spawn behind the direction of travel, not beside an onlooker or car.
      // At a world end only the safely attainable direction is introduced.
      clock.next[slot]=clock.time+1.05;
      const ordered=[...eyes].sort((u,v)=>direction*(u.x-v.x));
      let spawned=false;
      for(const eye of ordered){
        for(const n of [78,101,58]){
          const x=clamp(eye.x-direction*n,a+1,b-1);
          if(direction*(eye.x-x)<38||
             observers.some(p=>Number.isFinite(p?.x)&&Number.isFinite(p?.z)&&Math.hypot(p.x-x,p.z-plan.z)<48))continue;
          const serial=(state.outerSerial||0)+1,style=serial%3===0?'truck':'sedan';
          const car=laneVehicle(plan,direction,style,x,13.5+random()*2.5);
          const nose=style==='truck'?2.72:2.28;
          if([-nose,0,nose].some(xShift=>isBlocked(car,x+xShift,car.z))||
             cars.some(c=>Math.abs(c.z-car.z)<2.05&&Math.abs(c.x-car.x)<14))continue;
          state.outerSerial=serial;
          cars.push({...car,id:1000000+serial,side,outer:true});
          clock.next[slot]=clock.time+12+random()*6;spawned=true;break;
        }
        if(spawned)break;
      }
    }
  }
}

export function stepHighway(state,plan,delta,random=Math.random,isBlocked=()=>false,actors=[],highBeam=null,day=1,crossingContext={}) {
  const dt=clamp(Number.isFinite(delta)?delta:0,0,1);
  if(!dt)return state;
  state.clock+=dt;expireTrafficRageEvents(state);
  const crossing=plan.crossing,external=Array.isArray(crossingContext?.vehicles)?crossingContext.vehicles:[];
  if(crossing)stepCrossingSignal(state.signal??=newCrossingSignal(),dt,{
    occupied:Boolean(crossingContext?.occupied)||crossingRoadOccupied(crossing,actors),
    vehiclesClear:![...state.cars,...external].some(vehicle=>crossingVehicleOccupies(crossing,vehicle))
  });
  const phase=state.signal?.phase;
  const profile=trafficDayProfile(day), fuelPumps=crossingContext?.fuelPumps;
  if(state.clock>=state.nextEast&&state.cars.length-state.queue.length<MAX_HIGHWAY)
    spawnLane(state,plan,1,random,actors,isBlocked,profile,fuelPumps);
  if(state.clock>=state.nextWest&&state.cars.length-state.queue.length<MAX_HIGHWAY)
    spawnLane(state,plan,-1,random,actors,isBlocked,profile,fuelPumps);
  // Head-to-tail order matters when remaining cars close the gap after boarding a pump.
  const cars=[...state.cars].sort((a,b)=>{
    const ai=queueIndex(state,a),bi=queueIndex(state,b);
    return (ai<0?99:ai)-(bi<0?99:bi)||a.direction-b.direction||a.direction*(b.x-a.x);
  });
  for(const car of cars){
    if(stepVacuumCar(car,dt))continue;
    const q=queueIndex(state,car);
    if(car.phase==='waiting'&&q>=0){
      const goal=queueGoal(plan,q),next=Math.max(goal,car.x-2.65*dt);
      const predecessor=q>0?state.cars.find(other=>other.id===state.queue[q-1]):null;
      const person=frontBlockingPlayer(car,actors,3.55+(car.x-next));
      const roadHold=roadBlockTick(state,car,dt,person);
      tickAnger(car,dt,person,state.clock);
      car.advance=next<car.x&&(!predecessor||next-predecessor.x>=QUEUE_GAP-.08)&&
        !roadHold&&!isBlocked(car,next-2.35,plan.holdZ);
      if(car.advance)car.x=next;
      else car.wait+=dt;
      car.age+=dt;
      if(!isRoadReaction(car)&&!person)tickDriverReaction(state,car,dt,actors,car.advance);
      // Only some ordinary waiting motorists make the older side-window gesture.
      const target=!car.comicShown&&car.id%3!==0&&car.wait>=8?waitingDriverTarget(car,actors):null;
      const scheduled=car.wait>=(car.honks===0?11:car.honks===1?26:QUEUE_MELTDOWN.wait);
      const meltdownEligible=car.id%5===4;
      if(!car.exitIntent&&!person&&!car.advance&&!car.reaction&&car.honks<3&&(scheduled||((car.honks<2||!meltdownEligible)&&target))&&state.clock-state.lastQueueHorn>=4.7&&!state.cars.some(other=>other.reaction?.kind==='queue-exit'&&other.reaction.elapsed<QUEUE_DEPARTURE.contact)){
        car.honks++;state.lastQueueHorn=state.clock;
        const meltdown=car.honks===3&&meltdownEligible&&car.wait>=QUEUE_MELTDOWN.wait;
        startDriverReaction(car,target,car.honks===2,meltdown);
      }
      if(q===0&&Math.abs(car.x-goal)<.08&&!car.flashlightHolding&&(car.exitIntent||car.raged||car.wait>=queuePatience(car.id))){
        car.exitIntent=true;
        if(!roadHold&&!car.reaction&&!car.exitReady&&state.clock-state.lastQueueHorn>=5.2){
          state.lastQueueHorn=state.clock;
          const target=waitingDriverTarget(car,actors);
          car.reaction={kind:'queue-exit',elapsed:0,target,repeat:false};
        }
        const trafficClear=!state.cars.some(other=>other!==car&&Math.abs(other.z-plan.near)<2&&
          other.x>plan.mergeEnd-12&&other.x<car.x+(other.direction<0?67:18));
        if(car.exitReady&&!roadHold&&trafficClear&&!isBlocked(car,plan.mergeEnd,plan.near)){
          car.phase='merging';car.age=0;car.join=false;car.turnX=car.x;
          state.queue.shift();
        }
      }
      continue;
    }
    if(car.phase==='turning'||car.phase==='merging'){
      const person=frontBlockingPlayer(car,actors,3.62);
      const roadHold=roadBlockTick(state,car,dt,person);
      if(!roadHold&&!isBlocked(car,car.x-2.05,car.z))turnTick(car,plan,dt,car.phase==='merging');
      continue;
    }
    if(car.phase==='crash'){
      car.age+=dt;
      const frame=trafficCrashFrame(car.crash,car.age);
      if(frame){car.x=frame.x;car.z=frame.z;car.yaw=frame.yaw;}
      continue;
    }
    if(car.phase==='road-punch'&&car.punch?.dynamic){
      const p=car.punch;
      const hit=stepAngryDriver(car,dt,actors,(x,z)=>crossingContext.driverBlocked?.(car,x,z)??false,angryDriverNeighbors(state,car),angryDriverArena(state,car,actors));
      if(hit?.target)issueTrafficRageHit(state,hit.target,hit.yaw,hit.kind);
      if(hit?.done){
        car.bypass={x:car.x,z:car.z,dir:car.direction,sign:p.sign,laneZ:car.direction>0?plan.far:plan.near};
        car.phase='bypass';car.age=0;car.punch=null;car.reaction=null;
        car.blockTime=0;car.angerTime=0;car.angerTarget=null;car.roadBlocked=false;car.join=false;
        car.opponentCooldown=state.clock+12;car.escapeRage=hit.escaped;
      }
      continue;
    }
    if(car.phase==='road-punch'){
      const prior=car.age;
      car.age+=dt;
      const r=car.punch;
      if(prior<TRAFFIC_PUNCH.hit&&car.age>=TRAFFIC_PUNCH.hit){
        const target=actors.find(a=>a.id===r.target);
        if(target&&Math.hypot(target.x-r.toX,target.z-r.toZ)<2.25)
          issueTrafficRageHit(state,r.target,trafficPunchFrame(r,TRAFFIC_PUNCH.hit)?.yaw);
      }
      if(car.age>=TRAFFIC_PUNCH.done){
        car.bypass={x:car.x,z:car.z,dir:car.direction,sign:r.sign};
        car.phase='bypass';car.age=0;car.punch=null;car.reaction=null;
        car.blockTime=0;car.roadBlocked=false;car.join=false;car.opponentCooldown=state.clock+7;
      }
      continue;
    }
    if(car.phase==='bypass'){
      // A scripted pull-around is still a road user: pause its trajectory at
      // a signal instead of snapping it back into the lane mid-animation.
      const signalGap=crossingStopGap(crossing,phase==='amber'?'red':phase,{...car,z:car.bypass.z});
      const age=car.age+dt, p=trafficBypassFrame(car.bypass,age);
      if(Math.abs(p.x-car.x)>signalGap)continue;
      const playerInLine=actors.some(a=>Number.isFinite(a?.x)&&Number.isFinite(a?.z)&&
        Math.abs(a.x-p.x)<2.7&&Math.abs(a.z-p.z)<1.45&&Math.abs(a.z-p.z)<=Math.abs(a.z-car.z));
      const laneReturn=Number.isFinite(car.bypass.laneZ);
      const laneClear=!laneReturn||Math.abs(p.x-car.x)<=Math.min(followingGap(state.cars,car),followingGap(external,car));
      const bypassClear=laneClear&&!isBlocked(car,p.x,p.z)&&!queryLaneAhead(state,car,p.x);
      if(bypassClear&&car.escapeRage&&playerInLine&&!(car.escapeImpactUntil>state.clock)){
        const victim=actors.find(a=>Math.abs(a.x-p.x)<2.7&&Math.abs(a.z-p.z)<1.45);
        if(victim){issueTrafficRageHit(state,victim.id,p.yaw);car.escapeImpactUntil=state.clock+6;}
      }
      if((!playerInLine||car.escapeRage)&&bypassClear){
        car.age=age;car.x=p.x;car.z=p.z;car.yaw=p.yaw;
      }
      if(car.age>=4.35){car.phase='cruise';car.age=0;car.bypass=null;car.roadSpeed=car.escapeRage?Math.min(car.speed,12):5.5;car.escapeRage=false;}
      continue;
    }
    const buffer=trafficFrontBuffer(car);
    if(phase==='amber'&&car.amberSequence!==state.signal.sequence){
      car.amberSequence=state.signal.sequence;
      car.amberCommitted=!Number.isFinite(crossingStopGap(crossing,phase,car));
    }
    const signalGap=crossingStopGap(crossing,phase!=='amber'?phase:car.amberCommitted?'green':'red',car);
    const laneGap=followingGap(state.cars,car);
    const vehicleGap=Math.min(laneGap,followingGap(external,car),signalGap);
    const sight=trafficSensingRange(car,dt);
    const observed=frontBlockingPlayer(car,actors,sight);
    // Do not trigger the older anger/crash scene through a stopped lead car or
    // at pedestrians protected by a signal. Actual green-light blockers still count.
    const person=observed&&observed.gap<vehicleGap+trafficFrontBuffer(car)&&
      !(phase!=='green'&&phase!=='amber'&&crossingRoadOccupied(crossing,[observed]))?observed:null;
    const motion=capMotion(car,trafficBrakeMotion(car,person,dt),vehicleGap,dt);
    const speed=car.roadSpeed??car.speed;
    if(person){
      car.brakeCleared=0;
      if(!car.brakeEncounter){
        car.brakeEncounter=true;
        if(speed>=TRAFFIC_BRAKE.fast){
          state.skid={id:++state.sequence,x:car.x,z:car.z};
          const draw=random();
          car.punchCandidate=draw>=TRAFFIC_BRAKE.coin&&draw<TRAFFIC_BRAKE.coin+(1-TRAFFIC_BRAKE.coin)*TRAFFIC_PUNCH.chance;
          if(draw<TRAFFIC_BRAKE.coin){
            car.crash=trafficCrashTrajectory(car,person,plan);
            car.phase='crash';car.age=0;car.reaction=null;car.join=false;
            car.roadSpeed=0;car.skid=0;continue;
          }
        }
      }
    }else if(car.brakeEncounter){
      car.brakeCleared=(car.brakeCleared||0)+dt;
      if(car.brakeCleared>=TRAFFIC_BRAKE.clear){car.brakeEncounter=false;car.punchCandidate=false;}
    }
    car.skid=motion.skid;
    car.brakeAge=car.skid>.05?(car.brakeAge||0)+dt:0;
    const stopped=person&&(person.gap<=buffer+.32||motion.speed<.84);
    const direct=stopped&&person.gap<6.7?person:null;
    const queued=!direct&&vehicleGap<2&&motion.speed<.7?queueAngerTarget(car,cars,actors):null;
    const angry=tickAnger(car,dt,direct||queued,state.clock);
    if(angry&&motion.speed<.7&&[...state.cars,...state.outerCars].filter(c=>c.punch?.dynamic).length<ANGER.groupLimit){
      beginAnger(car,direct||queued,plan,Boolean(queued));continue;
    }
    const wasRoadReaction=isRoadReaction(car);
    if(!stopped)tickHeadlightGlare(car,highBeam,dt,state.clock);
    const roadHold=roadBlockTick(state,car,dt,stopped?person:null);
    const safeTravel=roadHold&&(!person||speed<.19)?0:motion.travel;
    const proposed=car.x+car.direction*safeTravel;
    if(isBlocked(car,proposed+car.direction*2.3,car.z)){
      car.roadSpeed=0;continue;
    }
    car.roadSpeed=safeTravel<.0001?0:motion.speed;
    if(wasRoadReaction&&car.raged)car.join=false;
    if(car.join&&car.direction===-1){
      const place=state.queue.length, goal=queueGoal(plan,place), pull=plan.pullStart+QUEUE_GAP*place;
      if(car.x>=pull&&proposed<=pull){
        if(place<fuelQueueCapacity(profile,fuelPumps)&&state.queue.every(id=>{
          const other=state.cars.find(existing=>existing.id===id);
          return other&&other.phase!=='turning'&&other.x<=goal-QUEUE_GAP+.1;
        })){
          car.x=pull;car.turnX=pull;car.queueX=goal;
          state.queue.push(car.id);car.phase='turning';car.age=0;
          if(car.resumeLine&&state.resumeDemand>0)state.resumeDemand--;
          continue;
        }
        car.join=false;
      }else if(car.x<pull){car.join=false;}
    }
    car.x=proposed;
  }
  state.cars=state.cars.filter(car=>car.phase.startsWith('vacuum-')?!vacuumCarExpired(car):car.phase==='crash'?car.age<TRAFFIC_CRASH.gone:car.x>coreWest(plan)&&car.x<coreEast(plan));
  const observers=Array.isArray(crossingContext.observers)?crossingContext.observers:actors;
  stepOuterHighway(state,plan,dt,random,isBlocked,actors,observers,crossingContext.driverBlocked);
  updateAngerArenaCues(state);
  return state;
}
export function waitingHighwayDriver(state,plan){
  return state.cars.find(car=>car.id===state.queue[0]&&car.phase==='waiting'&&!car.roadBlocked&&!car.raged&&!car.exitIntent&&!car.flashlightHolding&&
    (!plan||Math.abs(car.x-plan.pullEnd)<.065))||null;
}
export function claimHighwayDriver(state,plan){
  const driver=waitingHighwayDriver(state,plan);
  if(driver){state.cars=state.cars.filter(car=>car!==driver);state.queue.shift();}
  return driver;
}
const trafficRageWire=(e,state)=>({id:e.id,target:e.target,yaw:e.yaw,kind:e.kind,
  remaining:Math.max(1,Math.round((e.until-state.clock)*1000))});
function currentTrafficRageHits(state){
  return [...(state.rageHits?.values()||[])].filter(e=>e.until>state.clock)
    .sort((a,b)=>a.id-b.id).map(e=>trafficRageWire(e,state));
}
function currentTrafficRageHit(state){
  const e=state.rageHit;
  return e?.until>state.clock?trafficRageWire(e,state):null;
}
export function highwaySnapshot(state){
  return {cars:[...state.cars,...(state.outerCars||[])].map(({id,phase,age,x,z,yaw,style,outer,appearance,advance,reaction,skid,brakeAge,crash,punch,angerTime,angerLimit,wait,flashlightMeter,vacuum})=>({id,phase,age,x,z,yaw,style,meter:phase==='waiting'&&style==='visitor'?(Number.isFinite(flashlightMeter)?Math.max(.02,Math.min(1,flashlightMeter)):0):Math.max(angerTime?angerMeter({id,angerTime,angerLimit}):0,phase==='waiting'?Math.round(100*Math.min(1,(wait||0)/queuePatience(id)))/100:0),...(outer?{outer:true}:{}),appearance,advance,skid,brakeAge,vacuum:vacuum?{...vacuum}:null,crash:crash?{...crash}:null,punch:punch?{...punch}:null,
      reaction:reaction?{...reaction,target:reaction.target?{...reaction.target}:null}:null})),
    crossing:crossingFrame(state.signal),queueCount:state.queue.length,horn:state.horn,shout:state.shout,skid:state.skid,rageHit:currentTrafficRageHit(state),rageHits:currentTrafficRageHits(state)};
}

export function buildRoadExtension(THREE,root,model,plan){
  const group=new THREE.Group();group.name='RED MESA highway extension';root.add(group);
  const pose=new THREE.Object3D(),local=new THREE.Matrix4(),inverse=new THREE.Matrix4();
  const chunks=spatialBatches(plan.tiles.map(x=>({x,z:plan.z})),Math.max(32,plan.length*4));
  const matrix=new THREE.Matrix4();
  const add=(geometry,material,sourceMatrix,authored)=>{
    for(const rows of chunks){
      const batch=new THREE.InstancedMesh(geometry,material,rows.length);
      batch.name='Repeated highway asphalt';batch.receiveShadow=true;
      for(const [i,{x}] of rows.entries()){
        pose.position.set(x,plan.y-(authored?0:.03),plan.z);
        pose.rotation.set(0,authored?plan.yaw:0,0);
        if(authored)pose.scale.copy(model.scale);else pose.scale.setScalar(1);
        pose.updateMatrix();
        batch.setMatrixAt(i,authored?matrix.multiplyMatrices(pose.matrix,sourceMatrix):pose.matrix);
      }
      batch.instanceMatrix.needsUpdate=true;batch.computeBoundingSphere();group.add(batch);
    }
  };
  if(model){
    model.updateWorldMatrix(true,true);
    inverse.copy(model.matrixWorld).invert();
    model.traverse(mesh=>{
      if(!mesh.isMesh||mesh.isSkinnedMesh)return;
      local.multiplyMatrices(inverse,mesh.matrixWorld);
      add(mesh.geometry,mesh.material,local,true);
    });
  }else add(new THREE.BoxGeometry(plan.length,.06,plan.width),
    new THREE.MeshStandardMaterial({color:0x424349,roughness:1}),null,false);
  return group;
}

function playMeltdown(audio,start,volume){
  const thump=audio.createOscillator(),thumpGain=audio.createGain();
  thump.type='sine';thump.frequency.setValueAtTime(182,start);
  thump.frequency.exponentialRampToValueAtTime(56,start+.104);
  thumpGain.gain.setValueAtTime(volume*.52,start);
  thumpGain.gain.exponentialRampToValueAtTime(.0001,start+.13);
  thump.connect(thumpGain);thumpGain.connect(gameAudioDestination(audio));
  thump.start(start);thump.stop(start+.14);
  thump.onended=()=>{thump.disconnect();thumpGain.disconnect();};
}

function playHorn(audio,listener,event){
  if(!audio||audio.state!=='running')return;
  const distance=listener?Math.hypot(listener.x-event.x,listener.z-event.z):12;
  if(distance>52)return;
  const t=audio.currentTime,volume=.105/(1+Math.pow(distance/13,2));
  const meltdown=event.kind==='meltdown';
  if(meltdown)playMeltdown(audio,t,volume);
  for(const dt of event.repeat&&!meltdown?[0,.39]:[0]){
    for(const hz of [337,451]){
      const osc=audio.createOscillator(),gain=audio.createGain(),start=t+dt;
      osc.type='triangle';osc.frequency.value=hz;
      gain.gain.setValueAtTime(0,start);
      gain.gain.linearRampToValueAtTime(volume,start+.035);
      gain.gain.setValueAtTime(volume,start+.18);
      gain.gain.exponentialRampToValueAtTime(.0001,start+.29);
      osc.connect(gain);gain.connect(gameAudioDestination(audio));
      osc.start(start);osc.stop(start+(meltdown?.18:.30));
      osc.onended=()=>{osc.disconnect();gain.disconnect();};
    }
  }
}

const TRAFFIC_VOICE_RANGE=24;
const rantBytes=new Map();
const rantAudioBuffers=new WeakMap();
function warmRant(key){
  const bank=Object.hasOwn(COMIC_DRIVER_CLIPS,key)?'comic-driver-v1':key;
  if(trafficDriverLine(key)&&!rantBytes.has(bank)&&typeof fetch==='function'){
    const url=new URL('./assets/police-open/traffic-voices/'+bank+'.mp3',import.meta.url);
    rantBytes.set(bank,fetch(url).then(r=>r.ok?r.arrayBuffer():null).catch(()=>null));
  }
  return rantBytes.get(bank);
}
function warmTrafficAudio(){
  for(const [context,lines] of Object.entries(DRIVER_LINES))
    for(let i=1;i<=lines.length;i++)warmRant(context+'-'+i);
  warmRant('blocked-4');warmRant('road-m');warmRant('road-f');
}
function playRant(audio,listener,event,activeVoices,offset=0){
  if(!audio||audio.state!=='running'||!npcVoiceEnabled()||!trafficDriverLine(event.key))return;
  const distance=listener?Math.hypot(listener.x-event.x,listener.z-event.z):12;
  if(distance>TRAFFIC_VOICE_RANGE)return;
  const bytes=warmRant(event.key);
  if(!bytes)return;
  if(!rantAudioBuffers.has(audio))rantAudioBuffers.set(audio,new Map());
  const cache=rantAudioBuffers.get(audio);
  const clip=Object.hasOwn(COMIC_DRIVER_CLIPS,event.key)?COMIC_DRIVER_CLIPS[event.key]:null;
  const bank=clip?'comic-driver-v1':event.key;
  if(!cache.has(bank))cache.set(bank,bytes.then(data=>data?audio.decodeAudioData(data.slice(0)):null).catch(()=>null));
  const start=audio.currentTime,epoch=activeVoices.epoch;
  void cache.get(bank).then(buffer=>{
    if(epoch!==activeVoices.epoch||!buffer||audio.state!=='running'||!npcVoiceEnabled()||audio.currentTime-start>.75)return;
    const player=audio.createBufferSource(),gain=audio.createGain();
    player.buffer=buffer;
    gain.gain.value=.46/(1+(distance/10)**2);
    player.connect(gain);gain.connect(gameAudioDestination(audio));
    const elapsed=Math.max(0,Math.min(2.75,offset))+Math.max(0,audio.currentTime-start);
    const duration=clip?.duration??buffer.duration,clipAt=clip?.at??0;
    const left=Math.min(duration-elapsed,buffer.duration-clipAt-elapsed);
    if(left<=0){player.disconnect();gain.disconnect();return;}
    const timing={player,ctx:audio,buffer,start:audio.currentTime,offset:elapsed,clipAt,duration,text:trafficDriverLine(event.key),anger:.75};
    activeVoices.set(event.id,timing);
    const dispose=()=>{
      if(activeVoices.get(event.id)===timing)activeVoices.delete(event.id);
      player.disconnect();gain.disconnect();
    };
    player.onended=dispose;
    try{player.start(timing.start,clipAt+elapsed,left);}catch{dispose();}
  });
}
export function activeQueueDepartureVoice(packet){
  return (Array.isArray(packet?.cars)?packet.cars:[]).filter(c=>{const r=c?.reaction;return r?.kind==='queue-exit'&&
    r.voiceId>0&&trafficDriverLine(r.lineKey)&&r.elapsed>=QUEUE_DEPARTURE.yell&&r.elapsed<2.65;})
    .map(c=>({id:c.reaction.voiceId,x:c.x,z:c.z,key:c.reaction.lineKey,offset:c.reaction.elapsed-QUEUE_DEPARTURE.yell}))
    .sort((a,b)=>b.id-a.id)[0]??null;
}
export function trafficSpeechOffset(reaction){
  if(!reaction?.lineKey||!Number.isFinite(reaction.elapsed))return -1;
  const start=reaction.kind==='queue-exit'?QUEUE_DEPARTURE.yell:reaction.kind==='meltdown'?QUEUE_MELTDOWN.yell:
    reaction.kind==='road-rage'?ROAD_RAGE.shout:Infinity;
  return reaction.elapsed-start;
}
function currentTrafficVoice(car){
  const r=car?.reaction,offset=trafficSpeechOffset(r);
  if(!r||!r.voiceId||offset<0||offset>=trafficSpeechDuration(r.lineKey))return null;
  return {id:r.voiceId,x:car.x,z:car.z,key:r.lineKey,offset};
}
function createRageCaption(T,text){
  if(typeof document==='undefined')return null;
  const canvas=document.createElement('canvas');
  canvas.width=540;canvas.height=100;
  const ctx=canvas.getContext('2d');
  if(!ctx)return null;
  ctx.fillStyle='rgba(20,13,10,.92)';ctx.fillRect(10,10,520,68);
  ctx.strokeStyle='#e9b675';ctx.lineWidth=3;ctx.strokeRect(10,10,520,68);
  ctx.fillStyle='#ffdeb0';ctx.textAlign='center';ctx.textBaseline='middle';
  ctx.font='bold 32px sans-serif';
  if(ctx.measureText(text).width>490){
    const words=text.split(' '),mid=Math.ceil(words.length/2);
    ctx.font='bold 26px sans-serif';
    ctx.fillText(words.slice(0,mid).join(' '),270,30,484);
    ctx.fillText(words.slice(mid).join(' '),270,59,484);
  }else ctx.fillText(text,270,45,490);
  ctx.beginPath();ctx.moveTo(251,77);ctx.lineTo(285,77);ctx.lineTo(271,90);ctx.closePath();ctx.fill();
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace;
  return new T.SpriteMaterial({map,transparent:true,depthWrite:false,toneMapped:false});
}
// Deterministic lane roles + shared host positions. Customer cars keep their
// seated rig; ordinary models stay light and only display a driver on reaction.
export function createStationTraffic({THREE,root,models,plan,collisionBoxes,
    makeVisitor,makeRoadDriver,makeCrashDriver,setCrashDriverAnimation,getAudioContext=()=>null,getListener=()=>null,isBlocked=()=>false}) {
  const state=newHighwayState(), pool=new Map(), slots=new Map();
  let currentActors=[];
  const signals=createStationCrossingView({THREE,root,plan:plan.crossing});
  signals.update(state.signal);
  let data=highwaySnapshot(state),remote=false,remoteInitialized=false,lastHorn=0,lastShout=0,audioWarmed=false;
  const rageCaptions=new Map(),activeVoices=new Map();
  activeVoices.epoch=0;
  let wasVoiceEnabled=npcVoiceEnabled();
  function stopDriverSpeech(){
    activeVoices.epoch++;
    for(const {player} of activeVoices.values()){try{player.stop();}catch{}}
    activeVoices.clear();
  }
  const incident=createTrafficIncidentView({THREE,root,plan,getAudioContext,getListener,npcVoiceEnabled,
    makeCrashDriver,setCrashDriverAnimation,captionMaterial:text=>{
      if(!rageCaptions.has(text))rageCaptions.set(text,createRageCaption(THREE,text));
      return rageCaptions.get(text);
    }});
  const waitingVisitors=[];
  const lampGeo=new THREE.BoxGeometry(.27,.105,.036);
  const lampFront=new THREE.MeshBasicMaterial({color:0xffe6ad});
  const lampRear=new THREE.MeshBasicMaterial({color:0xfe5340});
  function addRoadLamps(object,style){
    object.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(object);
    if(bounds.isEmpty())return;
    const width=bounds.max.x-bounds.min.x,mid=(bounds.max.x+bounds.min.x)*.5;
    if(!(width>1&&width<4))return;
    for(const dir of [-1,1]){
      const z=(dir>0?bounds.max.z:bounds.min.z)+dir*.012;
      for(const side of [-1,1]){
        const mesh=new THREE.Mesh(lampGeo,dir>0?lampFront:lampRear);
        mesh.name=dir>0?'Traffic headlamp':'Traffic tail lamp';
        mesh.position.set(mid+width*.30*side,bounds.min.y+(style==='truck'?.73:.63),z);
        object.add(mesh);
      }
    }
  }
  const angleBlend=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
  function take(style){
    const available=pool.get(style);
    if(available?.length)return available.pop();
    let object,vis;
    if(style==='visitor'){
      // Pool models for moving prospects and the off-road FIFO.
      vis=makeVisitor?.();object=vis?.root;
    }
    if(!object){
      object=(style==='truck'?models.get('pickup-truck')||models.get('passenger-car'):models.get('passenger-car'))?.scene.clone(true);
    }
    if(!object){
      object=new THREE.Mesh(new THREE.BoxGeometry(1.85,1.1,4.3),
        new THREE.MeshStandardMaterial({color:0x57786f,roughness:.74}));
      const wrapper=new THREE.Group();object.position.y=.61;wrapper.add(object);object=wrapper;
    }
    if(!vis){
      const truck=style==='truck'&&!!models.get('pickup-truck');
      prepareRoadCabin(THREE,object,truck);
      addRoadLamps(object,style);
      const front=object.children.find(o=>o.name==='Traffic headlamp')?.position.z;
      const rear=-object.children.find(o=>o.name==='Traffic tail lamp')?.position.z;
      registerMotor(object,truck?'truck':'sedan',{front,rear});
    }else registerMotor(object,'visitor');
    object.name='Highway traffic '+style;
    root.add(object);
    return {object,vis,wheelRig:vis?null:buildRouteWheelRig(THREE,object,style==='truck'?.40:.33),
      wheelMotion:vis?null:createRouteWheelMotion(style==='truck'?3.77:2.75),driver:null,caption:null,collider:{x:0,z:0,halfX:2.2,halfZ:.97},lastPhase:null};
  }
  function uncollide(entry){
    const idx=collisionBoxes.indexOf(entry.collider);
    if(idx>=0)collisionBoxes.splice(idx,1);
  }
  function recycle(style,entry){
    entry.object.visible=false;entry.roadRig?.dispose();entry.lastAngerFaceTick=-1;if(entry.angerBadge)entry.angerBadge.sprite.visible=false;uncollide(entry);entry.lastPhase=null;entry.lastGesture=false;entry.lastAngerFaceActive=false;entry.lastDriverSeated=true;entry.returnedDriver=false;entry.vis?.setDriverSeated?.(true);
    entry.object.rotation.set(0,0,0);entry.object.position.y=0;if(entry.vacuumStains)entry.vacuumStains.visible=false;incident.hide(entry);
    const available=pool.get(style)||[];available.push(entry);pool.set(style,available);
  }
  function playNewHorn(honk){
    if(!honk||honk.id<=lastHorn)return;
    lastHorn=honk.id;
    playHorn(getAudioContext(),getListener(),honk);
  }
  function playNewShout(event){
    if(!event||event.id<=lastShout)return;
    lastShout=event.id;
    const cue=data.cars.map(currentTrafficVoice).find(c=>c?.id===event.id);
    playRant(getAudioContext(),getListener(),event,activeVoices,cue?.offset||0);
  }
  function drawRoadRage(entry,target,frame,seated){
    const rage=target.reaction?.kind==='road-rage';
    const listener=getListener();
    const nearby=listener&&Math.hypot(target.x-listener.x,target.z-listener.z)<25;
    const amount=Math.max(Number(frame.rage)||0,Number(target.meter)||0);
    if(!seated&&target.phase==='road-punch')entry.returnedDriver=true;
    const restored=target.phase==='bypass'||entry.returnedDriver;
    const gesture=seated&&nearby&&(rage||target.reaction?.kind==='road-warning'||amount>.015||restored||target.phase==='road-punch'||target.phase==='crash');
    if(entry.driver){
      if(entry.driver.visible&&!gesture){entry.roadRig?.dispose();entry.lastAngerFaceTick=-1;}
      entry.driver.visible=gesture;
    }
    const {object,vis}=entry;
    if(gesture&&!vis){
      const appearance=target.appearance||target.id;
      if(entry.driver&&entry.driverAppearance!==appearance){
        if(entry.roadRig)entry.roadRig.dispose();
        else entry.driver.traverse(mesh=>{if(mesh.isMesh){mesh.geometry.dispose();mesh.material.dispose();}});
        entry.roadRig=null;entry.lastAngerFaceTick=-1;
        object.remove(entry.driver);entry.driver=null;
      }
      if(!entry.driver){
        const body=entry.driver=new THREE.Group();
        entry.driverAppearance=appearance;
        body.name='Animated through-traffic driver';
        object.add(body);
      }
      const body=entry.driver;
      if(!entry.roadRig){
        const roadDriver=makeRoadDriver?.(appearance);
        if(roadDriver){
          body.traverse(mesh=>{if(mesh.isMesh){mesh.geometry.dispose();mesh.material.dispose();}});
          body.clear();body.add(roadDriver.rig);entry.roadRig=roadDriver;
        }else if(!body.children.length){
          // Small fallback until the station character meshes load.
          const cloth=new THREE.MeshStandardMaterial({color:0x79513e,roughness:.91});
          const skin=new THREE.MeshStandardMaterial({color:0xb98159,roughness:.89});
          const piece=(geometry,material,x,y,z)=>{
            const m=new THREE.Mesh(geometry,material);m.position.set(x,y,z);body.add(m);return m;
          };
          piece(new THREE.BoxGeometry(.28,.30,.22),cloth,0,-.14,0);
          piece(new THREE.IcosahedronGeometry(.145,0),skin,0,.07,0);
          body.userData.arm=piece(new THREE.BoxGeometry(.079,.27,.076),cloth,-.18,-.04,.06);
          body.userData.mouth=piece(new THREE.SphereGeometry(1,8,6),
            new THREE.MeshBasicMaterial({color:0x2c171c}),0,.03,.135);
          body.userData.mouth.visible=false;
        }
      }
      const time=frame.elapsed??performance.now()/1000;
      body.visible=true;
      body.position.set(-.57-.10*amount,target.style==='truck'?1.37:1.16,.25);
      body.rotation.set(.08*Math.sin(time*17)*amount-.18*(frame.recoil||0),-.74*amount+.19*(frame.doubleTake||0),.16*amount+.13*(frame.appeal||0));
      if(entry.roadRig){
        body.rotation.y+=(frame.look||0)*-.18;
        const eyes=frame.target&&{x:frame.target.x,y:1.58,z:frame.target.z};
        const face=driverAngerFace(amount,'wait',time,frame.speech);
        const faceTick=Math.floor(performance.now()/1000*15);
        if(entry.lastAngerFaceTick!==faceTick){
          entry.lastAngerFaceTick=faceTick;
          entry.roadRig.apply({...face,role:appearance%2,look:eyes});
        }
      }else{
        body.userData.arm?.rotation.set(-.52*(frame.hornArm||0),0,-1.58*(frame.flip||0));
        const mouth=body.userData.mouth,level=frame.speech?.speechLevel||driverAngerFace(amount,'wait',time).speechLevel;
        if(mouth){mouth.visible=level>.075;mouth.scale.set(.021+.010*level,.010+.028*level,.006);}
      }
    }
    if(entry.caption)entry.caption.visible=false;
    if(!seated)return;
    const lineKey=target.reaction?.lineKey,text=trafficDriverLine(lineKey);
    if(text&&frame.captionCue){
      const listener=getListener();
      const distance=listener?Math.hypot(target.x-listener.x,target.z-listener.z):Infinity;
      if(distance>TRAFFIC_VOICE_RANGE)return;
      if(!rageCaptions.has(lineKey))rageCaptions.set(lineKey,createRageCaption(THREE,text));
      const material=rageCaptions.get(lineKey);
      if(!material)return;
      if(!entry.caption){
        entry.caption=new THREE.Sprite(material);
        entry.caption.name='Angry driver dialogue';
        entry.caption.position.set(-.48,2.28,0);
        object.add(entry.caption);
      }
      entry.caption.material=material;
      const bob=1+.035*Math.sin(frame.elapsed*21)*(frame.rage||0);
      const size=bob*Math.min(1,Math.max(.35,distance/6));
      entry.caption.scale.set(2.78*size,.52*size,1);
      entry.caption.visible=true;
    }
  }
  function drawAngerBadge(entry,target){
    const listener=getListener(),value=Number(target.meter)||0;
    const active=target.punch?.dynamic&&['exit','cheer','chase','strike'].includes(target.punch.stage);
    const visible=(active||value>.005)&&listener&&Math.hypot(target.x-listener.x,target.z-listener.z)<42;
    if(!visible){if(entry.angerBadge)entry.angerBadge.sprite.visible=false;return;}
    // One tiny texture per pooled car; update on quantized progress, not each frame.
    if(!entry.angerBadge){
      const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
      const ctx=canvas.getContext('2d');if(!ctx)return;
      const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
      const sprite=new THREE.Sprite(new THREE.SpriteMaterial({map,transparent:true,depthWrite:false,toneMapped:false}));
      sprite.name='Driver patience ring';entry.object.add(sprite);
      entry.angerBadge={sprite,ctx,map,last:''};
    }
    const {sprite,ctx,map}=entry.angerBadge;
    const time=performance.now()/1000+target.id*.173,pulse=Math.sin(time*(active?12:6));
    const distance=Math.hypot(target.x-listener.x,target.z-listener.z);
    const hz=distance<18?15:distance<30?9:5;
    const percent=active?1:Math.round(value*36)/36,key=percent+':'+Math.floor(time*hz);
    if(key!==entry.angerBadge.last){paintAngerMeter(ctx,percent,active?'attack':'wait',time);map.needsUpdate=true;entry.angerBadge.last=key;}
    sprite.position.set(0,(target.style==='truck'?2.5:2.2)+.06*pulse,0);
    const size=.78+(active?.09*pulse:.035*pulse);sprite.scale.set(size,size,1);sprite.visible=true;
  }
  function visual(dt=0){
    incident.beforePose();
    const voiceEnabled=npcVoiceEnabled();
    if(!voiceEnabled&&wasVoiceEnabled)stopDriverSpeech();
    wasVoiceEnabled=voiceEnabled;
    const seen=new Set();
    waitingVisitors.length=0;
    for(const target of data.cars){
      seen.add(target.id);
      let entry=slots.get(target.id);
      const newSlot=!entry;
      if(newSlot){entry=take(target.style);slots.set(target.id,entry);entry.style=target.style;}
      const {object,vis,collider}=entry;
      const waiting=target.phase==='waiting';
      // Snap newly spawned cars and pocket stops; interpolate normal guest
      // lane motion between the host's lower-frequency snapshots.
      const t=remote&&!newSlot&&(!waiting||target.advance)?Math.min(1,Math.max(.10,dt*13)):1;
      object.position.x+=(target.x-object.position.x)*t;
      object.position.z+=(target.z-object.position.z)*t;
      const slide=Math.min(1,Math.max(0,Number(target.skid)||0)),slideAge=Number(target.brakeAge)||0;
      const pose=incident.update(entry,target,dt,remote);
      const seated=!target.phase.startsWith('vacuum-')&&entry.incident?.driverSeated!==false;
      vis?.setDriverSeated?.(seated);
      if(pose){
        object.position.set(pose.x,pose.lift,pose.z);
        object.rotation.set(0,pose.yaw,pose.roll,'YXZ');
      }else{
        object.position.y=0;
        object.rotation.set(slide*.025,angleBlend(object.rotation.y,target.yaw+Math.sin(slideAge*16)*slide*.093,t),
          Math.sin(slideAge*16+1)*slide*.031,'YXZ');
      }
      if(target.phase==='vacuum-wreck'&&target.vacuum){
        const vf=vacuumVehicleFrame(target.vacuum,target.age);object.position.y=vf.lift;object.rotation.set(vf.pitch,vf.yaw,vf.roll,'YXZ');
        if(!entry.vacuumStains){entry.vacuumStains=makeVacuumStains(THREE,object);object.add(entry.vacuumStains);}entry.vacuumStains.visible=true;
      }else if(entry.vacuumStains)entry.vacuumStains.visible=false;
      if(vis)vis.updateWheels(dt,newSlot);
      else entry.wheelRig.apply(entry.wheelMotion.sample(object.position.x,object.position.z,object.rotation.y,dt,newSlot));
      const viewer=target.outer?getListener():null;
      object.visible=!target.outer||!viewer||Math.hypot(target.x-viewer.x,target.z-viewer.z)<=145;
      const roadGesture=target.reaction?.kind==='road-warning'||target.reaction?.kind==='road-rage';
      const frame=queueDriverFrame(target.reaction);
      const key=target.reaction?.lineKey;
      frame.captionCue=recordedDriverFace(key,trafficDriverLine(key),trafficSpeechOffset(target.reaction));
      const nearActor=getListener();
      const angerFaceActive=vis&&Number(target.meter)>.015&&target.phase!=='road-punch'&&nearActor&&Math.hypot(target.x-nearActor.x,target.z-nearActor.z)<25;
      const voice=voiceEnabled&&activeVoices.get(target.reaction?.voiceId);
      frame.speech=voice?recordedNpcSpeechFrame(voice):null;
      if(vis&&(angerFaceActive||waiting||roadGesture)){
        const amount=Math.max(Number(frame.rage)||0,Number(target.meter)||0);
        if(amount>.015){
          const t=frame.elapsed??performance.now()/1000;
          const face=driverAngerFace(amount,'wait',t,frame.speech);
          frame.rage=face.anger;frame.speech=face;
        }
      }
      if(vis&&(waiting||roadGesture||angerFaceActive||entry.lastAngerFaceActive||entry.lastGesture||entry.lastPhase!==target.phase||entry.lastDriverSeated!==seated)){
        const appearance=target.appearance||target.id;
        vis.update(waiting||roadGesture||angerFaceActive,appearance,waiting?target.age+1:roadGesture?frame.elapsed:angerFaceActive?performance.now()/1000:0,
          Boolean(frame.speech),(appearance-1)%4,frame);
      }
      drawRoadRage(entry,target,frame,seated);
      entry.lastDriverSeated=seated;
      drawAngerBadge(entry,target);
      entry.lastGesture=roadGesture;entry.lastAngerFaceActive=Boolean(angerFaceActive);
      entry.lastPhase=target.phase;
      collider.x=object.position.x;collider.z=object.position.z;
      const hw=target.style==='truck'?2.69:2.23,hd=target.style==='truck'?1.05:.96;
      const c=Math.abs(Math.cos(object.rotation.y)),s=Math.abs(Math.sin(object.rotation.y));
      collider.halfX=c*hd+s*hw;collider.halfZ=c*hw+s*hd;
      if(!['crash','bypass'].includes(target.phase)&&(target.phase!=='vacuum-wreck'||target.age>=1.5)&&(waiting||target.outer||Math.abs(target.x-plan.approach)<78)){
        if(!collisionBoxes.includes(collider))collisionBoxes.push(collider);
      }else uncollide(entry);
      if(waiting&&target.style==='visitor')waitingVisitors.push({object,collider,target,vis});
    }
    for(const [id,entry] of slots){
      if(seen.has(id))continue;
      slots.delete(id);recycle(entry.style,entry);
    }
  }
  return {
    tick(dt,actors,highBeam,day,crossingContext){
      currentActors=Array.isArray(actors)?actors:[];
      if(!audioWarmed&&npcVoiceEnabled()){warmTrafficAudio();audioWarmed=true;}
      if(remote){lastHorn=state.sequence;lastShout=state.sequence;state.signal=crossingFrame(data.crossing);remote=false;}
      const driverBlocked=(car,x,z)=>collisionBoxes.some(b=>b!==slots.get(car.id)?.collider&&
        (b.y1??3)>1.1&&(b.y0??0)<1.65&&Math.abs(x-b.x)<b.halfX+.15&&Math.abs(z-b.z)<b.halfZ+.15);
      stepHighway(state,plan,dt,Math.random,isBlocked,currentActors,highBeam,day,{...crossingContext,driverBlocked});
      data=highwaySnapshot(state);signals.update(data.crossing);playNewHorn(data.horn);playNewShout(data.shout);incident.acknowledgeSkid(data.skid,false);visual();
    },
    checkpoint(unpaid){return trafficCheckpoint(state,unpaid);},
    restore(checkpoint,day,actors,fuelPumps){
      if(remote)return false;
      stopDriverSpeech();
      restoreHighway(state,plan,checkpoint,day,actors,isBlocked,Math.random,fuelPumps);
      data=highwaySnapshot(state);visual();return true;
    },
    sync(packet){
      if(!Array.isArray(packet?.cars))return;
      if(!audioWarmed&&npcVoiceEnabled()){warmTrafficAudio();audioWarmed=true;}
      remote=true;data=packet;signals.update(packet.crossing);incident.acknowledgeSkid(packet.skid,true);
      if(remoteInitialized){playNewHorn(packet.horn);playNewShout(packet.shout);}
      else {
        if(packet.horn)lastHorn=packet.horn.id;
        if(packet.shout)lastShout=packet.shout.id;
        const cues=packet.cars.map(currentTrafficVoice).filter(Boolean);
        for(const cue of cues){
          lastShout=Math.max(lastShout,cue.id);
          playRant(getAudioContext(),getListener(),cue,activeVoices,cue.offset);
        }
      }
      remoteInitialized=true;
      visual();
    },
    interpolate(dt){if(remote)visual(dt);},
    latePose(){incident.latePose();},
    snapshot(){return data;},
    setQueueFlashlightMeters(meters,holding=new Set()){
      if(remote)return;
      let changed=false;
      for(const car of state.cars){
        const eligible=car.phase==='waiting'&&car.style==='visitor',key='queued-driver:'+car.id;
        const value=eligible?meters.get(key):undefined,hold=eligible&&holding.has(key);
        if(car.flashlightMeter!==value||Boolean(car.flashlightHolding)!==hold){car.flashlightMeter=value;car.flashlightHolding=hold;changed=true;}
      }
      if(changed)data=highwaySnapshot(state);
    },
    get crossingCars(){return state.cars;},
    get crossingSignal(){return data.crossing;},
    rageHit(){return remote?data.rageHit??null:currentTrafficRageHit(state);},
    rageHits(){return remote?(Array.isArray(data.rageHits)?data.rageHits:data.rageHit?[data.rageHit]:[]):currentTrafficRageHits(state);},
    angryActors(){return incident.angryActors();},
    vacuumCapture(id,dest){
      if(remote)return false;
      const car=[...state.cars,...state.outerCars].find(c=>String(c.id)===String(id));
      if(!captureVacuumDriver(car,dest))return false;
      state.queue=state.queue.filter(key=>key!==car.id);data=highwaySnapshot(state);visual();return true;
    },
    vacuumVehicles(){return data.cars.filter(c=>c.phase!=='crash'&&c.phase!=='vacuum-wreck').map(c=>({id:c.id,x:c.x,y:0,z:c.z,collider:slots.get(c.id)?.collider}));},
    vacuumHit(id,shot){
      if(remote)return false;
      const car=[...state.cars,...state.outerCars].find(c=>String(c.id)===String(id));
      if(!wreckVacuumCar(car,shot))return false;
      state.queue=state.queue.filter(key=>key!==car.id);data=highwaySnapshot(state);visual();return true;
    },
    stopAnger(id,kind){
      if(remote)return false;
      const car=[...state.cars,...state.outerCars].find(c=>String(c.id)===String(id));
      if(!disableAngryDriver(car,kind))return false;
      data=highwaySnapshot(state);visual();return true;
    },
    waiting(){return waitingHighwayDriver(state,plan);},
    claim(){
      const claimed=claimHighwayDriver(state,plan);
      data=highwaySnapshot(state);visual();return claimed;
    },
    retireEmergencyDriver(id){
      if(remote)return false;
      const car=state.cars.find(c=>String(c.id)===String(id)&&c.style==='visitor'&&c.phase==='waiting');
      if(!car)return false;
      state.cars=state.cars.filter(c=>c!==car);state.queue=state.queue.filter(key=>key!==car.id);
      data=highwaySnapshot(state);visual();return true;
    },
    release(x,z,appearance){
      const car={...laneVehicle(plan,-1,'visitor',x,13.2),z,appearance};
      if(state.cars.length-state.queue.length>=MAX_HIGHWAY||
         !trafficCanAppear(state,plan,car,currentActors,isBlocked,20))return;
      putTrafficCar(state,car);
      data=highwaySnapshot(state);visual();
    },
    soundAt(x,z,repeat=false){
      horn(state,{x,z},repeat);
      data=highwaySnapshot(state);playNewHorn(data.horn);
    },
    agitate(id){
      const driver=state.cars.find(car=>car.id===id&&car.phase==='waiting');
      if(driver&&(!state.horn||state.horn.x!==driver.x||state.clock-(driver.lastPunchHorn||0)>1.7)){
        driver.lastPunchHorn=state.clock;horn(state,driver,true);
        data=highwaySnapshot(state);playNewHorn(data.horn);
      }
    },
    get waitingVisuals(){return waitingVisitors;},
    get queueCount(){return data.queueCount||0;}
  };
}
