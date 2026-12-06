import {HOME_VIEW_LIPS,homeContactBeat,homeHandheldPose,homeWashTargets,homePerformance} from './home-contact.mjs?v=acting1';
import {playerTransitFrame} from './assets/station-home/player-transit-motion.mjs?v=1';
import {homeBedMotion,homeBedEye} from './home-bed-motion.mjs?v=bed-heading2';
import {createHingedDoorLevers,hingedDoorCoordinates} from './hinged-door-pose.mjs?v=lever2';
import {bakeVehicleRoute,createVehicleLampRig} from './vehicle-arrival.mjs?v=1';
import {BUS_CABIN_FLOOR,BUS_PASSENGER_X,busSteeringAngle,installBusCabin,bindBusCabin,makeBusRenderMaterials} from './bus-cabin.mjs?v=bus-smooth1';
import {BUS_SERVICE,BUS_NPCS,busRideSegment,busDoorAmount,busPassengerCue,busNpcCabinFrame,busMarketPassengerCue} from './bus-passengers.mjs?v=fleet1';
export const HOME_ASSETS=Object.freeze({
  bus:'./assets/station-home/replacement-bus.glb',
  house:'./assets/station-home/kenney-ranch-house.glb',
  houseFallback:'./assets/station-home/kenney-house.glb',
  shelter:'./assets/station-home/large-shelter.glb',
});
export const HOME_DURATIONS=Object.freeze({approach:4.8,board:24,departure:10,ride:21});
export const HOME_BUS_CAPACITY=4;
// Centered minibus GLB measurements. The two forward passenger benches
// have separate .552 m cushions; their raised floor is just below the seat.
export const HOME_BUS_SEATS=Object.freeze([
  [-BUS_PASSENGER_X,.48],[BUS_PASSENGER_X,.48],[-BUS_PASSENGER_X,-.24],[BUS_PASSENGER_X,-.24],
].map(([x,z])=>Object.freeze({x,z,cushionY:1.390,floorY:BUS_CABIN_FLOOR,eyeY:2.12})));
const SLEEP_ACTION={duration:6.9,label:'YATAĞA UZAN',hint:'UYKU'};
export const HOME_SLEEP={lying:1.62,black:2.60,morning:3.38,reopen:3.83,open:4.56,stand:5.18,duration:6.90};
export function sleepFrame(time){
  const t=clamp(Number.isFinite(time)?time:0,0,HOME_SLEEP.duration);
  const lying=t<HOME_SLEEP.lying?ease(t/HOME_SLEEP.lying):
    t<HOME_SLEEP.stand?1:1-ease((t-HOME_SLEEP.stand)/(HOME_SLEEP.duration-HOME_SLEEP.stand));
  const blink=t<HOME_SLEEP.lying?0:t<HOME_SLEEP.black?ease((t-HOME_SLEEP.lying)/(HOME_SLEEP.black-HOME_SLEEP.lying)):
    t<HOME_SLEEP.reopen?1:1-ease( clamp((t-HOME_SLEEP.reopen)/(HOME_SLEEP.open-HOME_SLEEP.reopen),0,1) );
  return {lying,blink,morning:t>=HOME_SLEEP.morning};
}
// The local nap always restores energy. Only a sleep begun at night may
// request the authoritative dawn skip; a daylight nap carries no clock intent
// even when the world naturally crosses dusk before its eyelids open.
export function completeHomeSleep(activity,needs,onSleep){
  if(!activity||activity.changed||!sleepFrame(activity.time).morning)return false;
  activity.changed=true;
  applyHomeAction(needs,'sleep');
  if(activity.nightAtStart===true)onSleep?.({seq:activity.seq});
  return true;
}
const HOME_ACTIONS=Object.freeze({
  sleep:SLEEP_ACTION,
  eat:{duration:4.1,label:'YEMEK YE',hint:'YEMEK YİYORSUN'},
  drink:{duration:3.65,label:'BARDAKTAN SU İÇ',hint:'SU İÇİYORSUN'},
  toilet:{duration:5.1,label:'TUVALETİ KULLAN',hint:'TUVALET KULLANILIYOR'},
  wash:{duration:5.4,label:'ELLERİNİ YIKA, AĞZINI ÇALKALA',hint:'LAVABOYU KULLANIYORSUN'},
});
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v));
const ease=t=>t*t*(3-2*t);
const spot=(x,z,y=0)=>({x,z,y});

export function homePlan(layout){
  const roads=(layout?.items||[]).filter(i=>i.part==='road-tile').map(i=>i.position);
  const valid=roads.filter(p=>Number.isFinite(p?.[0])&&Number.isFinite(p?.[2]));
  const west=valid.length?Math.min(...valid.map(p=>p[0])):-30;
  const roadZ=valid[0]?.[2]??18;
  const stationX=west-10,homeX=west-171;
  const stationStop=spot(stationX,roadZ-7.1),homeStop=spot(homeX,roadZ+7.1);
  const stationArrival=spot(stationX-2.5,roadZ+6.35),homeArrival=spot(homeX+3.1,roadZ-6.35);
  const exterior=spot(homeX,roadZ-25),inside=spot(homeX,roadZ-25);
  const midX=(stationStop.x+homeStop.x)*.5;
  const midStation=spot(midX-1.2,roadZ-7.05),midHome=spot(midX+1.2,roadZ+7.05);
  return {roadZ,stationStop,homeStop,stationArrival,homeArrival,midStation,midHome,exterior,inside};
}
export function homeTravelState(){
  return {trip:0,phase:'idle',from:null,elapsed:0,seats:Array(HOME_BUS_CAPACITY).fill(null),boardStarts:Array(HOME_BUS_CAPACITY).fill(null),exitSeats:Array(HOME_BUS_CAPACITY).fill(null),arrivedFrom:null,service:false,automatic:false,dwell:0,crossingHold:false,marketMask:0};
}
const HOME_PHASE_ORDER={idle:6,approach:0,ready:1,boarding:2,riding:3,alighting:4,leaving:5};
const busDuration=({phase,service,automatic})=>phase==='boarding'?HOME_DURATIONS.departure:
  phase==='approach'?HOME_DURATIONS.approach:phase==='ready'?(automatic?BUS_SERVICE.originDwell:HOME_DURATIONS.board):
  phase==='alighting'?BUS_SERVICE.alight:phase==='leaving'?BUS_SERVICE.leave:service?BUS_SERVICE.ride:HOME_DURATIONS.ride;
