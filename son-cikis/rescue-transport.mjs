// One host-authored itinerary for both incidents. Clients sample the same route
// and phase independently of their camera, frame rate or room latency.
const flat=(a,b)=>Math.hypot(b.x-a.x,b.z-a.z);
const clamp=n=>Math.max(0,Math.min(1,n));
const ease=n=>{const t=clamp(n);return t*t*(3-2*t);};
const mix=(a,b,u)=>({x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u,z:a.z+(b.z-a.z)*u});
const shift=(p,dx,dz,y=0)=>({x:p.x+dx,y:p.y+y,z:p.z+dz});
const point=p=>p&&['x','y','z'].every(k=>Number.isFinite(p[k])&&Math.abs(p[k])<50000)?
  {x:p.x,y:p.y,z:p.z}:null;
const pathOf=rows=>{
  if(!Array.isArray(rows)||rows.length<2||rows.length>28)return null;
  const path=rows.map(point);return path.every(Boolean)?path:null;
};
const routeCache=new WeakMap();
function route(path){
  if(routeCache.has(path))return routeCache.get(path);
  const parts=[];let total=0;
  for(let i=1;i<path.length;i++){
    const from=path[i-1],to=path[i],length=flat(from,to);
    if(length>.001){parts.push({from,to,length,at:total,yaw:Math.atan2(to.x-from.x,to.z-from.z)});total+=length;}
  }
  const value={parts,total};routeCache.set(path,value);return value;
}
function sample(path,t){
  const {parts,total}=route(path),d=clamp(t)*total;
  const i=parts.findIndex(p=>d<p.at+p.length),idx=i<0?parts.length-1:i,p=parts[idx];
  if(!p)return {...path[0],distance:0,yaw:0};
  const u=clamp((d-p.at)/p.length);
  let yaw=p.yaw;
  const blend=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
  if(idx>0&&u<.14)yaw=blend(parts[idx-1].yaw,yaw,.5+.5*u/.14);
  if(idx<parts.length-1&&u>.86)yaw=blend(yaw,parts[idx+1].yaw,.5*(u-.86)/.14);
  return {...mix(p.from,p.to,u),yaw,distance:d};
}
export function makeRescueTransportPlan({victim,road,door,destination,spaceAt=(x,z)=>victim.y,footLink}){
  if(!point(victim)||!point(destination)||!point(door)||!Number.isFinite(door.yaw)||
     !Number.isFinite(road?.z))return null;
  const floor=(x,z)=>{const y=spaceAt(x,z);return {x,y:Number.isFinite(y)?y:victim.y,z};};
  const dir=victim.x>=door.x?-1:1,side=victim.z<=road.z?-1:1;
  const z=road.z+side*((road.width||8)*.5+1.45),lane=road.z+(dir===1?1:-1)*(road.width||8)*.25;
  const park=floor(victim.x+dir*4.4,z),rear=floor(park.x-dir*2.64,park.z);
  const arrive=[floor(park.x-dir*26,lane),floor(park.x-dir*8,lane),floor(park.x-dir*3,z),park];
  const gate=floor(door.x+Math.sin(door.yaw)*3.8,door.z+Math.cos(door.yaw)*3.8);
  const drop=floor(door.x-Math.cos(door.yaw)*4.0+Math.sin(door.yaw)*7.2,
    door.z+Math.sin(door.yaw)*4.0+Math.cos(door.yaw)*7.2);
  const dropRear=floor(drop.x-Math.sin(door.yaw+Math.PI)*2.64,drop.z-Math.cos(door.yaw+Math.PI)*2.64);
  const stationLane=floor(drop.x-dir*9,lane);
  const drive=[park,floor(park.x+dir*3,z),floor(park.x+dir*8,lane),stationLane,
    floor(drop.x,road.z-(road.width||8)*.5-1.5),floor(drop.x,drop.z+5.8),drop];
  const exit=[drop,floor(drop.x,drop.z-1.4),gate,floor(gate.x,gate.z+10),floor(drop.x-10,lane)];
  const rearToVictim=(footLink?.(rear,victim)||[victim]).map(p=>floor(p.x,p.z));
  const pickup=[rear,...rearToVictim.slice(0,25)];
  pickup[pickup.length-1]={...victim};
  const gateRoute=(footLink?.(dropRear,gate)||[gate]).map(p=>floor(p.x,p.z));
  const threshold={x:door.x,y:destination.y,z:door.z},routeInside=[dropRear,...gateRoute.slice(0,23),threshold,{...destination}];
  return readRescueTransportPlan({arrive,pickup,drive,inside:routeInside,exit,door:threshold});
}
const validated=new WeakMap();
export function readRescueTransportPlan(raw){
  if(!raw||typeof raw!=='object')return null;
  if(validated.has(raw))return validated.get(raw);
  const arrive=pathOf(raw.arrive),pickup=pathOf(raw.pickup),drive=pathOf(raw.drive),inside=pathOf(raw.inside),exit=pathOf(raw.exit),door=point(raw.door);
  if(!arrive||!pickup||!drive||!inside||!exit||!door)return null;
  if(flat(arrive.at(-1),drive[0])>.15||flat(drive.at(-1),exit[0])>.15||
      [arrive,pickup,drive,inside,exit].some(p=>route(p).total>2500))return null;
  const plan={arrive,pickup,drive,inside,exit,door};
  validated.set(raw,plan);validated.set(plan,plan);
  return plan;
}
const timingsByPlan=new WeakMap();
export function rescueTimings(packet){
  const p=packet?.rescue;if(!p)return null;
  const dealer=packet.source==='dealer',key=dealer?'dealer':'road';
  const cached=timingsByPlan.get(p)||{};
  if(cached[key])return cached[key];
  const first=dealer?1250:1460;
  const depart=3650,driveTo=depart+Math.max(2500,route(p.arrive).total/10*1000);
  const reach=driveTo+550+route(p.pickup).total/2.9*1000;
  const lift=reach+3000,carry=lift+2900,board=carry+route(p.pickup).total/2.45*1000;
  const leave=board+800,park=leave+Math.max(2200,route(p.drive).total/13*1000);
  const unload=park+650,place=unload+route(p.inside).total/2.4*1000,stand=place+3000;
  const crewExit=stand+route(p.inside).total/2.7*1000;
  const end=crewExit+Math.max(2000,route(p.exit).total/9*1000);
  cached[key]={first,depart,driveTo,reach,lift,carry,board,leave,park,unload,place,stand,crewExit,end};
  timingsByPlan.set(p,cached);
  return cached[key];
}
const u=(age,a,b)=>clamp((age-a)/Math.max(1e-6,b-a));
export const RESCUE_DECK=Object.freeze({
  halfWidth:.34,halfLength:1,crewEnd:1.25,bodyBuffer:.20,sideClear:1.10,
  carryHeight:1.04,parkedHeight:.49,patientRoot:.12,footOffset:.78
});
const bed=RESCUE_DECK;
const tail=(p,length)=>ease(clamp(1-(route(p).total-length)/2.3));
// Route the crew around (never through) the stretcher's padded footprint.
function clearCrew(point,center,heading,safeSide){
  const c=Math.cos(heading),s=Math.sin(heading);
  const dx=point.x-center.x,dz=point.z-center.z;
  let lateral=dx*c-dz*s;
  const along=dx*s+dz*c;
  if(Math.abs(along)<bed.halfLength+bed.bodyBuffer&&Math.abs(lateral)<bed.halfWidth+bed.bodyBuffer)
    lateral=(Math.sign(lateral)||safeSide)*(bed.halfWidth+bed.bodyBuffer);
  return {x:center.x+lateral*c+along*s,y:point.y,z:center.z-lateral*s+along*c};
}
export function sharedRescueFrame(packet,age){
  const plan=packet?.rescue,t=rescueTimings(packet);
  if(!t||!Number.isFinite(age)||age<0||age>=t.end)return null;
  const v=packet.victim;
  const vanPath=age<t.leave?plan.arrive:age<t.crewExit?plan.drive:plan.exit;
  const vanT=age<t.leave?ease(u(age,t.depart,t.driveTo)):age<t.crewExit?ease(u(age,t.leave,t.park)):ease(u(age,t.crewExit,t.end));
  const routeVan=sample(vanPath,vanT);
  const parked=age>=t.driveTo&&age<t.leave||age>=t.park&&age<t.crewExit;
  const van={...routeVan,visible:age>=t.depart,arrived:parked,park:age<t.leave?plan.arrive.at(-1):plan.drive.at(-1),
    direction:Math.sign(Math.sin(routeVan.yaw))||1,
    doors:age<t.leave?ease(u(age,t.driveTo,t.driveTo+400))*(1-ease(u(age,t.board,t.leave))):
      ease(u(age,t.park,t.unload))*(1-ease(u(age,t.crewExit-550,t.crewExit)))};
  const onRoad=age>=t.board&&age<t.unload;
  const intoMarket=age>=t.unload&&age<t.place;
  const dropping=age>=t.place&&age<t.stand;
  const goingBack=age>=t.stand;
  const returning=age>=t.carry&&age<t.board;
  const pickupP=returning?sample(plan.pickup,1-u(age,t.carry,t.board)):sample(plan.pickup,u(age,t.driveTo+550,t.reach));
  const reverse=returning||goingBack;
  const insideP=intoMarket||dropping||goingBack?
    sample(plan.inside,intoMarket?u(age,t.unload,t.place):dropping?1:1-u(age,t.stand,t.crewExit)):null;
  const base=insideP??pickupP;
  const heading=Number.isFinite(base.yaw)?base.yaw:0;
  const across={x:Math.cos(heading),z:-Math.sin(heading)},facing={x:Math.sin(heading),z:Math.cos(heading)};
  const lifting=t.lift<=age&&age<t.carry;
  const treating=age>=t.reach&&age<t.lift;
  const dropProgress=u(age,t.place,t.stand);
  const slideProgress=ease(u(dropProgress,.06,.40));
  const fall=u(dropProgress,.40,.59),lowerProgress=fall*fall;
  const bounce=u(dropProgress,.59,.69);
  const bounceHeight=.105*Math.sin(Math.PI*bounce)*(1-bounce*.35);
  const standProgress=ease(u(dropProgress,.75,1));
  const liftProgress=u(age,t.lift,t.carry);
  const pickSettle=ease(u(liftProgress,.65,.89));
  const pickSide=insideP?tail(plan.inside,insideP.distance):
    returning?tail(plan.pickup,pickupP.distance):ease(u(age,t.reach-1150,t.reach));
  // When parked beside the casualty and when unloading, the deck occupies a
  // side lane; avoid moving the avatar from the deck through its framework.
  const along=-bed.footOffset*pickSide;
  const center=shift(base,across.x*bed.sideClear*pickSide+facing.x*along,
    across.z*bed.sideClear*pickSide+facing.z*along);
  const approachHeight=ease(u(age,t.reach-800,t.reach));
  const raised=ease(u(liftProgress,.48,.77));
  const deck=age<t.reach?bed.carryHeight-(bed.carryHeight-bed.parkedHeight)*approachHeight:
    age<t.lift?bed.parkedHeight:lifting?bed.parkedHeight+(bed.carryHeight-bed.parkedHeight)*raised:bed.carryHeight;
  const stretcher={...center,y:center.y+deck,yaw:heading,visible:age>=t.driveTo+550&&!onRoad&&age<t.crewExit,
    carryWeight:age<t.reach?1-approachHeight:age<t.lift?0:lifting?raised:1,
    patientWeight:age<t.lift?0:lifting?pickSettle:dropping?1-slideProgress:age<t.place?1:0};
  const contactYaw=sample(plan.pickup,1).yaw;
  const contact=shift(v,-Math.sin(contactYaw)*.68,-Math.cos(contactYaw)*.68);
  const walking=stretcher.visible&&(age<t.reach||returning||intoMarket||goingBack);
  const medics=[-1,1].map((side,i)=>{
    const end=shift(center,facing.x*side*bed.crewEnd,facing.z*side*bed.crewEnd);
    const care=shift(contact,(facing.x*.36+across.x*.40)*side,(facing.z*.36+across.z*.40)*side);
    let loc=end,walk=walking;
    if(treating||lifting){
      if(treating)loc=care;
      else{
        // Back out along the open side, pass the corner at a safe lateral
        // gap, then step to the handle. Do not interpolate through the deck.
        const corner=shift(end,-.62*across.x,-.62*across.z);
        const a=ease(u(liftProgress,0,.14)),b=ease(u(liftProgress,.14,.31));
        const c=ease(u(liftProgress,.31,.43));
        const escape=shift(care,-.28*across.x,-.28*across.z);
        loc=liftProgress<.14?mix(care,escape,a):liftProgress<.31?mix(escape,corner,b):mix(corner,end,c);
        walk=liftProgress<.43;
      }
    }else if(age<t.reach){
      const lead=ease(u(age,t.reach-900,t.reach));
      loc=mix(loc,care,lead);walk=age<t.reach-80;
    }
    loc=clearCrew(loc,center,heading,-1);
    const target=treating?contact:stretcher;
    const endFacing=heading+(i?Math.PI:0);
    const facingTarget=Math.atan2(target.x-loc.x,target.z-loc.z);
    const yaw=treating||lifting&&liftProgress<.43?facingTarget:endFacing;
    return {...loc,yaw,visible:stretcher.visible,walking:walk,pace:walk?(lifting?1.6:reverse?2.45:2.6):0,
      carrying:!treating&&!lifting&&stretcher.carryWeight>.001,lifting,treating,
      // Wait until the hands are beyond the edge, then rise with the deck.
      crouchWeight:lifting?ease(u(liftProgress,.32,.44))*(1-ease(u(liftProgress,.59,.86))):0,
      gripWeight:lifting?ease(u(liftProgress,.41,.48)):treating?0:age<t.reach?1-approachHeight:1};
  });
  const destination=plan.inside.at(-1);
  const blend=age<t.first?0:age<t.lift?ease(u(age,t.first,t.first+720)):age<t.place?1:1-standProgress;
  const phase=age<t.first?'stagger':age<t.reach?'wait':treating?'treat':lifting?'lift':returning?'carry':
    onRoad?'ride':intoMarket?'unload':dropping?'recover':'clear';
  const yawGround=contactYaw;
  const yawBed=heading;
  const rotate=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t;
  // Position is the avatar's foot pivot. The center of the body is about
  // .78m toward its head, not at this position.
  const inBed=shift(center,facing.x*bed.footOffset,facing.z*bed.footOffset,deck+bed.patientRoot);
  let position={...v},yaw=yawGround,transferPhase=null;
  if(lifting){
    // Raise clear of the near rail first; only then cross to the mattress.
    const raisedAt=ease(u(liftProgress,.29,.63));
    const sideways=pickSettle;
    const hover=Math.max(center.y+deck+.21,inBed.y);
    position=mix(v,inBed,sideways);
    position.y=liftProgress<.65?v.y+(hover-v.y)*raisedAt:
      hover+(inBed.y-hover)*ease(u(liftProgress,.88,1));
    yaw=rotate(yawGround,yawBed,sideways);
    transferPhase=liftProgress<.65?'raise':liftProgress<.89?'load-across':'settle';
  }
  if(returning||intoMarket){position=inBed;yaw=yawBed;}
  if(onRoad){position={x:van.x,y:van.y+.86,z:van.z};yaw=van.yaw;}
  if(dropping){
    const offBed=destination;
    position=mix(inBed,offBed,slideProgress);
    // Do not fall until the entire body capsule is beyond the side rail.
    position.y=inBed.y+.035*Math.sin(Math.PI*slideProgress);
    if(lowerProgress>.001)position.y=inBed.y+(destination.y+bed.patientRoot-inBed.y)*lowerProgress+bounceHeight;
    // Recover about the final foot position; a small grounded shift is
    // wholly clear of the deck and keeps the stand-up inside the market.
    if(standProgress>.001){
      position=mix({...offBed,y:destination.y+bed.patientRoot},destination,standProgress);
    }
    yaw=yawBed;
    transferPhase=dropProgress<.40?'slide':dropProgress<.74?'lower':'get-up';
  }
  if(goingBack)position=destination;
  const doorOpen=age>=t.park&&age<t.crewExit&&
    (flat(center,plan.door)<7||dropping||flat(destination,plan.door)<7&&age<t.stand);
  return {phase,position,yaw,blend,contact,hidden:onRoad,transport:onRoad,stretcher,medics,van,
    destination,recovering:dropping,standProgress:dropping?standProgress:goingBack?1:0,transferPhase,treated:age>=t.reach,recovery:goingBack,doorOpen,sceneEnd:t.end,remaining:Math.max(0,t.stand-age)};
}