export function startHomeBus(state,from,{night=false,closed=false,modelReady=false,service=false,automatic=false,publicService=false}={}){
  if(!modelReady)return 'loading';
  if(state.phase!=='idle')return 'busy';
  if(from==='station'){
    if(!automatic&&!publicService&&!night)return 'day';
    if(!automatic&&!publicService&&!closed)return 'open';
  }else if(from!=='home')return 'invalid';
  Object.assign(state,homeTravelState(),{trip:state.trip+1,phase:'approach',from,service:service===true||automatic===true,automatic:automatic===true});
  return 'waiting';
}
export function boardHomeBus(state,near,actor='solo',start=null){
  if(!near||!actor||!['ready','boarding'].includes(state.phase)||state.seats.includes(actor))return false;
  const slot=state.seats.indexOf(null);
  if(slot<0)return false;
  state.seats[slot]=actor;
  if(state.phase==='ready'){state.dwell=state.elapsed;state.phase='boarding';state.elapsed=0;}
  state.boardStarts[slot]={at:state.elapsed,origin:validBoardOrigin(start)};
  return true;
}
export function releaseHomeBusSeat(state,actor){
  const slot=state.seats.indexOf(actor);
  if(slot>=0&&actor){state.seats[slot]=null;state.boardStarts[slot]=null;}
  const leaving=state.exitSeats.indexOf(actor);
  if(leaving>=0&&actor)state.exitSeats[leaving]=null;
  return Boolean(actor)&&(slot>=0||leaving>=0);
}
export function stepHomeBus(state,seconds){
  if(state.phase==='idle'||!Number.isFinite(seconds)||seconds<=0)return null;
  state.elapsed+=seconds;
  if(state.elapsed<busDuration(state))return null;
  const from=state.from;
  if(state.phase==='approach'){
    state.phase='ready';state.elapsed=0;return {event:'ready',from};
  }
  if(state.phase==='boarding'||(state.phase==='ready'&&state.service)){
    state.phase='riding';state.elapsed=0;return {event:'departed',from};
  }
  if(state.service&&state.phase==='riding'){
    state.phase='alighting';state.elapsed=0;state.exitSeats=[...state.seats];state.seats.fill(null);
    return {event:'dock-arrived',from};
  }
  if(state.service&&state.phase==='alighting'){
    state.phase='leaving';state.elapsed=0;state.exitSeats.fill(null);
    return {event:'final-departure',from};
  }
  const arrived=state.phase==='riding'||(state.service&&state.phase==='leaving'),trip=state.trip;
  Object.assign(state,homeTravelState(),{trip,arrivedFrom:arrived?from:null});
  return {event:arrived?'arrived':'missed',from};
}
export function homeBusSnapshot(state){
  return {...state,seats:[...state.seats],exitSeats:[...state.exitSeats],
    boardStarts:state.boardStarts.map(m=>m?{at:m.at,origin:m.origin?{...m.origin}:null}:null)};
}
function validBoardOrigin(p){
  if(!p||![p.x,p.y,p.z].every(Number.isFinite)||Math.abs(p.x)>8||Math.abs(p.z)>8)return null;
  return {x:p.x,y:clamp(p.y,-.2,.4),z:p.z};
}
export function syncHomeBusSnapshot(state,raw){
  if(!raw||!Number.isSafeInteger(raw.trip)||raw.trip<state.trip||
     !Object.hasOwn(HOME_PHASE_ORDER,raw.phase)||
     (raw.phase!=='idle'&&!['station','home'].includes(raw.from)))return false;
  const same=raw.trip===state.trip;
  const service=raw.service===true,automatic=service&&raw.automatic===true;
  if(!service&&['alighting','leaving'].includes(raw.phase))return false;
  if(same&&HOME_PHASE_ORDER[raw.phase]<HOME_PHASE_ORDER[state.phase])return false;
  // A room reuses the same trip ID through all phases. Never rewind a
  // moving bus if a slower snapshot lands after a newer one.
  if(same&&raw.phase===state.phase&&raw.elapsed<state.elapsed)return false;
  const seats=Array(HOME_BUS_CAPACITY).fill(null),exitSeats=seats.slice(),boardStarts=seats.slice(),used=new Set();
  if(raw.phase==='boarding'||raw.phase==='riding'||raw.phase==='alighting'){
    const exit=raw.phase==='alighting';
    for(let i=0;i<seats.length;i++){
      const id=(exit?raw.exitSeats:raw.seats)?.[i];
      if(typeof id!=='string'||!id||id.length>128||used.has(id))continue;
      (exit?exitSeats:seats)[i]=id;used.add(id);
      const m=raw.boardStarts?.[i];
      if(!exit&&Number.isFinite(m?.at))boardStarts[i]={at:clamp(m.at,0,HOME_DURATIONS.departure),origin:validBoardOrigin(m.origin)};
    }
  }
  Object.assign(state,{
    trip:raw.trip,phase:raw.phase,from:raw.phase==='idle'?null:raw.from,
    elapsed:raw.phase==='idle'?0:clamp(Number.isFinite(raw.elapsed)?raw.elapsed:0,0,busDuration({phase:raw.phase,service,automatic})),
    service:raw.phase==='idle'?false:service,automatic:raw.phase==='idle'?false:automatic,
    crossingHold:raw.crossingHold===true&&['approach','riding','leaving'].includes(raw.phase),
    marketMask:raw.phase!=='idle'&&Number.isInteger(raw.marketMask)?raw.marketMask&3:0,
    dwell:clamp(Number.isFinite(raw.dwell)?raw.dwell:0,0,HOME_DURATIONS.board),seats,exitSeats,boardStarts,arrivedFrom:raw.phase==='idle'&&['station','home'].includes(raw.arrivedFrom)?raw.arrivedFrom:null
  });
  return true;
}
export function homeBusStopAt(plan,position){
  if(!position)return null;
  for(const [id,stop] of [['station',plan.stationStop],['home',plan.homeStop]]){
    if(Math.abs(position.x-stop.x)<=4.75&&Math.abs(position.z-stop.z)<=3.95)return id;
  }
  return null;
}
export function normalizeHomeNeeds(raw){
  const level=(value,fallback)=>Number.isFinite(value)?clamp(value,0,100):fallback;
  return {energy:level(raw?.energy,90),food:level(raw?.food,75),water:level(raw?.water,75),
    toilet:level(raw?.toilet,16),clean:level(raw?.clean,90)};
}
export function applyHomeAction(needs,action){
  if(action==='sleep')needs.energy=100;
  if(action==='eat'){needs.food=100;needs.toilet=clamp(needs.toilet+12,0,100);}
  if(action==='drink'){needs.water=100;needs.toilet=clamp(needs.toilet+10,0,100);}
  if(action==='toilet'){needs.toilet=0;needs.clean=Math.min(needs.clean,25);}
  if(action==='wash')needs.clean=100;
  return needs;
}
// The same normalized timeline drives the camera, hands and world effects.
export function homeActivityFrame(key,elapsed){
  const total=HOME_ACTIONS[key]?.duration||1;
  const t=clamp((Number.isFinite(elapsed)?elapsed:0)/total,0,1);
  const tween=(a,b)=>ease(clamp((t-a)/(b-a),0,1));
  const range=(a,b,c,d)=>tween(a,b)*(1-tween(c,d));
  const act=homePerformance(key,t);
  return {
    ...act,t,focus:range(0,.20,.84,1),
    grip:key==='eat'?range(.12,.23,.81,.94):key==='drink'?range(.12,.23,.76,.92):0,
    scooping:key==='wash'?range(.12,.25,.78,.93):0,
    stream:key==='wash'&&t>.145&&t<.86,
    spit:key==='wash'?clamp((t-.67)/.16,0,1):0,
    waste:key==='toilet'?clamp((t-.34)/.19,0,1):0,
    flush:act.flush||0,
  };
}
// Scaled Kenney glass has its open rim at +Y; the near edge (+Z) is
// on the drinker's side when viewed in camera or actor-local space.
export const HOME_GLASS_RIM=Object.freeze({x:0,y:.105,z:.051});
export function homeCupSipPose(rest,mouth,amount){
  const sip=clamp(Number.isFinite(amount)?amount:0,0,1);
  const angle=.82*sip,cos=Math.cos(angle),sin=Math.sin(angle);
  const rotate=({x,y,z})=>({x,y:y*cos-z*sin,z:y*sin+z*cos});
  const lip=rotate(HOME_GLASS_RIM);
  const center={
    x:rest.x+(mouth.x-lip.x-rest.x)*sip,
    y:rest.y+(mouth.y-lip.y-rest.y)*sip,
    z:rest.z+(mouth.z-lip.z-rest.z)*sip
  };
  const hand=rotate({x:.054,y:-.032,z:.029});
  return {angle,center,wrist:{x:center.x+hand.x,y:center.y+hand.y,z:center.z+hand.z}};
}
// Network only the interaction and its elapsed time; every client samples the
// same furniture locators and animation curves. No remote camera or needs.
export function sanitizeHomeActivity(raw,position,stations){
  if(!raw||!Object.hasOwn(HOME_ACTIONS,raw.key)||!Number.isSafeInteger(raw.seq)||raw.seq<1||
     !Number.isFinite(raw.elapsed)||raw.elapsed<0||raw.elapsed>=HOME_ACTIONS[raw.key].duration)return null;
  const point=stations?.[raw.key];
  if(!point||!Number.isFinite(position?.x)||!Number.isFinite(position?.z)||
     dist(point,position)>1.15||Math.abs(Number(position.y)||0)>.65)return null;
  return {key:raw.key,seq:raw.seq,elapsed:raw.elapsed};
}
export function receiveHomeActivity(previous,incoming,now){
  if(!incoming)return null;
  if(previous&&incoming.seq<previous.seq)return previous;
  if(previous&&incoming.seq===previous.seq){
    if(incoming.key!==previous.key)return previous;
    const started=Math.min(previous.started,now-incoming.elapsed*1000);
    return {...previous,started:Math.max(started,now-(incoming.elapsed+.16)*1000),seen:now};
  }
  return {...incoming,started:now-incoming.elapsed*1000,seen:now};
}
export function remoteHomeActivityFrame(activity,now){
  if(!activity||now-activity.seen>(activity.key==='sleep'?1800:540)||!Object.hasOwn(HOME_ACTIONS,activity.key))return null;
  const elapsed=Math.max(0,(now-activity.started)/1000);
  if(elapsed>=HOME_ACTIONS[activity.key].duration)return null;
  const f=homeActivityFrame(activity.key,elapsed);
  const range=(a,b,c,d)=>ease(clamp((f.t-a)/(b-a),0,1))*(1-ease(clamp((f.t-c)/(d-c),0,1)));
  return {...f,key:activity.key,elapsed,
    reach:range(.06,.21,.82,.98),seat:f.seat||0,
    ...(activity.key==='sleep'?sleepFrame(elapsed):{})};
}
const ROOM_X=.73,ROOM_Z=.60;
const DOOR_WIDTH=1.30,DOOR_HEIGHT=2.25,FRONT_Z=2.752;
const HOME_ZONE=4.45;
const ANGLE_DELTA=(a,b)=>Math.atan2(Math.sin(b-a),Math.cos(b-a));
function splitOpeningPolygon(poly,plane){
  const outside=[],inside=[];
  for(let i=0;i<poly.length;i++){
    const a=poly[i],b=poly[(i+1)%poly.length];
    const da=plane(a.coordinates),db=plane(b.coordinates);
    (da>=0?inside:outside).push(a);
    if((da>=0)===(db>=0))continue;
    const t=da/(da-db),blend=(x,y)=>x.map((v,i)=>v+(y[i]-v)*t);
    const split={coordinates:blend(a.coordinates,b.coordinates),attributes:blend(a.attributes,b.attributes)};
    inside.push(split);outside.push(split);
  }
  return {outside,inside};
}
// Preserve the original house shape, roof, windows and texture, cutting only
// the printed door and the wall immediately behind it to make a walkable hole.
function cutKenneyEntrance(THREE,house,source){
  house.updateWorldMatrix(true,true);
  const inverse=house.matrixWorld.clone().invert();
  const planes=[
    p=>p[0]+DOOR_WIDTH*.5,p=>DOOR_WIDTH*.5-p[0],
    p=>p[1]+.035,p=>DOOR_HEIGHT-p[1],
    p=>p[2]-(FRONT_Z-.42),p=>FRONT_Z+.52-p[2]
  ];
  source.traverse(mesh=>{
    const g=mesh.geometry,p=g?.attributes?.position;
    if(!mesh.isMesh||!p)return;
    const worldToHome=new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld);
    const v=new THREE.Vector3(),out={position:[],normal:[],uv:[]};
    const n=g.attributes.normal,u=g.attributes.uv;
    const point=i=>{
      const xyz=[p.getX(i),p.getY(i),p.getZ(i)];
      v.fromArray(xyz).applyMatrix4(worldToHome);
      return {coordinates:v.toArray(),attributes:[...xyz,n?.getX(i)??0,n?.getY(i)??1,n?.getZ(i)??0,u?.getX(i)??0,u?.getY(i)??0]};
    };
    const emit=poly=>{
      for(let i=1;i+1<poly.length;i++){
        for(const {attributes:a} of [poly[0],poly[i],poly[i+1]]){
          out.position.push(...a.slice(0,3));out.normal.push(...a.slice(3,6));out.uv.push(...a.slice(6,8));
        }
      }
    };
    const index=g.index,count=index?.count??p.count;
    for(let i=0;i+2<count;i+=3){
      let remaining=[0,1,2].map(k=>point(index?index.getX(i+k):i+k));
      for(const plane of planes){
        if(remaining.length<3)break;
        const {outside,inside}=splitOpeningPolygon(remaining,plane);
        emit(outside);remaining=inside;
      }
    }
    const modified=new THREE.BufferGeometry();
    for(const [key,array] of Object.entries(out))
      modified.setAttribute(key,new THREE.Float32BufferAttribute(array,key==='uv'?2:3));
    modified.computeBoundingSphere();mesh.geometry=modified;
  });
}
function busPath(plan,from,ride){
  const {roadZ,stationStop,homeStop,stationArrival,homeArrival}=plan;
  if(from==='station')return ride?
    [spot(stationStop.x,roadZ-4.8),spot(stationStop.x-3,roadZ-4.8),spot(stationStop.x-9,roadZ-2),spot(homeArrival.x+18,roadZ-2),spot(homeArrival.x+5,roadZ-3.2),spot(homeArrival.x,roadZ-4.8)]:
    [spot(stationStop.x+34,roadZ-2),spot(stationStop.x+10,roadZ-2),spot(stationStop.x+5.5,roadZ-3.9),spot(stationStop.x+2,roadZ-4.8),spot(stationStop.x,roadZ-4.8)];
  return ride?
    [spot(homeStop.x,roadZ+4.8),spot(homeStop.x+3,roadZ+4.8),spot(homeStop.x+9,roadZ+2),spot(stationArrival.x-19,roadZ+2),spot(stationArrival.x-6,roadZ+3.2),spot(stationArrival.x,roadZ+4.8)]:
    [spot(homeStop.x-13,roadZ+2),spot(homeStop.x-10,roadZ+2),spot(homeStop.x-6,roadZ+3.7),spot(homeStop.x-2,roadZ+4.8),spot(homeStop.x,roadZ+4.8)];
}

function busDocks(plan,from){
  const toward=from==='station'?-1:1,road=plan.roadZ;
  const origin=from==='station'?plan.stationStop:plan.homeStop,destination=from==='station'?plan.homeArrival:plan.stationArrival;
  const mid=from==='station'?plan.midStation:plan.midHome;
  return {road,toward,origin:spot(origin.x,road+toward*4.8),
    mid:spot(mid.x,road+toward*4.8),destination:spot(destination.x,road+toward*4.8)};
}
function servicePaths(plan,from){
  const {road,toward:d,origin,mid,destination}=busDocks(plan,from);
  const pull=(a,z=4.8)=>spot(a.x,road+d*z);
  const travel=(a,b)=>[a,pull({x:a.x+d*2.5}),pull({x:a.x+d*7.8},2),pull({x:b.x-d*8},2),pull({x:b.x-d*3.2},3.8),pull({x:b.x-d*1.4}),b];
  const leave=[destination,pull({x:destination.x+d*2}),pull({x:destination.x+d*7.5},2),pull({x:destination.x+d*30},2),pull({x:destination.x+d*64},2)];
  return {first:travel(origin,mid),last:travel(mid,destination),leave};
}
function cabinPoint(raw,pose,scale){
  const c=Math.cos(pose.yaw),s=Math.sin(pose.yaw),x=raw.x*scale,z=raw.z*scale;
  return {x:pose.x+x*c+z*s,y:raw.y*scale,z:pose.z+z*c-x*s};
}

// Three computes a SkinnedMesh's default sphere by transforming every
// vertex on its first visible draw. Bus rigs are cloned throughout service;
// cached bind geometry plus full limb slack bounds these human animations
// without forcing that CPU skinning work into the player's first glance.
const busActorSpheres=new WeakMap(),preparedBusActors=new WeakSet();
export function prepareBusActorCulling(actor){
  if(!actor||preparedBusActors.has(actor))return actor;
  preparedBusActors.add(actor);
  actor.traverse(mesh=>{
    if(!mesh.isSkinnedMesh||!mesh.geometry)return;
    const geometry=mesh.geometry;
    let sphere=busActorSpheres.get(geometry);
    if(!sphere){
      if(!geometry.boundingSphere)geometry.computeBoundingSphere();
      if(!geometry.boundingSphere)return;
      sphere=geometry.boundingSphere.clone();
      sphere.radius*=1.8;
      busActorSpheres.set(geometry,sphere);
    }
    mesh.boundingSphere=sphere;
  });
  return actor;
}
export function createStationHome({THREE,root,loader,layout,collisionBoxes=[],mobile=false,
    notice=()=>{},teleport=()=>{},onSleep=()=>{},sound=()=>{},getPlayerView=()=>null,handRig=()=>null,
    getBusActor=()=>'solo',isBusAuthority=()=>true,sendBusAction=()=>false,onBusChange=()=>{},
    onDoorRequest=null,warmVisual=()=>{},canRunService=()=>false,createBusActor=()=>null,poseBusActor=()=>{},groundAt=()=>0,
    limitBusTravel=(_car,meters)=>meters}){
  const plan=homePlan(layout);
  const homeGroup=new THREE.Group();homeGroup.name='RED MESA bus stops and playable home';root.add(homeGroup);
  const directions=['station','home'];
  const units=Object.fromEntries(directions.map(from=>{
    const group=new THREE.Group();group.name='Grab3D village minibus · '+from;homeGroup.add(group);
    group.visible=false;group.userData.busRoute=from;
    // One stable lamp rig per bus, mounted at map construction, so passing
    // buses cannot switch the renderer's global shader-light topology.
    const lamps=createVehicleLampRig(THREE,group);
    const cabin=lamps.add(new THREE.PointLight(0xffdeb5,mobile?3.2:4.1,4.8,2));
    cabin.position.set(.04,2.47,.56);
    const road=lamps.add(new THREE.SpotLight(0xffeed2,mobile?24:38,33,Math.PI*.19,.58,1.68));
    road.position.set(0,.65,2.97);road.target.position.set(0,.05,14);
    return [from,{from,docks:busDocks(plan,from),state:homeTravelState(),group,lamps,elapsed:0,idle:0,loadAt:0,scale:1,ready:false,
      crowd:BUS_NPCS.map(()=>null),wheelTravel:0,wheelX:null,wheelZ:null}];
  }));
  const fleet=Object.values(units);
  const outsideHouse=new THREE.Group();outsideHouse.name='Kenney village house';
  outsideHouse.position.set(plan.exterior.x,0,plan.exterior.z);homeGroup.add(outsideHouse);
  const interior=new THREE.Group();interior.name='Playable village house interior';
  interior.position.set(plan.inside.x,0,plan.inside.z);interior.scale.set(ROOM_X,1,ROOM_Z);homeGroup.add(interior);
  const mats=new Map(),boxGeos=new Map(),signTextures=new Map();
  const idleCheckpoint=(from)=>from==='home'?plan.homeStop:plan.stationStop;
  let busModel=false,busFailed=false,houseModel=false,busy=null,needs=normalizeHomeNeeds();
  const houseEntry=spot(plan.exterior.x,plan.exterior.z+FRONT_Z+.58);
  let rideCamera=null,sleepCamera=null,sleepBody=null,lastBusFrame=null;
  const point=new THREE.Vector3(),seat=new THREE.Vector3(),travelStart=new THREE.Vector3(),travelEnd=new THREE.Vector3();
  const routes={},sampleAhead=new THREE.Vector3(),sampleBehind=new THREE.Vector3();
  function warmBusRoutes(){
    for(const from of ['station','home'])for(const ride of [false,true]){
      const k=from+':'+ride;
      routes[k]??=routeFor(busPath(plan,from,ride));
    }
    for(const from of ['station','home'])for(const [key,path] of Object.entries(servicePaths(plan,from)))
      routes[from+':'+key]??=routeFor(path);
  }
  function routeFor(path){
    return bakeVehicleRoute(THREE,new THREE.CatmullRomCurve3(path.map(p=>new THREE.Vector3(p.x,0,p.z)),false,'centripetal'));
  }
  const activeExitSlot=(unit,actor)=>{
    if(unit.state.phase!=='alighting')return -1;
    const slot=unit.state.exitSeats.indexOf(actor);
    return slot>=0&&unit.elapsed<.64+slot*1.16+2.7?slot:-1;
  };
  const busForActor=actor=>actor?fleet.find(unit=>unit.state.seats.includes(actor)||activeExitSlot(unit,actor)>=0):null;
  const dockKey=state=>`${state.trip}:${state.phase}`;
  const doorPosition=spot(plan.exterior.x,plan.exterior.z+FRONT_Z);
  const doorPivot=new THREE.Group();doorPivot.name='Hinged village house door';
  doorPivot.position.set(-DOOR_WIDTH/2,0,FRONT_Z+.028);outsideHouse.add(doorPivot);
  doorPivot.visible=false;
  const houseHinge={angle:-Math.PI*.52,span:DOOR_WIDTH-.020,grab:[DOOR_WIDTH-.20,1.02,.105]};
  const houseLeaf=(side,progress,press)=>hingedDoorCoordinates(THREE,doorPivot,houseHinge,side,progress,press);
  const doorBlocks=Array.from({length:7},()=>({x:doorPosition.x,z:doorPosition.z,halfX:0,halfZ:0}));
  let houseColliderAt=-1;
  let doorClosed=true,doorAngle=0,externalDoorProgress=null;
  function setHouseDoor(open,progress,press=0){
    houseLevers.setPress(press);
    doorClosed=!open;externalDoorProgress=clamp(progress,0,1);
    updateHouseDoor(0);
  }
  function updateHouseDoor(dt){
    if(!houseModel)return;
    const maxAngle=Math.PI*.52,target=doorClosed?0:maxAngle;
    if(externalDoorProgress!==null)doorAngle=maxAngle*externalDoorProgress;
    else doorAngle+=(target-doorAngle)*(1-Math.exp(-dt*8));
    doorPivot.rotation.y=-doorAngle;
    if(houseColliderAt!==doorAngle){
      houseColliderAt=doorAngle;
      const {hinge,tip}=houseLeaf(1,doorAngle/maxAngle);
      const dx=(tip.x-hinge.x)/doorBlocks.length,dz=(tip.z-hinge.z)/doorBlocks.length;
      doorBlocks.forEach((b,i)=>Object.assign(b,{x:hinge.x+dx*(i+.5),z:hinge.z+dz*(i+.5),
        halfX:Math.abs(dx)*.5+.043,halfZ:Math.abs(dz)*.5+.043}));
    }
  }
  function houseDoorControl(){
    if(!houseModel)return null;
    return {position:doorPosition,open:!doorClosed,normal:{x:0,z:1},
      leafAt:p=>houseLeaf(1,p),gripAt:houseLeaf,
      handle:side=>houseLeaf(side,doorAngle/(Math.PI*.52)).center,
      insideAt:position=>position.z<doorPosition.z,
      sideAt:position=>position.z>=doorPosition.z?1:-1,
      blocksClosing:position=>Math.abs(position.x-doorPosition.x)<DOOR_WIDTH*.66&&Math.abs(position.z-doorPosition.z)<.54};
  }
  const mat=(color)=>{
    if(!mats.has(color))mats.set(color,new THREE.MeshStandardMaterial({color,roughness:.91,flatShading:true}));
    return mats.get(color);
  };
  function box(parent,x,y,z,w,h,d,c){
    const key=[w,h,d].join(',');
    if(!boxGeos.has(key))boxGeos.set(key,new THREE.BoxGeometry(w,h,d));
    const mesh=new THREE.Mesh(boxGeos.get(key),mat(c));
    mesh.position.set(x,y,z);mesh.receiveShadow=true;parent.add(mesh);return mesh;
  }
  function label(parent,text,x,y,z,width=1.6,height=.39,yaw=0){
    if(typeof document==='undefined')return null;
    let texture=signTextures.get(text);
    if(!texture){
      const canvas=document.createElement('canvas');canvas.width=256;canvas.height=64;
      const ctx=canvas.getContext('2d');
      if(!ctx)return null;
      ctx.fillStyle='#15372f';ctx.fillRect(0,0,256,64);ctx.strokeStyle='#e5c791';ctx.lineWidth=4;ctx.strokeRect(3,3,250,58);
      ctx.fillStyle='#ffeec9';ctx.textBaseline='middle';ctx.textAlign='center';ctx.font='bold 20px monospace';ctx.fillText(text,128,33,232);
      texture=new THREE.CanvasTexture(canvas);texture.colorSpace=THREE.SRGBColorSpace;
      signTextures.set(text,texture);
    }
    const mesh=new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({map:texture,side:THREE.DoubleSide}));
    mesh.rotation.y=yaw;mesh.position.set(x,y,z);parent.add(mesh);return mesh;
  }
  // Original low-poly shelter model by Innerscene (CC0); the asset has
  // no signage. Only its placement/scale are authored here.
  loader?.load(HOME_ASSETS.shelter,gltf=>{
    const glow=new THREE.MeshBasicMaterial({color:0xffdcab});
    const diffuser=new THREE.BoxGeometry(2.6,.045,.105);
    for(const [at,yaw] of [[plan.stationStop,0],[plan.homeStop,Math.PI],[plan.stationArrival,Math.PI],[plan.homeArrival,0],[plan.midStation,0],[plan.midHome,Math.PI]]){
      const group=new THREE.Group();
      group.name='Innerscene open-front bus shelter';
      group.position.set(at.x,0,at.z);group.rotation.y=yaw;
      const model=gltf.scene.clone(true);
      model.scale.set(2.4,1.13,1.70);
      model.traverse(o=>{if(o.isMesh){o.receiveShadow=true;if(!mobile)o.castShadow=true;}});
      const strip=new THREE.Mesh(diffuser,glow);
      strip.position.set(0,2.73,.54);
      const light=new THREE.PointLight(0xffdeb5,mobile?8:11,6.4,2);
      light.position.set(0,2.61,.44);
      group.add(model,strip,light);homeGroup.add(group);
      const back=at.z+(yaw===0?-1.24:1.24);
      collisionBoxes.push({x:at.x,z:back,halfX:3.95,halfZ:.16});
      const bench=at.z+(yaw===0?-.90:.90);
      collisionBoxes.push({x:at.x,z:bench,halfX:3.2,halfZ:.30});
    }
  },undefined,()=>{});
  function crosswalk(x){
    for(let i=-3;i<=3;i++){
      box(homeGroup,x+i*.31,.019,plan.roadZ,.15,.008,7.35,0xd4cbb1);
    }
  }
  crosswalk(plan.homeStop.x+3.1);
  crosswalk(plan.midHome.x-1.2);
  // Walking path, separate from asphalt lanes and bus pull-outs.
  box(homeGroup,plan.exterior.x,.010,plan.exterior.z+10.23,2.15,.04,15.30,0xa08b72);
  box(outsideHouse,0,.045,FRONT_Z+.42,1.74,.07,.82,0xbc9572);
  for(const x of [-DOOR_WIDTH*.5-.076,DOOR_WIDTH*.5+.076])
    box(outsideHouse,x,DOOR_HEIGHT*.5,FRONT_Z+.024,.145,DOOR_HEIGHT+.075,.18,0x423347);
  box(outsideHouse,0,DOOR_HEIGHT+.055,FRONT_Z+.023,DOOR_WIDTH+.30,.13,.185,0x423347);
  box(doorPivot,DOOR_WIDTH*.5,DOOR_HEIGHT*.5,0,DOOR_WIDTH-.040,DOOR_HEIGHT-.064,.085,0x4c8e80);
  for(const x of [.25,.64,1.02])box(doorPivot,x,DOOR_HEIGHT*.52,.045,.025,DOOR_HEIGHT-.17,.024,0x5ba597);
  for(const y of [.28,1.88])box(doorPivot,DOOR_WIDTH*.50,y,.048,DOOR_WIDTH-.10,.045,.024,0x315f61);
  const houseLevers=createHingedDoorLevers(THREE,doorPivot,houseHinge.grab);

  const roomWalls=0xe0c6a5,trim=0x528879,tile=0xaabfba;
  function solid(px,py,pz,w,h,d,c){
    const mesh=box(interior,px,py,pz,w,h,d,c);
    collisionBoxes.push({x:plan.inside.x+px*ROOM_X,z:plan.inside.z+pz*ROOM_Z,halfX:w/2*ROOM_X,halfZ:d/2*ROOM_Z});
    return mesh;
  }
  box(interior,0,-.074,0,12,.19,9.1,0x87644c);
  box(interior,4.20,.026,-1.63,3.03,.009,4.45,tile);
  box(interior,0,2.79,0,12,.16,9.1,0xb9af96);
  solid(0,1.37,-4.50,12,2.74,.17,roomWalls);
  solid(-5.93,1.37,0,.17,2.74,9,roomWalls);
  solid(5.93,1.37,0,.17,2.74,9,roomWalls);
  const openingRoom=DOOR_WIDTH/ROOM_X;
  const span=(12-openingRoom)*.5;
  for(const x of [-(openingRoom+span)*.5,(openingRoom+span)*.5])
    solid(x,1.37,4.50,span,2.74,.17,roomWalls);
  box(interior,0,(DOOR_HEIGHT+2.74)*.5,4.50,openingRoom,2.74-DOOR_HEIGHT,.17,roomWalls);
  solid(2.61,1.30,-2.32,.12,2.60,4.38,trim);
  solid(4.98,1.30,1.15,1.91,2.60,.11,trim);
  label(interior,'ÇIKIŞ',0,2.42,4.357,1.38,.30,Math.PI);
  // Existing architectural surfaces stay; licensed models furnish the rooms.
  // Slots use the same local coordinates as the walkable floor plan.
  const layoutAssets={
    bed:{file:'bed.glb',at:[-3.92,0,-2.15],size:[1.53,.72,2.00],solid:true},
    nightstand:{file:'nightstand.glb',at:[-5.22,0,-3.32],size:[.40,.58,.40],solid:true},
    lamp:{file:'lamp.glb',at:[-5.22,.58,-3.32],size:[.26,.38,.25]},
    kitchen:{file:'kitchen-counter.glb',at:[-.85,0,-3.83],size:[1.76,1.00,.69],solid:true},
    stove:{file:'stove.glb',at:[1.00,0,-3.83],size:[.92,1.00,.69],solid:true},
    rug:{file:'rug.glb',at:[.3,.029,1.73],size:[2.30,.02,.80]},
    plant:{file:'plant.glb',at:[-1.94,1.00,-3.96],size:[.15,.22,.15]},
    plate:{file:'plate.glb',at:[-1.40,1.00,-3.67],size:[.32,.04,.32]},
    meal:{file:'meal.glb',at:[-1.40,1.038,-3.67],size:[.20,.11,.19]},
    cup:{file:'cup.glb',at:[.22,1.00,-3.67],size:[.11,.21,.11]},
    toilet:{file:'toilet.glb',at:[4.86,0,-3.66],size:[.45,.88,.73],solid:true},
    wash:{file:'bath-sink.glb',at:[3.28,0,-2.33],size:[.73,1.17,.55],solid:true},
  };
  const furnishings=new Map();
  let toiletLid=null;
  const stationMeshRoot=new THREE.Group();
  stationMeshRoot.name='Ready-made house furniture';homeGroup.add(stationMeshRoot);
  const gridToWorld=(x,y,z)=>new THREE.Vector3(plan.inside.x+x*ROOM_X,y,plan.inside.z+z*ROOM_Z);
  for(const [id,spec] of Object.entries(layoutAssets)){
    loader?.load('./assets/station-home/interior/'+spec.file,gltf=>{
      const object=gltf.scene;
      object.updateMatrixWorld(true);
      const bounds=new THREE.Box3().setFromObject(object);
      const dimensions=bounds.getSize(new THREE.Vector3());
      if(bounds.isEmpty()||Math.min(dimensions.x,dimensions.y,dimensions.z)<.001)return;
      const centre=bounds.getCenter(new THREE.Vector3());
      const pivot=new THREE.Group();pivot.name='House furniture: '+id;
      const [w,h,d]=spec.size;
      pivot.scale.set(w/dimensions.x,h/dimensions.y,d/dimensions.z);
      pivot.position.copy(gridToWorld(...spec.at));
      // Align the bottom centre, leaving the model and its own materials intact.
      pivot.position.sub(new THREE.Vector3(centre.x,bounds.min.y,centre.z).multiply(pivot.scale));
      pivot.add(object);stationMeshRoot.add(pivot);
      object.traverse(node=>{if(node.isMesh){node.receiveShadow=true;if(!mobile)node.castShadow=true;}});
      furnishings.set(id,pivot);
      if(id==='toilet'){
        const lid=object.getObjectByName('cover');
        if(lid)toiletLid={node:lid,rest:lid.quaternion.clone(),open:new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),1.93)};
      }
      if(spec.solid){
        const point=gridToWorld(...spec.at);
        collisionBoxes.push({x:point.x,z:point.z,halfX:w*.5,halfZ:d*.5});
      }
    },undefined,error=>console.warn('Ev modeli yüklenemedi:',spec.file,error));
  }
  const fxRoot=new THREE.Group();
  fxRoot.name='Animated house interaction effects';homeGroup.add(fxRoot);
  // Authored tap/bowl locator points measured in the Kenney meshes.
  const faucet=gridToWorld(3.28,1.109,-2.318),basin=gridToWorld(3.28,.937,-2.23);
  const bowl=gridToWorld(4.86,.437,-3.507);
  const streamGeom=new THREE.CylinderGeometry(.012,.024,1,6);
  const waterMat=new THREE.MeshStandardMaterial({color:0x78d0e9,transparent:true,opacity:.74,roughness:.18});
  const stream=new THREE.Mesh(streamGeom,waterMat);
  stream.name='Flowing faucet';fxRoot.add(stream);
  const droplets=Array.from({length:7},(_,i)=>{
    const drop=new THREE.Mesh(new THREE.IcosahedronGeometry(.024+i%3*.005,0),waterMat);
    fxRoot.add(drop);return drop;
  });
  const waste=new THREE.Group();
  waste.name='Cartoon toilet waste';fxRoot.add(waste);
  let wasteReady=false;
  loader?.load('./assets/station-home/interior/waste.glb',gltf=>{
    const object=gltf.scene,bounds=new THREE.Box3().setFromObject(object);
    const d=bounds.getSize(new THREE.Vector3()),p=bounds.getCenter(new THREE.Vector3());
    if(Math.min(d.x,d.y,d.z)<.001)return;
    const holder=new THREE.Group();
    holder.scale.set(.13/d.x,.12/d.y,.13/d.z);
    holder.position.set(-p.x*holder.scale.x,-bounds.min.y*holder.scale.y,-p.z*holder.scale.z);
    holder.add(object);waste.add(holder);wasteReady=true;
  },undefined,error=>console.warn('Tuvalet modeli efekti yüklenemedi:',error));
  const flowRing=new THREE.Mesh(new THREE.TorusGeometry(.12,.013,4,12),waterMat);
  flowRing.rotation.x=-Math.PI/2;fxRoot.add(flowRing);
  fxRoot.visible=false;
  // A few emissive strips keep interiors readable on mobile without shadows.
  const panel=new THREE.MeshStandardMaterial({color:0xf5e7ba,emissive:0xe7ba80,emissiveIntensity:.7,roughness:.95});
  for(const [x,z] of [[-3,-1.8],[.6,-.6],[4,-2.3]]){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(.84,.05,.31),panel);
    mesh.position.set(x,2.69,z);interior.add(mesh);
    if(x===.6){
      const light=new THREE.PointLight(0xffdcab,mobile?13:14,9.3,2);
      light.position.set(x,2.46,z);interior.add(light);
    }
  }
  const worldSpot=(x,z)=>spot(plan.inside.x+x*ROOM_X,plan.inside.z+z*ROOM_Z);
  const entryInside=worldSpot(0,3.05),exitInside=worldSpot(0,3.64);
  const bedCentre=worldSpot(-3.92,-2.15);
  // Calibrated to the installed Quaternius GLB after its authored museum
  // dimensions are normalized: .499 m blanket, .544 m pillow top (bed ends are higher).
  const bedLayout={x:bedCentre.x,edge:bedCentre.x+.765,mattress:.500,
    pillowY:.544,pillowZ:bedCentre.z-.658,hipZ:bedCentre.z+.021,footZ:bedCentre.z+.72};
  const stations=[
    {key:'sleep',point:worldSpot(-2.53,-1.90),reach:.82},
    {key:'eat',point:worldSpot(-1.40,-2.96),reach:.70},
    {key:'drink',point:worldSpot(.22,-2.96),reach:.70},
    {key:'toilet',point:worldSpot(4.86,-2.65),reach:.77},
    {key:'wash',point:worldSpot(3.28,-1.33),reach:.73},
  ];
  const stationPoints=Object.fromEntries(stations.map(s=>[s.key,s.point]));
  let activitySeq=0;
  function createRemoteActivityProp(key){
    const item=furnishings.get(key==='eat'?'meal':'cup');
    if(!item)return null;
    const model=item.clone(true),prop=new THREE.Group();
    const {at,size}=layoutAssets[key==='eat'?'meal':'cup'];
    model.position.sub(gridToWorld(at[0],at[1]+size[1]*.5,at[2]));
    model.visible=true;prop.add(model);prop.name='Shared home '+(key==='eat'?'meal':'cup');
    prop.userData.contactBounds=new THREE.Box3().setFromObject(prop,true);
    return prop;
  }
  function activityLocators(key){
    if(key==='sleep')return bedLayout;
    if(key==='toilet')return {cushion:bowl.clone().setY(.535),front:bowl.clone().add(new THREE.Vector3(0,0,.57)).setY(0)};
    const prop=targetForAction(key);
    return {prop,front:new THREE.Vector3(prop.x,.021,prop.z+.60)};
  }
  function fit(source,target,len,axis,isBus=false){
    source.updateMatrixWorld(true);
    const bounds=new THREE.Box3().setFromObject(source);
    if(bounds.isEmpty())return false;
    const dimensions=bounds.getSize(new THREE.Vector3());
    if(!(dimensions[axis]>.001))return false;
    const k=len/dimensions[axis],center=bounds.getCenter(new THREE.Vector3());
    const pivot=new THREE.Group();target.add(pivot);pivot.add(source);
    pivot.scale.setScalar(k);
    pivot.position.set(-center.x*k,-bounds.min.y*k,-center.z*k);
    source.traverse(o=>{
      if(!o.isMesh)return;
      // Avoid moving bus meshes from pulling the full scene shadow path.
      o.receiveShadow=!isBus;o.castShadow=!isBus&&!mobile;
    });
    return {halfZ:dimensions.z*k*.5,halfX:dimensions.x*k*.5,height:dimensions.y*k,k};
  }
  // Prioritize one representative of each bus shader. Warming every
  // wheel and every clothing mesh separately can leave the actual shader
  // at the back of the queue until the player is already looking at it.
  const warmedBusPrograms=new Set();
  function warmBusPrograms(source){
    source.traverse(mesh=>{
      if(!mesh.isMesh||!mesh.material||Array.isArray(mesh.material))return;
      const m=mesh.material,g=mesh.geometry;
      const key=[m.type,m.side,!!m.transparent,!!m.forceSinglePass,!!m.map,!!m.normalMap,
        !!m.alphaMap,m.alphaTest>0,!!m.roughnessMap,!!m.metalnessMap,!!m.emissiveMap,
        !!m.vertexColors,g.getAttribute('color')?.itemSize||0,!!mesh.isSkinnedMesh,
        !!mesh.isInstancedMesh,!!mesh.receiveShadow].join(':');
      if(warmedBusPrograms.has(key))return;
      warmedBusPrograms.add(key);
      warmVisual(mesh,{urgent:true});
    });
  }
  loader?.load(HOME_ASSETS.bus,gltf=>{
    makeBusRenderMaterials(THREE,gltf.scene);
    const cabin=installBusCabin(THREE,gltf.scene);
    if(!cabin){busFailed=true;return;}
    const returning=gltf.scene.clone(true);
    const trim=returning.getObjectByName('minibus_body');
    if(trim){trim.material=trim.material.clone();trim.material.color.setHex(0xc3e7ff);}
    warmBusRoutes();
    for(const unit of fleet){
      const source=unit.from==='station'?gltf.scene:returning;
      const sizes=fit(source,unit.group,6.10,'z',true);
      if(!sizes)continue;
      unit.cabin=unit.from==='station'?cabin:bindBusCabin(THREE,source);
      unit.scale=sizes.k;unit.halfWidth=sizes.halfX;unit.halfLength=sizes.halfZ;unit.ready=Boolean(unit.cabin);
      warmBusPrograms(unit.group);
    }
    busModel=fleet.every(unit=>unit.ready);
    if(!busModel)busFailed=true;
  },undefined,()=>{busFailed=true;});
  let mountedHouseExterior=null, requestedHouseFallback=false;
  function loadHouse(gltf,ranch){
    const staging=new THREE.Group();
    staging.name='One clipped house exterior';
    staging.visible=false;outsideHouse.add(staging);
    try{
      const sizes=fit(gltf.scene,staging,10.4,'x');
      if(!sizes){staging.removeFromParent();return false;}
      // Both shipped models still include their original printed doors.
      // Align the facade before cutting the opening: Type G has a left
      // offset, while Type A has its door centered but a deeper front wall.
      gltf.scene.parent.position.x-=sizes.k*(ranch?.075:0);
      gltf.scene.parent.position.z+=FRONT_Z-sizes.k*(ranch?.269:.344);
      cutKenneyEntrance(THREE,outsideHouse,gltf.scene);
    }catch(error){
      staging.removeFromParent();
      console.warn('Ev cephesi hazırlanamadı:',error);
      return false;
    }
    mountedHouseExterior?.removeFromParent();
    mountedHouseExterior=staging;staging.visible=true;
    if(!houseModel)collisionBoxes.push(...doorBlocks);
    houseModel=true;doorPivot.visible=true;
    updateHouseDoor(0);
    return true;
  }
  function loadFallbackHouse(){
    if(requestedHouseFallback||houseModel)return;
    requestedHouseFallback=true;
    loader?.load(HOME_ASSETS.houseFallback,gltf=>loadHouse(gltf,false),undefined,()=>{});
  }
  loader?.load(HOME_ASSETS.house,gltf=>{
    if(!loadHouse(gltf,true))loadFallbackHouse();
  },undefined,loadFallbackHouse);
  function isHomePosition(position){
    return !!position&&Math.abs(position.x-plan.inside.x)<HOME_ZONE&&Math.abs(position.z-plan.inside.z)<2.95;
  }
  function waypoint(position,opts){
    if(busForActor(getBusActor()))return null;
    if(busy)return {label:HOME_ACTIONS[busy.key].hint+'…',action:null};
    const from=homeBusStopAt(plan,position);
    if(from){
      const {state,ready}=units[from];
      if(state.from===from&&['ready','boarding'].includes(state.phase)){
        if(state.seats.includes(null))return {label:'OTOBÜSE BİN',action:'board',from};
        return {label:'OTOBÜS DOLU',action:null};
      }
      if(state.phase!=='idle')return {label:'',action:null};
      if(!ready)return {label:busFailed?'OTOBÜS HİZMET DIŞI':'',action:null};
      return {label:'OTOBÜSÜ ÇAĞIR',action:'call',from};
    }
    if(houseModel){
      const door=houseDoorControl();
      // An open leaf swings beyond the frame's interaction circle. Use the
      // actual moving handle too so a player can close it from that side.
      const inReach=dist(position,doorPosition)<1.56||(!doorClosed&&dist(position,doorPosition)<1.94&&dist(position,door.handle(door.sideAt(position)))<1.88);
      if(inReach)return {label:doorClosed?'KAPIYI AÇ':'KAPIYI KAPAT',action:'door'};
    }
    if(!isHomePosition(position))return null;
    const nearest=stations.filter(s=>dist(position,s.point)<s.reach).sort((a,b)=>dist(position,a.point)-dist(position,b.point))[0];
    if(!nearest)return null;
    const key=nearest.key;
    const ready=key==='sleep'?furnishings.has('bed'):
      key==='eat'?furnishings.has('kitchen')&&furnishings.has('meal'):
      key==='drink'?furnishings.has('kitchen')&&furnishings.has('cup'):
      key==='toilet'?furnishings.has('toilet')&&wasteReady:furnishings.has(key);
    if(!ready)return {label:'EV EŞYALARI YÜKLENİYOR',action:null};
    return {label:HOME_ACTIONS[key].label,action:key};
  }
  function prompt(position,opts={}){
    const action=waypoint(position,opts);
    return action?(action.action?'[ E ] ':'')+action.label:'';
  }
  function use(position,opts={}){
    const action=waypoint(position,opts);
    if(!action)return false;
    if(!action.action)return true;
    const kind=action.action;
    if(kind==='call'||kind==='board'){
      if(isBusAuthority()){
        requestBus(kind,position,getBusActor(),opts);
      }else{
        sendBusAction(kind,units[action.from].state.trip);
      }
    }else if(kind==='door'){
      if(onDoorRequest){onDoorRequest(position);return true;}
      externalDoorProgress=null;
      if(!doorClosed&&Math.abs(position.x-doorPosition.x)<DOOR_WIDTH*.66&&Math.abs(position.z-doorPosition.z)<.54){
        notice('Kapıyı kapatmak için eşikten bir adım çekil.');return true;
      }
      doorClosed=!doorClosed;
      sound(doorClosed?'doorClose':'doorOpen');
      if(!doorClosed)notice('Kapı açılıyor. Yürüyerek içeri girebilirsin.');
    }else{
      const view=getPlayerView()||{};
      busy={key:kind,seq:++activitySeq,time:0,start:new THREE.Vector3(position.x,(position.y||0)+1.66,position.z),
        yaw:Number.isFinite(view.yaw)?view.yaw:Math.PI/2,
        pitch:Number.isFinite(view.pitch)?view.pitch:-.13};
      if(kind==='sleep'){
        busy.nightAtStart=opts.night===true;busy.floorStart={x:position.x,y:position.y||.021,z:position.z};updateSleepCamera();
      }else updateActivityCamera();
      sound(kind==='wash'?'slideStart':kind==='sleep'?'accept':'button');
    }
    return true;
  }
  function updateSleepCamera(){
    const f=sleepFrame(busy.time);
    sleepBody=homeBedMotion(busy.time,HOME_SLEEP,bedLayout,busy.floorStart,busy.yaw);
    const {eye,...look}=homeBedEye(sleepBody,busy.start,busy.yaw,busy.pitch);
    sleepCamera={position:new THREE.Vector3(eye.x,eye.y,eye.z),...look,blink:f.blink};
    if(f.morning)completeHomeSleep(busy,needs,onSleep);
  }
  let actionCamera=null,heldHouseProp=null,hiddenHouseProp=null;
  const bodyUp=new THREE.Vector3(0,1,0);
  function targetForAction(key){
    if(key==='wash')return basin;
    if(key==='toilet')return bowl;
    const {at:[x,y,z],size:[,h]}=layoutAssets[key==='eat'?'meal':'cup'];
    return gridToWorld(x,y+h*.50,z);
  }
  function updateActivityCamera(){
    const {key,time,start,yaw,pitch}=busy;
    const f=homeActivityFrame(key,time);
    const target=targetForAction(key);
    const front=target.z+.57;
    const end=new THREE.Vector3(target.x,key==='toilet'?1.61-.36*f.seat:key==='wash'?1.60:1.62,front-(f.stand||0)*.06-(f.seat||0)*.34);
    const eye=start.clone().lerp(end,f.focus);
    const look=target.clone().sub(end);
    const aimYaw=Math.atan2(-look.x,-look.z)+(key==='toilet'?Math.PI*f.turn:0);
    const fixturePitch=Math.atan2(look.y,Math.hypot(look.x,look.z))+(key==='wash'?.12:0);
    // While seated look ahead, not down into a bowl that is behind the player.
    const aimPitch=key==='toilet'?fixturePitch+(-.56-fixturePitch)*f.turn:fixturePitch;
    actionCamera={position:eye,yaw:yaw+ANGLE_DELTA(yaw,aimYaw)*f.focus,
      pitch:pitch+(aimPitch-pitch)*f.focus-(f.head||0)*.55,roll:f.roll||0,blink:0};
    if(key==='toilet'&&f.flush>0&&!busy.flushSound){
      busy.flushSound=true;sound('slideStart');
    }
    const sip=(key==='eat'&&f.t>.53||key==='drink'&&f.t>.50)?2:1;
    if((key==='eat'||key==='drink'||key==='wash')&&f.mouth>.86&&busy.mouthSound!==sip){
      busy.mouthSound=sip;
      sound(key==='eat'?'homeBite':key==='drink'?'homeSip':'slideStop');
      if(key==='eat')busy.chewAt=time+.55;
    }
    if(busy.chewAt&&time>=busy.chewAt){
      busy.chewAt=null;sound('homeChew');
    }
  }
  function clearActivityVisual(){
    actionCamera=null;fxRoot.visible=false;
    if(toiletLid)toiletLid.node.quaternion.copy(toiletLid.rest);
    if(hiddenHouseProp)hiddenHouseProp.visible=true;
    hiddenHouseProp=null;
    heldHouseProp?.removeFromParent();heldHouseProp=null;
  }
  function wristArm(anchor,arm,target,elbow){
    anchor.position.copy(target);
    const along=target.clone().sub(elbow);
    arm.position.copy(elbow).lerp(target,.5);
    const span=arm.geometry.parameters?.height??.62;
    arm.scale.y=Math.max(.016,along.length())/span;
    if(along.lengthSq()>1e-6)arm.quaternion.setFromUnitVectors(bodyUp,along.normalize());
  }
  function updateActivityVisual(){
    const key=busy?.key;
    if(!key||key==='sleep'){if(heldHouseProp||fxRoot.visible&&!remoteFixtures)clearActivityVisual();return;}
    const f=homeActivityFrame(key,busy.time);
    const rig=handRig(),camera=rig?.camera,hands=rig?.hands;
    if(!camera||!hands)return;
    camera.updateWorldMatrix(true,false);
    const target=targetForAction(key);
    const rightRest=new THREE.Vector3(.37,-.65,-.49),leftRest=new THREE.Vector3(-.36,-.66,-.49);
    const rightElbow=new THREE.Vector3(.51,-.80,-.41),leftElbow=new THREE.Vector3(-.51,-.80,-.41);
    const right=rightRest.clone(),left=leftRest.clone();
    const mouth=new THREE.Vector3(HOME_VIEW_LIPS.x,HOME_VIEW_LIPS.y,HOME_VIEW_LIPS.z);
    const reach=camera.worldToLocal(target.clone());
    let pose=null,rinse=null,palmGrip=0;
    if(key==='eat'||key==='drink'){
      const object=furnishings.get(key==='eat'?'meal':'cup');
      pose=homeHandheldPose(key,reach,mouth,f);
      const wrist=new THREE.Vector3(pose.wrist.x,pose.wrist.y,pose.wrist.z);
      // At the hand-off use the same centered/grounded, authored mesh as
      // observers. From that frame onward only the hand owns its transform.
      right.lerp(wrist,pose.taking?1:pose.reach);
      palmGrip=pose.taking?1:pose.reach*.36;
      if(key==='drink')left.lerp(new THREE.Vector3(pose.center.x-.115,pose.center.y-.03,pose.center.z+.093),f.freeHand*.75);
      else {
        left.lerp(new THREE.Vector3(reach.x-.20,reach.y+.07,reach.z+.095),f.freeHand*.66);
        left.lerp(mouth.clone().add(new THREE.Vector3(-.076,-.052,.03)),f.wipe);
      }
      rightElbow.y+=.19*f.mouth;rightElbow.z+=.085*f.mouth;
      leftElbow.y+=.19*(f.wipe||0);
      if(object&&pose.taking&&!heldHouseProp){
        heldHouseProp=createRemoteActivityProp(key);
        if(heldHouseProp){
          heldHouseProp.name=key==='eat'?'Sandwich supported by the right hand':'Cup lifted in the right hand';
          camera.add(heldHouseProp);hiddenHouseProp=object;object.visible=false;
        }
      }
      if(heldHouseProp){
        const offset=pose.centerFromWrist;
        heldHouseProp.position.copy(right).add(new THREE.Vector3(offset.x,offset.y,offset.z));
        if(hands.nativeArms){
          heldHouseProp.position.x*=key==='eat'?.54:.63;
          heldHouseProp.position.z=Math.min(-.295,heldHouseProp.position.z);
        }
        heldHouseProp.scale.setScalar(pose.scale);
        heldHouseProp.rotation.set(pose.angle,0,0);
        heldHouseProp.visible=pose.taking;
        if(key==='drink'&&object&&!pose.taking)object.visible=true;
      }
    }else if(key==='wash'){
      const wash=homeWashTargets(reach,mouth,f);
      right.lerp(new THREE.Vector3(wash.right.x,wash.right.y,wash.right.z),wash.reach);
      left.lerp(new THREE.Vector3(wash.left.x,wash.left.y,wash.left.z),wash.reach);
      palmGrip=wash.scoop;
      rinse={point:camera.localToWorld(right.clone().lerp(left,.5).add(new THREE.Vector3(0,.025,-.055))),
        mouth:camera.localToWorld(mouth.clone())};
    }else if(key==='toilet'){
      const hinge=camera.worldToLocal(target.clone().add(new THREE.Vector3(.16,.26,-.19)));
      const flush=camera.worldToLocal(target.clone().add(new THREE.Vector3(-.11,.42,-.27)));
      right.lerp(hinge,f.lidHand*.9).lerp(flush,f.flushHand);
      right.lerp(new THREE.Vector3(.23,-.44,-.40),f.brace*.82);
      left.lerp(new THREE.Vector3(-.23,-.44,-.41),f.brace*.82);
    }
    wristArm(hands.rightAnchor,hands.rightArm,right,rightElbow);
    wristArm(hands.leftAnchor,hands.leftArm,left,leftElbow);
    hands.rightAnchor.rotation.set(pose?pose.angle*(key==='drink'?1:.62):key==='wash'?-.51*palmGrip:0,0,key==='wash'?-.58*palmGrip:0);
    hands.leftAnchor.rotation.set(key==='wash'?-.66*palmGrip:0,0,key==='wash'?.56*palmGrip:0);
    if(hands.rightGripHand&&hands.rightOpenHand){
      hands.rightGripHand.visible=palmGrip>.32;
      hands.rightOpenHand.visible=palmGrip<=.32;
      hands.rightGripHand.rotation.set(key==='wash'?-.77*palmGrip:0,0,0);
    }
    if(hands.leftHoldHand&&key==='wash')hands.leftHoldHand.rotation.set(-.46*palmGrip,.16,0);
    hands.nativeHome={key,scoop:palmGrip,held:Boolean(pose?.taking),prop:heldHouseProp,
      ...(key==='wash'?{sink:target,lips:camera.localToWorld(mouth.clone()),phase:f.t,
        reach:homeContactBeat('wash',f.t).reach,transfer:homeContactBeat('wash',f.t).transfer}:null)};
    if(key==='wash'&&hands.nativeArms){
      // The source target was inside the basin. Keep the wrist behind and
      // above the lip while the cupped fingers dip under the running water.
      const fwd=camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
      const lift=.11*(1-(f.mouth||0));
      for(const anchor of [hands.leftAnchor,hands.rightAnchor]){
        const world=camera.localToWorld(anchor.position.clone());
        world.y=Math.max(world.y,basin.y+lift);
        world.addScaledVector(fwd,-.044*(1-(f.mouth||0)));
        anchor.position.copy(camera.worldToLocal(world));
      }
    }
    fxRoot.visible=key==='wash'||key==='toilet';
    if(key==='wash')paintRinse(f,rinse);
    else{stream.visible=false;for(const drop of droplets)drop.visible=false;}
    if(key==='toilet')paintToilet(f);
  }
  function paintRinse(f,rinse){
    waste.visible=flowRing.visible=false;
    const beat=homeContactBeat('wash',f.t);
    stream.visible=f.stream;
    const streamEnd=rinse?.point&&beat.catchWater?rinse.point:basin;
    if(stream.visible){
      const axis=streamEnd.clone().sub(faucet);
      if(axis.lengthSq()>1e-7){
        stream.quaternion.setFromUnitVectors(bodyUp,axis.clone().normalize());
        stream.scale.y=axis.length();stream.position.copy(faucet).lerp(streamEnd,.5);
      }
    }
    for(const [i,drop] of droplets.entries()){
      drop.visible=false;
      if(rinse?.point&&beat.water){
        drop.visible=true;drop.position.copy(rinse.point).add(new THREE.Vector3(
          Math.sin(i*2.4)*.037,(i%3)*.011,Math.cos(i*2.4)*.033));
      }else if(rinse?.mouth&&beat.spit>0&&beat.spit<1){
        const q=clamp(beat.spit*1.48-i*.065,0,1);
        drop.visible=q>0&&q<1;drop.position.copy(rinse.mouth).lerp(basin,q);
        drop.position.y+=Math.sin(q*Math.PI)*.17;
        drop.position.x+=Math.sin(i*2.1)*.058*q;
      }
    }
  }
  function paintToilet(f){
    if(toiletLid){
      const opening=f.lid??homePerformance('toilet',f.t).lid;
      toiletLid.node.quaternion.copy(toiletLid.rest)
        .multiply(new THREE.Quaternion().slerp(toiletLid.open,opening));
    }
    waste.visible=f.waste>0&&f.flush<1;
    if(waste.visible){
      waste.position.copy(bowl);
      waste.position.y+=.26*(1-f.waste)**2-.25*f.flush*f.flush;
      waste.rotation.y=f.waste*2.1+f.flush*10;
      waste.scale.setScalar(1-.82*f.flush);
    }
    flowRing.visible=f.flush>0&&f.flush<1;
    if(flowRing.visible){
      flowRing.position.copy(bowl);flowRing.position.y-=.02;
      flowRing.rotation.z=f.flush*13;flowRing.scale.setScalar(1+.46*Math.sin(f.flush*Math.PI));
    }
  }
  function syncRemoteCounterProps(eating,drinking){
    for(const [key,hidden] of [['meal',eating],['cup',drinking]]){
      const prop=furnishings.get(key);
      if(prop&&prop!==hiddenHouseProp)prop.visible=!hidden;
    }
  }
  let remoteFixtures=false;
  function updateRemoteActivityEffects(f){
    if(busy){remoteFixtures=false;return;}
    if(!f){
      if(remoteFixtures)clearActivityVisual();
      remoteFixtures=false;return;
    }
    remoteFixtures=true;fxRoot.visible=true;
    for(const drop of droplets)drop.visible=false;
    if(f.key==='toilet'){
      stream.visible=false;paintToilet(f);
    }else{
      if(toiletLid)toiletLid.node.quaternion.copy(toiletLid.rest);
      waste.visible=flowRing.visible=false;
      paintRinse(f,f.rinse);
    }
  }
  function rangeLift(t,inStart,inEnd,outStart,outEnd){
    return ease(clamp((t-inStart)/(inEnd-inStart),0,1))*(1-ease(clamp((t-outStart)/(outEnd-outStart),0,1)));
  }
  function finishAction(key){
    if(key==='sleep'){
      sleepCamera=sleepBody=null;
      notice('Uyandın. Enerjin doldu.');
    }else{
      clearActivityVisual();
      applyHomeAction(needs,key);
      const info={eat:'Yemek yedin. Açlığın geçti.',drink:'Su içtin. Susuzluğun geçti.',
        toilet:'Sifonu çektin. Şimdi ellerini yıka.',wash:'Ellerini yıkadın ve ağzını çalkaladın.'};
      notice(info[key]);sound(key==='toilet'?'slideEnd':'accept');
    }
  }
  function passengerPose(actor){
    const unit=busForActor(actor);
    if(!unit||!unit.group.visible)return null;
    const {state,group,scale}=unit;
    const slot=state.phase==='alighting'?activeExitSlot(unit,actor):state.seats.indexOf(actor);
    if(slot<0)return null;
    const chair=HOME_BUS_SEATS[slot],start=state.boardStarts[slot];
    const frame=playerTransitFrame(chair,state.phase,unit.elapsed-(state.phase==='boarding'?(start?.at??0):0),slot,
      start?.origin,HOME_DURATIONS.departure-(start?.at??0));
    group.updateWorldMatrix(true,false);
    const at=v=>seat.set(v.x*scale,v.y*scale,v.z*scale).clone().applyMatrix4(group.matrixWorld);
    const floor=at(frame.at),position=at(frame.eye);
    if(frame.at.y<.06){
      const lift=Math.max(-.12,groundAt(floor.x,floor.z)??0);
      floor.y+=lift;position.y+=lift;
    }
    return {...frame,position,floor,cushion:at(frame.cushion),rail:at(frame.rail),
      lapLeft:at(frame.lapLeft),lapRight:at(frame.lapRight),
      yaw:group.rotation.y+frame.yaw,direction:unit.from};
  }
  function travelFrame(unit,elapsed,result){
    const {state,from}=unit,{phase}=state;
    const dock=unit.docks;
    let route=null,t=0;
    if(phase==='approach'){
      const progress=clamp(elapsed/HOME_DURATIONS.approach,0,1);
      route=routes[from+':false'];t=1-(1-progress)**1.5;
    }else if(phase==='riding'&&state.service){
      const leg=busRideSegment(elapsed);
      route=routes[from+':'+leg.key];t=leg.t;
      if(!route){result.set(dock.mid.x,0,dock.mid.z);return {yaw:dock.toward*Math.PI/2,route:null,t:0};}
    }else if(phase==='riding'){
      route=routes[from+':true'];
      const progress=clamp(elapsed/HOME_DURATIONS.ride,0,1);
      t=.18*progress+.82*ease(progress);
    }else if(phase==='leaving'){
      route=routes[from+':leave'];t=ease(clamp(elapsed/BUS_SERVICE.leave,0,1));
    }
    if(route)return {yaw:route.sample(t,result),route,t};
    const target=['alighting','leaving'].includes(phase)?dock.destination:dock.origin;
    result.set(target.x,0,target.z);
    return {yaw:dock.toward*Math.PI/2,route:null,t:0};
  }
  function updateBusVisual(unit){
    const {state,group,lamps}=unit;
    group.visible=unit.ready&&state.phase!=='idle';
    if(!group.visible){lamps.update(false);unit.wheelX=unit.wheelZ=null;return;}
    const {yaw,route,t}=travelFrame(unit,unit.elapsed,point);
    group.position.copy(point);group.rotation.y=yaw;
    let steering=0;
    if(route){
      const before=route.sample(Math.max(0,t-.0125),sampleBehind),after=route.sample(Math.min(1,t+.0125),sampleAhead);
      steering=busSteeringAngle(before,after,Math.min(1,t*18,(1-t)*18));
    }
    if(unit.wheelX!==null){
      const distance=Math.hypot(group.position.x-unit.wheelX,group.position.z-unit.wheelZ);
      if(distance<21)unit.wheelTravel+=distance*2.72;
    }
    unit.wheelX=group.position.x;unit.wheelZ=group.position.z;
    unit.cabin.update(steering,busDoorAmount(state,unit.elapsed),unit.wheelTravel);
    lamps.update(true);
  }
  function updateFleetVisual(){
    for(const unit of fleet)updateBusVisual(unit);
    const beforeRide=rideCamera;
    rideCamera=passengerPose(getBusActor());
    if(rideCamera){
      const {floor,yaw}=rideCamera;
      teleport({x:floor.x,y:floor.y,z:floor.z,yaw},{riding:true});
    }else if(beforeRide?.phase==='alighting'){
      teleport({...beforeRide.floor,yaw:beforeRide.yaw},{riding:false});
    }
  }
  function frameActor(unit,cue,index){
    const {docks,group,scale}=unit,seat=BUS_NPCS[index].seat;
    const worldBus={x:group.position.x,z:group.position.z,yaw:group.rotation.y};
    const dock={...(docks[cue.dock]||docks.origin),yaw:docks.toward*Math.PI/2};
    const pose=busNpcCabinFrame(seat,cue.mode==='complete'?{mode:'exit',amount:1}:cue,index);
    const location=cue.mode==='seated'?worldBus:dock;
    const p=cabinPoint(pose.at,location,scale);
    const ground=pose.at.y<.06?Math.max(-.12,groundAt(p.x,p.z)??0):0;
    const cushion=cabinPoint({x:seat.x,y:seat.cushionY,z:seat.z},worldBus,scale);
    const grips=index===0&&unit.cabin?[1,-1].map(side=>unit.cabin.grip(side,new THREE.Vector3())):null;
    return {x:p.x,y:p.y+ground,z:p.z,yaw:location.yaw+pose.yaw,cushion,seat,
      walk:pose.walking,sit:pose.sit,duck:pose.at.y>=.63&&cue.mode!=='seated'?(1-pose.sit)*.85:0,grips};
  }
  const marketStages={wait:'waiting',board:'board',seated:'onboard',exit:'alight',complete:'finished'};
  function crossingVehicles(){
    const vehicles=[];
    for(const unit of fleet){
      if(!unit.group.visible||Math.abs(unit.group.position.z-plan.roadZ)>7.2)continue;
      const {x,z}=unit.group.position,yaw=unit.group.rotation.y,c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw));
      vehicles.push({x,z,direction:unit.from==='station'?-1:1,
        halfX:c*unit.halfWidth+s*unit.halfLength,halfZ:s*unit.halfWidth+c*unit.halfLength});
    }
    return vehicles;
  }
  function marketBusStop(direction){
    const unit=Object.hasOwn(units,direction)?units[direction]:null;if(!unit)return null;
    const origin=direction==='station'?plan.stationStop:plan.homeStop;
    const destination=direction==='station'?plan.homeArrival:plan.stationArrival;
    return {origin:{...origin},destination:{...destination},id:unit.state.trip,stage:unit.state.phase,elapsed:unit.elapsed};
  }
  function marketBusPassenger(direction,slot){
    const unit=units[direction];if(!unit?.group.visible)return null;
    const cue=busMarketPassengerCue(unit.state,unit.elapsed,slot);
    return cue?{id:unit.state.trip,direction,stage:marketStages[cue.mode],...frameActor(unit,cue,slot+2)}:null;
  }
  function reserveMarketBusPassenger(direction,slot){
    const unit=Object.hasOwn(units,direction)?units[direction]:null;
    if(!isBusAuthority()||!unit||![0,1].includes(slot)||!unit.state.service||
       !['approach','ready','boarding'].includes(unit.state.phase))return false;
    const mask=1<<slot;
    if(!(unit.state.marketMask&mask)){unit.state.marketMask|=mask;onBusChange();}
    return true;
  }
  let nextBusClone=0;
  // Use squared distances for rider visibility and a much smaller range
  // for people behind translucent glass. Outdoor boarding actors keep
  // their full range and all riders retain identical authoritative paths.
  function crowdNear(viewer,x,z,radius){
    if(!viewer)return true;
    const dx=viewer.x-x,dz=viewer.z-z;
    return dx*dx+dz*dz<radius*radius;
  }
  function lateBusPose(now,dt,viewer){
    const mounted=busForActor(getBusActor());
    for(const unit of fleet){
      if(unit.ready&&now>=nextBusClone&&now>=unit.loadAt&&unit.crowd.some(o=>!o)){
        nextBusClone=now+100;
        unit.loadAt=now+680;
        const i=unit.crowd.findIndex(o=>!o), actor=createBusActor(BUS_NPCS[i].ids);
        if(actor){prepareBusActorCulling(actor);actor.name=BUS_NPCS[i].name+' · '+unit.from;actor.visible=false;unit.crowd[i]=actor;warmBusPrograms(actor);}
      }
      for(let i=0;i<unit.crowd.length;i++){
        const actor=unit.crowd[i];
        if(!actor)continue;
        const reserved=i>=2&&(unit.state.marketMask&(1<<(i-2)));
        const cue=unit.group.visible&&!reserved?busPassengerCue(unit.state,unit.elapsed,i):null;
        if(!cue){actor.visible=false;continue;}
        const seated=cue.mode==='seated';
        const radius=seated?(mobile?15:25):(mobile?34:65);
        const docks=seated?null:unit.docks;
        const anchor=docks?(docks[cue.dock]||docks.origin):unit.group.position;
        // All rider paths are within 20m of their dock/bus. Skip pose math
        // before terrain sampling or steering-wheel transforms when far away.
        const localRider=mounted===unit;
        if(!localRider&&!crowdNear(viewer,anchor.x,anchor.z,radius+(seated?3.5:20))){
          actor.visible=false;continue;
        }
        const frame=frameActor(unit,cue,i);
        const near=localRider||crowdNear(viewer,frame.x,frame.z,radius);
        actor.visible=near;
        if(near)poseBusActor(actor,frame,dt);
      }
    }
  }
  function disembark(previous){
    const slot=previous.seats.indexOf(getBusActor());
    if(slot<0||!previous.from)return;
    const landing=previous.from==='station'?plan.homeArrival:plan.stationArrival;
    const sign=previous.from==='station'?-1:1;
    teleport({...landing,x:landing.x+(slot%2)*1.12,z:landing.z+Math.floor(slot/2)*sign*.91,yaw:0},{riding:false});
    rideCamera=null;
  }
  function requestBus(action,position,actor,opts={},trip){
    if(!isBusAuthority())return 'unavailable';
    const from=homeBusStopAt(plan,position),unit=units[from];
    if(!unit||!actor)return 'unavailable';
    const now=performance.now(),{state}=unit;
    if(state.phase!=='idle')tickBus(now);
    const existing=busForActor(actor);
    if(existing)return existing===unit&&action==='board'?'boarded':'unavailable';
    if(action==='call'){
      const status=startHomeBus(state,from,{...opts,publicService:true,modelReady:unit.ready,service:true});
      if(status==='waiting'){
        unit.elapsed=0;lastBusFrame=now;updateFleetVisual();
        if(actor===getBusActor()){sound('button');notice('Otobüs geliyor.');}
        onBusChange();
      }
      return status;
    }
    if(action!=='board'||state.from!==from||(trip!==undefined&&trip!==state.trip)||!unit.ready)return 'unavailable';
    const first=state.phase==='ready';
    unit.group.updateWorldMatrix(true,false);
    const origin=unit.group.worldToLocal(new THREE.Vector3(position.x,Number.isFinite(position.y)?position.y:0,position.z))
      .multiplyScalar(1/unit.scale);
    if(!boardHomeBus(state,true,actor,origin))return 'unavailable';
    if(first)lastBusFrame=now;
    unit.elapsed=state.elapsed;updateFleetVisual();
    if(actor===getBusActor())sound('accept');
    onBusChange();
    return 'boarded';
  }
  function snapshotBus(){
    return {version:2,services:Object.fromEntries(fleet.map(unit=>[unit.from,homeBusSnapshot(unit.state)]))};
  }
  function syncBus(raw){
    if(!raw||isBusAuthority())return;
    const own=getBusActor(),beforeUnit=busForActor(own);
    for(const unit of fleet){
      const packet=raw.version===2?raw.services?.[unit.from]:raw.from===unit.from?raw:null;
      if(!packet||packet.phase!=='idle'&&packet.from!==unit.from)continue;
      const previous=homeBusSnapshot(unit.state),same=dockKey(previous);
      if(!syncHomeBusSnapshot(unit.state,packet))continue;
      if(previous.trip===unit.state.trip&&previous.seats.includes(own)&&
         (unit.state.phase==='idle'&&unit.state.arrivedFrom))disembark(previous);
      unit.elapsed=same!==dockKey(unit.state)||unit.state.crossingHold?unit.state.elapsed:Math.max(unit.elapsed,unit.state.elapsed);
    }
    const seen=new Set();
    for(const unit of fleet)for(const [i,id] of unit.state.seats.entries()){
      if(!id)continue;
      if(seen.has(id))unit.state.seats[i]=null;else seen.add(id);
    }
    if(!beforeUnit&&busForActor(own))sound('accept');
    updateFleetVisual();
  }
  function resetBus(){
    const unit=busForActor(getBusActor());
    if(unit)teleport({...(unit.state.phase==='alighting'?unit.docks.destination:idleCheckpoint(unit.from)),yaw:0},{riding:false});
    for(const u of fleet){
      Object.assign(u.state,homeTravelState());u.elapsed=u.idle=u.wheelTravel=0;
    }
    rideCamera=null;lastBusFrame=null;updateFleetVisual();
  }
  function crossingSafeStep(unit,dt){
    const {state}=unit;
    if(!['approach','riding','leaving'].includes(state.phase)||!routes[unit.from+':false'])return {dt,hold:false};
    const proposed=Math.min(busDuration(state),state.elapsed+dt);
    const start=travelFrame(unit,state.elapsed,travelStart);
    travelFrame(unit,proposed,travelEnd);
    const dir=unit.from==='station'?-1:1;
    const meters=(travelEnd.x-travelStart.x)*dir;
    if(meters<.00001)return {dt,hold:false};
    const allowed=limitBusTravel({x:travelStart.x,z:travelStart.z,dir,yaw:start.yaw,kind:'bus',halfLength:3.05},meters);
    if(!Number.isFinite(allowed)||allowed>=meters-.0001)return {dt,hold:false};
    if(allowed<=1e-5)return {dt:0,hold:true};
    // Reduce only the host's ride clock. All rider and external passenger
    // positions then replay the identical held frame on guests.
    const goal=Math.abs(allowed),x0=travelStart.x;
    let lo=state.elapsed,hi=proposed;
    for(let n=0;n<13;n++){
      const mid=(lo+hi)*.5;travelFrame(unit,mid,travelEnd);
      if((travelEnd.x-x0)*dir<=goal)lo=mid;else hi=mid;
    }
    return {dt:lo-state.elapsed,hold:true};
  }
  function tickBus(now){
    const dt=lastBusFrame==null?0:clamp((now-lastBusFrame)/1000,0,.25);
    lastBusFrame=now;
    let changed=false;
    for(const unit of fleet){
      const {state}=unit;
      if(isBusAuthority()){
        if(state.phase!=='idle'){
          unit.idle=0;
          const safe=crossingSafeStep(unit,dt);
          if(safe.hold!==state.crossingHold){state.crossingHold=safe.hold;changed=true;}
          const before=state.phase==='riding'&&state.elapsed+safe.dt>=busDuration(state)?homeBusSnapshot(state):null;
          const event=stepHomeBus(state,safe.dt);
          if(before&&event?.event==='arrived')disembark(before);
          changed=changed||Boolean(event);
        }else if(unit.ready&&canRunService()){
          unit.idle+=dt;
          const first=state.trip===0;
          if(unit.idle>=(unit.from==='station'?(first?4.1:11.8):(first?6.0:14.4))){
            changed=startHomeBus(state,unit.from,{automatic:true,modelReady:true})==='waiting'||changed;
            unit.idle=0;
          }
        }
        unit.elapsed=state.elapsed;
      }else if(state.phase!=='idle'){
        const ahead=Math.min(.16,Math.max(0,unit.elapsed-state.elapsed+dt));
        unit.elapsed=state.elapsed+(state.crossingHold?0:crossingSafeStep(unit,ahead).dt);
      }
    }
    if(fleet.some(u=>u.state.phase!=='idle'||u.group.visible))updateFleetVisual();
    if(changed)onBusChange();
  }
  function tick(seconds,position){
    const dt=clamp(Number.isFinite(seconds)?seconds:0,0,.25);
    needs.energy=Math.max(0,needs.energy-dt*.09);
    needs.food=Math.max(0,needs.food-dt*.13);
    needs.water=Math.max(0,needs.water-dt*.19);
    needs.toilet=Math.min(100,needs.toilet+dt*.12);
    updateHouseDoor(dt);
    if(busy){
      if(position&&!isHomePosition(position)){busy=null;sleepCamera=sleepBody=null;clearActivityVisual();}
      else{
        busy.time+=dt;
        if(busy.key==='sleep')updateSleepCamera();else updateActivityCamera();
        if(busy.time>=HOME_ACTIONS[busy.key].duration){
          const finished=busy.key;busy=null;finishAction(finished);
        }
      }
    }
  }
  function checkpoint(position){
    const riding=busForActor(getBusActor());
    const save=riding?(riding.state.phase==='alighting'?riding.docks.destination:idleCheckpoint(riding.from)):position;
    return {x:save.x,y:save.y??0,z:save.z};
  }
  return {
    tick,tickBus,lateBusPose,prompt,use,checkpoint,isHomePosition,updateActivityVisual,updateRemoteActivityEffects,syncRemoteCounterProps,
    activityLocators,createRemoteActivityProp,setHouseDoor,houseDoorControl,
    readRemoteActivity:(packet,position)=>sanitizeHomeActivity(packet,position,stationPoints),
    snapshotActivity:()=>busy?{key:busy.key,seq:busy.seq,elapsed:busy.time}:null,
    requestBus,syncBus,resetBus,passengerPose,snapshotBus,crossingVehicles,marketBusStop,marketBusPassenger,reserveMarketBusPassenger,
    releaseBusSeat:actor=>fleet.some(unit=>releaseHomeBusSeat(unit.state,actor)),
    get busReady(){return busModel;},
    get boarding(){return fleet.some(unit=>unit.state.phase==='boarding');},
    get stage(){return fleet.find(unit=>unit.state.phase!=='idle')?.state.phase??'idle';},
    isBedPosition(position){return dist(position,stations[0].point)<=1.42&&isHomePosition(position);},
    get riding(){return Boolean(busForActor(getBusActor()));},
    get sleeping(){return busy?.key==='sleep';},
    get rideCamera(){return rideCamera;},
    get sleepCamera(){return sleepCamera;},
    get sleepBody(){return sleepBody;},
    walkFloorAt(x,z){
      return Math.abs(x-plan.inside.x)<12*ROOM_X*.5&&Math.abs(z-plan.inside.z)<9.1*ROOM_Z*.5?.021:undefined;
    },
    get actionCamera(){return actionCamera;},
    get furnitureReady(){return [...furnishings.keys()];},
    get houseDoorOpen(){return !doorClosed;},
    get needs(){return {...needs};},
    setNeeds(raw){needs=normalizeHomeNeeds(raw);},
    get action(){return busy?.key||null;},
    get points(){return {stationStop:{...plan.stationStop},stationArrival:{...plan.stationArrival},homeStop:{...plan.homeStop},homeArrival:{...plan.homeArrival},midStation:{...plan.midStation},midHome:{...plan.midHome},exterior:{...plan.exterior},
      entry:{...houseEntry},interior:{...entryInside},exit:{...exitInside},
      stations:Object.fromEntries(stations.map(s=>[s.key,{...s.point}]))};},
  };
}
