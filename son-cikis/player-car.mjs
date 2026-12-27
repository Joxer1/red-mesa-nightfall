const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const approach=(value,target,step)=>value+clamp(target-value,-step,step);
const number=value=>typeof value==='number'&&Number.isFinite(value)?value:0;
const yawDelta=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
const HALF_WIDTH=.97, HALF_LENGTH=2.25;
const TIMEOUT=350;
export const RED_CAR_HANDLING=Object.freeze({
  wheelBase:2.75,trackWidth:1.59,rackAngle:.86,lateralGrip:8.9,urbanGripBoost:.55,urbanRackBoost:.26,rackTurn:7.05,rackCenter:8.25,
  tightTurnSpeed:5.15,tightReverseSpeed:4.55,cornerAssistDelay:1.05,cornerDecel:4.45,
  brakeBuild:7.9,brakeRelease:10.6,serviceDecel:10.2
});
// Blend a bounded arcade grip band in at ordinary street speeds (25–45 km/h).
// Fade it out before top speed; the fast evasive envelope is unchanged.
function urbanTurnBoost(speed){
  const v=Math.abs(number(speed));
  return smooth((v-4)/3)*(1-smooth((v-12)/3));
}
/** Rack travel is smaller at speed. Geometry and the steering-wheel pose share it. */
export function redCarRackRequest(steer,speed){
  const response=clamp(number(steer),-1,1);
  const ratio=Math.min(1,Math.abs(number(speed))/17);
  const curve=response*(.96+.04*Math.abs(response));
  return clamp(curve*(1+RED_CAR_HANDLING.urbanRackBoost*urbanTurnBoost(speed))/(1+2.38*ratio**2.6),-1,1);
}
export function redCarWheelAngles(steering){
  const rack=clamp(number(steering),-1,1)*RED_CAR_HANDLING.rackAngle;
  if(Math.abs(rack)<1e-5)return {left:0,right:0};
  // The inside front wheel takes the smaller radius. +X is the driver's left.
  const {wheelBase,trackWidth}=RED_CAR_HANDLING;
  const sign=Math.sign(rack),radius=wheelBase/Math.tan(Math.abs(rack));
  const inside=Math.atan2(wheelBase,radius-trackWidth*.5)*sign;
  const outside=Math.atan2(wheelBase,radius+trackWidth*.5)*sign;
  return sign>0?{left:inside,right:outside}:{left:outside,right:inside};
}
export const RED_CAR_TANK=42;
export const RED_CAR_INITIAL_FUEL=16;
export const DEFAULT_PLAYER_VEHICLE='station-sedan';
export const PLAYER_VEHICLES=Object.freeze(Object.fromEntries([
  {id:DEFAULT_PLAYER_VEHICLE,name:'Kırmızı Sedan',automatic:false,tank:42,initialFuel:16,maxForward:17,maxReverse:6,
    torque:1,fuelUse:1,grip:1,brake:1},
  {id:'rally-hatch',name:'Ralli Hatchback',automatic:true,tank:66,initialFuel:24,maxForward:18.5,maxReverse:6,
    torque:1.17,fuelUse:1.05,grip:1.13,brake:1.09},
  {id:'utility-pickup',name:'Arazi Pikapı',automatic:true,tank:82,initialFuel:30,maxForward:16.5,maxReverse:5.5,
    torque:.96,fuelUse:1.19,grip:.89,brake:.93},
  {id:'desert-suv',name:'Çöl SUV',automatic:true,tank:100,initialFuel:36,maxForward:17.4,maxReverse:5.8,
    torque:1.03,fuelUse:1.28,grip:.98,brake:1.00},
].map(profile=>[profile.id,Object.freeze(profile)])));
export function playerVehicleProfile(id){
  return typeof id==='string'&&Object.hasOwn(PLAYER_VEHICLES,id)?PLAYER_VEHICLES[id]:PLAYER_VEHICLES[DEFAULT_PLAYER_VEHICLE];
}
const REFUEL_RATE=9;
const DISTANCE_FUEL=.011;
const THROTTLE_FUEL=.045;
const STOPPED_SPEED=.05;
export const RED_CAR_MAX_DURABILITY=100;
export function normalizeRedCarDurability(value,fallback=RED_CAR_MAX_DURABILITY){
  return Number.isFinite(value)?clamp(Math.round(value),0,RED_CAR_MAX_DURABILITY):fallback;
}
export function redCarImpactDamage(speed){
  // Approximate impact energy, with a dead zone for nudging into a bay.
  const velocity=Math.abs(number(speed));
  return velocity<1.55?0:Math.min(58,Math.max(1,Math.round((velocity-1)**1.65*.40)));
}
export function redCarImpactRollover(durability,previousDurability,steer=0,speed=0){
  if(durability!==0||!(previousDurability>0))return 0;
  return (Math.abs(steer)>.035?Math.sign(steer):Math.sign(speed)||1)*Math.PI;
}
const HORN_COOLDOWN=660,HORN_PACKET_WINDOW=550,LAMP_COOLDOWN=145;
export const RED_CAR_HEADLIGHTS=Object.freeze({OFF:0,LOW:1,HIGH:2});
export const RED_CAR_BEAM_NAMES=Object.freeze(['FAR KAPALI','KISA FAR','UZUN FAR']);
const validBeam=value=>value===1||value===2?value:0;
const serial=value=>Number.isSafeInteger(value)&&value>=0?value:0;
export const RED_CAR_GEARS=Object.freeze(['R','N','D1','D2','D3','D4']);
export const RED_CAR_SHIFT=Object.freeze({reach:.22,detentStart:.25,commit:.383,detentEnd:.515,release:.57,end:.82,retry:.98});
function advanceGearReach(age,from,to,dt){
  if((from==='N'||from==='R'||to==='R')&&age<RED_CAR_SHIFT.commit){
    const release=(RED_CAR_SHIFT.commit-age)/3.55;
    return dt<release?age+dt*3.55:RED_CAR_SHIFT.commit+dt-release;
  }
  return age+dt;
}
const PARK_DELAY=32, PARK_VIEW_RANGE=20;
const smooth=t=>{t=clamp(t,0,1);return t*t*(3-2*t);};
const gearAngles=Object.freeze({R:-.53,N:-.25,D1:.02,D2:.20,D3:.36,D4:.53});
export function redCarShiftFrame(gear,shift,turnGrip=0){
  const current=gearAngles[gear]??gearAngles.N;
  const t=Number(shift?.age), valid=Number.isFinite(t)&&t>=0&&t<=RED_CAR_SHIFT.end&&
    RED_CAR_GEARS.includes(shift?.from)&&RED_CAR_GEARS.includes(shift?.to)&&shift.from!==shift.to;
  if(!valid)return {angle:current,grip:clamp(number(turnGrip),0,1),shifting:false};
  const {reach,detentStart,detentEnd,release,end}=RED_CAR_SHIFT;
  const travel=smooth((t-detentStart)/(detentEnd-detentStart));
  return {angle:gearAngles[shift.from]+(gearAngles[shift.to]-gearAngles[shift.from])*travel,
    grip:Math.max(clamp(number(turnGrip),0,1),smooth(t/reach)*(1-smooth((t-release)/(end-release)))),
    shifting:true};
}
export function redCarGearRequest(speed,gear,gas,brake){
  // Drive stays selected while stopped/creeping at a pump. Direction changes
  // require an actual input and a near-zero speed, never the sign of jitter.
  const direction=!brake&&Math.abs(gas)>=.085?Math.sign(gas):0;
  const v=number(speed),n=Number(gear?.[1]);
  if(gear==='N')return direction>0?'D1':direction<0?'R':'N';
  if(gear==='R')return direction>0&&Math.abs(v)<.13?'D1':'R';
  if(direction<0&&Math.abs(v)<.13)return 'R';
  const up=[0,4.9,8.9,13.1],down=[0,0,3.2,6.65,10.85];
  if(direction>0&&n<4&&v>=up[n])return 'D'+(n+1);
  if(n>1&&v<down[n]){let select=n-1;while(select>1&&v<down[select])select--;return 'D'+select;}
  return gear;
}
export function redCarAutoGear(speed,previous='N'){
  const v=number(speed);
  if(v<-.32||previous==='R'&&v<-.13)return 'R';
  if(v<.26)return 'N';
  const thresholds=[0,4.25,8.15,12.55];
  let n=1;
  const previousForward=Number(previous[1])||0;
  for(let i=1;i<thresholds.length;i++){
    if(v>=thresholds[i]-(previousForward>i?.35:0))n=i+1;
  }
  return 'D'+n;
}

export const RED_CAR_AVATAR_LOOK=Object.freeze({yaw:1.13,pitchUp:.37,pitchDown:-.35});
export function normalizeRedCarHeadLook(look,out={}){
  out.yaw=clamp(number(look?.yaw),-RED_CAR_AVATAR_LOOK.yaw,RED_CAR_AVATAR_LOOK.yaw);
  out.pitch=clamp(number(look?.pitch),RED_CAR_AVATAR_LOOK.pitchDown,RED_CAR_AVATAR_LOOK.pitchUp);
  return out;
}

export function createRedCarLook(){
  let yaw=0,pitch=0,targetYaw=0,targetPitch=0;
  return {
    reset(){yaw=pitch=targetYaw=targetPitch=0;},
    move(dx,dy,sensitivity){
      targetYaw=clamp(targetYaw-number(dx)*sensitivity,-Math.PI,Math.PI);
      // Input deltas are screen-space (positive down); pitch is world-space elevation.
      targetPitch=clamp(targetPitch-number(dy)*sensitivity,-.60,.56);
    },
    step(dt){
      const weight=1-Math.exp(-Math.max(0,number(dt))*24);
      yaw+=(targetYaw-yaw)*weight;
      pitch+=(targetPitch-pitch)*weight;
      return {yaw,pitch};
    }
  };
}

// The nozzle reaches the near flank, not through the hood or the far side.
export function redCarFuelPump(pose,position,pumps){
  if(!position||![position.x,position.z].every(Number.isFinite))return null;
  let selected=null,best=Infinity;
  for(const pump of pumps){
    const playerDistance=Math.hypot(position.x-pump.x,position.z-pump.z);
    if(playerDistance>3.3||playerDistance>=best)continue;
    const dx=pump.x-pose.x,dz=pump.z-pose.z,c=Math.cos(pose.yaw),s=Math.sin(pose.yaw);
    const side=Math.abs(c*dx-s*dz),length=Math.abs(s*dx+c*dz);
    if(side<1.35||side>4.45||length>2.8)continue;
    selected=pump;best=playerDistance;
  }
  return selected;
}
export const RED_CAR_SEATS=['SÜRÜCÜ','ÖN YOLCU','ARKA SOL','ARKA SAĞ'];
// +Z is forward and +X the driver's left. The visual rig, seat location
// and eye camera all use the same anchors in metres, including passengers.
export const RED_CAR_CABIN_SEATS=Object.freeze([
  {x:.445,z:-.18,cushionY:.73,eyeY:1.265},
  {x:-.445,z:-.18,cushionY:.73,eyeY:1.265},
  {x:.445,z:-.94,cushionY:.735,eyeY:1.246},
  {x:-.445,z:-.94,cushionY:.735,eyeY:1.246}
].map(Object.freeze));
export function redCarCabinSeat(seat){
  return RED_CAR_CABIN_SEATS[seat]??RED_CAR_CABIN_SEATS[0];
}
export function redCarViewDirection(carYaw,look){
  const yaw=carYaw+clamp(number(look?.yaw),-2.02,2.02);
  const pitch=clamp(number(look?.pitch),-.55,.49)-.055;
  const horizontal=Math.cos(pitch);
  return {x:horizontal*Math.sin(yaw),y:Math.sin(pitch),z:horizontal*Math.cos(yaw)};
}

export function redCarOffset(pose,x,z){
  const c=Math.cos(pose.yaw),s=Math.sin(pose.yaw);
  return {x:pose.x+c*x+s*z,z:pose.z-s*x+c*z};
}
export function redCarCockpitEye(pose,seat){
  const anchor=redCarCabinSeat(seat);
  return {...redCarOffset(pose,anchor.x,anchor.z+.084),y:anchor.eyeY};
}
export function redCarSeatPosition(pose,seat){
  const anchor=redCarCabinSeat(seat);
  return redCarOffset(pose,anchor.x,anchor.z);
}
export function redCarNear(pose,pos){
  if(!pos||!Number.isFinite(pos.x)||!Number.isFinite(pos.z))return false;
  const dx=pos.x-pose.x,dz=pos.z-pose.z,c=Math.cos(pose.yaw),s=Math.sin(pose.yaw);
  return Math.hypot(Math.max(0,Math.abs(c*dx-s*dz)-HALF_WIDTH),
    Math.max(0,Math.abs(s*dx+c*dz)-HALF_LENGTH))<=1.35;
}
// The rendering/traffic broad phase uses an axis-aligned bounding box. A
// walking player must collide against the *actual* rotated car, or diagonal
// parking creates a phantom wall across both passenger doors.
export function redCarPlayerCollision(pose,pos,radius=.29){
  const c=Math.cos(pose.yaw),s=Math.sin(pose.yaw),dx=pos.x-pose.x,dz=pos.z-pose.z;
  let x=c*dx-s*dz,z=s*dx+c*dz;
  const cx=clamp(x,-HALF_WIDTH,HALF_WIDTH),cz=clamp(z,-HALF_LENGTH,HALF_LENGTH);
  const vx=x-cx,vz=z-cz,d=Math.hypot(vx,vz),margin=.015;
  if(d>=radius)return null;
  if(d<1e-5){
    const exits=[
      {gap:x+HALF_WIDTH,x:-HALF_WIDTH-radius-margin,z},
      {gap:HALF_WIDTH-x,x:HALF_WIDTH+radius+margin,z},
      {gap:z+HALF_LENGTH,x,z:-HALF_LENGTH-radius-margin},
      {gap:HALF_LENGTH-z,x,z:HALF_LENGTH+radius+margin}
    ].sort((a,b)=>a.gap-b.gap);
    ({x,z}=exits[0]);
  }else{
    const push=(radius-d+margin)/d;
    x+=vx*push;z+=vz*push;
  }
  return redCarOffset(pose,x,z);
}
export function redCarExtent(yaw){
  const c=Math.abs(Math.cos(yaw)),s=Math.abs(Math.sin(yaw));
  return {halfX:c*HALF_WIDTH+s*HALF_LENGTH,halfZ:s*HALF_WIDTH+c*HALF_LENGTH};
}
export function redCarCollides(pose,bounds,blocks,ignore){
  const {x,z,yaw}=pose,c=Math.cos(yaw),s=Math.sin(yaw);
  const {halfX,halfZ}=redCarExtent(yaw);
  if(bounds&&(x-halfX<bounds.minX||x+halfX>bounds.maxX||z-halfZ<bounds.minZ||z+halfZ>bounds.maxZ))
    return true;
  for(const box of blocks){
    if(box===ignore)continue;
    const dx=box.x-x,dz=box.z-z,a=box.halfX,b=box.halfZ;
    if(Math.abs(dx)>=a+halfX||Math.abs(dz)>=b+halfZ)continue;
    if(Math.abs(dx*c-dz*s)>=HALF_WIDTH+a*Math.abs(c)+b*Math.abs(s))continue;
    if(Math.abs(dx*s+dz*c)>=HALF_LENGTH+a*Math.abs(s)+b*Math.abs(c))continue;
    return true;
  }
  return false;
}
export function redCarExitPosition(pose,seat,isClear,{sameSide=false}={}){
  const sign=seat%2===0?1:-1;
  const row=seat<2?.65:-.72;
  // The first option retains the authored exit. Other short positions
  // on the same side handle roadside bollards and irregular curbs.
  const candidates=[[sign*1.9,row],[sign*1.76,row],[sign*2.1,row],
    [sign*1.9,row+.36],[sign*1.9,row-.36],[sign*1.76,row+.36],[sign*1.76,row-.36],
    [sign*2.4,-row]];
  if(!sameSide)candidates.push([-sign*1.9,row],[-sign*2.4,-row],[0,-3.2],[0,3.2]);
  for(const [x,z] of candidates){
    const pos=redCarOffset(pose,x,z);
    if(isClear(pos))return pos;
  }
  return null;
}
export function redCarStationBay(parks,bounds,blocks,ignore,players=[]){
  return parks.find(p=>p&&[p.x,p.z,p.yaw].every(Number.isFinite)&&
    !redCarCollides(p,bounds,blocks,ignore)&&!players.some(a=>a&&Number.isFinite(a.x)&&Number.isFinite(a.z)&&
      Math.hypot(a.x-p.x,a.z-p.z)<2.85))??null;
}
export function createRedCar(park,otherParks=[],{vehicleId=DEFAULT_PLAYER_VEHICLE,lockVehicle=false}={}){
  let vehicle=playerVehicleProfile(vehicleId);
  const fuelByVehicle=new Map(),durabilityByVehicle=new Map();
  const setProfile=id=>{
    vehicle=playerVehicleProfile(id);
    pose.vehicleId=vehicle.id;
  };
  const parks=[park,...otherParks];
  const pose={vehicleId:vehicle.id,x:park.x,z:park.z,yaw:park.yaw,speed:0,steering:0,braking:0,windowsOpen:false,windowSerial:0,
    gear:'N',shiftSerial:0,shift:null,turnGrip:0,engineOn:false,engineCue:0,engineCueLeft:0,engineLoad:0,parkSerial:0,durability:RED_CAR_MAX_DURABILITY,roll:0,lift:0,recoveryBusy:false,recoveryHold:false,tow:null,headlights:RED_CAR_HEADLIGHTS.OFF};
  const shown={...pose},seats=Array(4).fill(null);
  let fuel=vehicle.initialFuel,fueling=null,horn=null,hornSequence=0,lastHonk=-Infinity,lastLampSwitch=-Infinity,lastWindowSwitch=-Infinity,clock=0;
  let ready=false,control={gas:0,steer:0,brake:false,at:-Infinity},candidate=null,candidateAge=0,shiftWait=0;
  let cornerAge=0,cornerSign=0,cornerCount=0,restActive=false,parkPending=false,parkAge=0,parkCheck=0,seenReady=false,exactPose=false;
  let renderedSerial=0,renderedAge=0,rollTarget=0;
  let pedal=0,yawRate=0,momentumYaw=park.yaw,impactContact=null,cornerAssistAge=0,cornerAssistWeight=0,cornerAssistStartSpeed=0;
  const clearControl=()=>{control={gas:0,steer:0,brake:false,at:-Infinity};};
  const setEngine=on=>{
    if(pose.engineOn===on)return;
    pose.engineOn=on;pose.engineCue++;pose.engineCueLeft=.85;
    if(!on)pose.engineLoad=0;
  };
  function setWreckedRoll(){
    if(pose.durability!==0)return;
    pose.roll=Math.PI;pose.lift=.34;rollTarget=Math.PI;
  }
  const resetGear=()=>{
    pose.gear='N';pose.shift=null;pose.turnGrip=0;
    pose.steering=pose.braking=0;pedal=yawRate=cornerAssistAge=cornerAssistWeight=0;momentumYaw=pose.yaw;candidate=null;candidateAge=0;shiftWait=0;cornerSign=0;cornerAge=0;restActive=false;
  };
  function parkAtStation(bounds,blocks,ignore,players){
    const target=redCarStationBay(parks,bounds,blocks,ignore,players);
    if(!target)return false;
    const moved=Math.hypot(target.x-pose.x,target.z-pose.z)>.025||Math.abs(yawDelta(pose.yaw,target.yaw))>.025;
    Object.assign(pose,{x:target.x,z:target.z,yaw:target.yaw,speed:0,headlights:RED_CAR_HEADLIGHTS.OFF});
    if(moved){pose.parkSerial++;exactPose=true;}
    setEngine(false);resetGear();clearControl();parkPending=false;parkAge=0;ready=true;
    pose.roll=pose.lift=0;rollTarget=0;impactContact=null;
    setWreckedRoll();
    pose.recoveryBusy=pose.recoveryHold=false;pose.tow=null;
    return true;
  }
  function observeParking(elapsed,bounds,blocks,ignore,players){
    if(fueling||seats.some(Boolean)||pose.recoveryBusy||pose.recoveryHold||pose.roll||rollTarget||fuel<=.00001||Math.abs(pose.speed)>STOPPED_SPEED){parkAge=0;return false;}
    const inBay=parks.some(p=>Math.hypot(pose.x-p.x,pose.z-p.z)<1.1);
    parkCheck+=elapsed;
    if(parkCheck>=.4){
      parkCheck=0;
      if(parkPending||redCarCollides(pose,bounds,blocks,ignore))
        return parkAtStation(bounds,blocks,ignore,players);
    }
    if(inBay){parkAge=0;return false;}
    if(players.some(a=>a&&Number.isFinite(a.x)&&Number.isFinite(a.z)&&Math.hypot(a.x-pose.x,a.z-pose.z)<PARK_VIEW_RANGE)){
      parkAge=0;return false;
    }
    if((parkAge+=elapsed)>=PARK_DELAY)return parkAtStation(bounds,blocks,ignore,players);
    return false;
  }
  function updateGear(elapsed,gas,brake){
    shiftWait=Math.max(0,shiftWait-elapsed);
    if(pose.shift){
      const motion=pose.shift;
      motion.age=Math.min(RED_CAR_SHIFT.end,advanceGearReach(motion.age,motion.from,motion.to,elapsed));
      if(motion.age>=RED_CAR_SHIFT.commit)pose.gear=motion.to;
      if(motion.age>=RED_CAR_SHIFT.end)pose.shift=null;
      return;
    }
    const next=redCarGearRequest(pose.speed,pose.gear,gas,brake);
    if(next===pose.gear){candidate=null;candidateAge=0;return;}
    if(candidate!==next){candidate=next;candidateAge=0;}
    candidateAge+=elapsed;
    const ordinary=/^D[1-4]$/.test(next)&&/^D[1-4]$/.test(pose.gear);
    if(!shiftWait&&candidateAge>=(ordinary?.16:.028)){
      pose.shift={from:pose.gear,to:next,age:0};
      pose.shiftSerial++;
      candidate=null;candidateAge=0;shiftWait=RED_CAR_SHIFT.retry;
    }
  }
  function updateCorner(elapsed,steer,brake){
    const speed=Math.abs(pose.speed),sign=Math.sign(steer);
    const turning=!brake&&/^D[12]$/.test(pose.gear)&&speed>.75&&speed<6.1&&Math.abs(steer)>(cornerSign?.32:.45);
    if(!turning){cornerSign=0;cornerAge=0;restActive=false;}
    else if(sign!==cornerSign){cornerSign=sign;cornerAge=0;restActive=(++cornerCount%3)!==2;}
    else cornerAge+=elapsed;
    const rest=restActive&&cornerAge>.34&&cornerAge<2.6;
    pose.turnGrip=approach(pose.turnGrip,rest?1:0,elapsed*(rest?3.5:4.4));
  }
  const seatOf=id=>typeof id==='string'&&id?seats.indexOf(id):-1;
  return {
    get ready(){return ready;},get fuel(){return fuel;},get tank(){return vehicle.tank;},get durability(){return pose.durability;},get vehicle(){return vehicle;},
    get fueling(){return fueling;},get horn(){return horn;},pose,shown,seatOf,occupants:()=>seats,
    selectVehicle(id){
      if(lockVehicle||!ready||typeof id!=='string'||!Object.hasOwn(PLAYER_VEHICLES,id)||fueling||pose.recoveryBusy||
         pose.recoveryHold||pose.tow||pose.roll||seats.some(Boolean)||Math.abs(pose.speed)>STOPPED_SPEED)return false;
      if(id===vehicle.id)return true;
      fuelByVehicle.set(vehicle.id,fuel);
      durabilityByVehicle.set(vehicle.id,pose.durability);
      setProfile(id);
      fuel=fuelByVehicle.get(id)??vehicle.initialFuel;
      pose.durability=durabilityByVehicle.get(id)??RED_CAR_MAX_DURABILITY;impactContact=null;
      setEngine(false);resetGear();clearControl();
      if(pose.windowsOpen){pose.windowsOpen=false;pose.windowSerial++;}
      pose.headlights=RED_CAR_HEADLIGHTS.OFF;horn=null;exactPose=true;
      return true;
    },
    canSelectVehicle(){
      return !lockVehicle&&ready&&!fueling&&!pose.recoveryBusy&&!pose.recoveryHold&&!pose.tow&&!pose.roll&&
        !seats.some(Boolean)&&Math.abs(pose.speed)<=STOPPED_SPEED;
    },
    placeAtGarage(position,bounds,blocks=[],ignore,players=[]){
      if(!this.canSelectVehicle()||!redCarStationBay([position],bounds,blocks,ignore,players))return false;
      Object.assign(pose,{x:position.x,z:position.z,yaw:position.yaw,speed:0});
      pose.parkSerial++;exactPose=true;parkPending=false;parkAge=0;
      clearControl();setWreckedRoll();return true;
    },
    garageSave(){
      const savedFuel=Object.fromEntries(fuelByVehicle);
      savedFuel[vehicle.id]=fuel;
      const savedDurability=Object.fromEntries(durabilityByVehicle);
      savedDurability[vehicle.id]=pose.durability;
      return {vehicleId:vehicle.id,fuel,fuelByVehicle:savedFuel,durability:pose.durability,durabilityByVehicle:savedDurability};
    },
    activate(){ready=true;},
    restore(saved,bounds,blocks=[],ignore,players=[]){
      if(!lockVehicle)setProfile(saved?.vehicleId);
      fuelByVehicle.clear();durabilityByVehicle.clear();impactContact=null;
      for(const [id,profile] of Object.entries(PLAYER_VEHICLES)){
        const total=saved?.fuelByVehicle?.[id];
        if(Number.isFinite(total))fuelByVehicle.set(id,clamp(total,0,profile.tank));
        const condition=saved?.durabilityByVehicle?.[id];
        if(Number.isFinite(condition))durabilityByVehicle.set(id,normalizeRedCarDurability(condition));
      }
      fuel=Number.isFinite(saved?.fuel)?clamp(saved.fuel,0,vehicle.tank):fuelByVehicle.get(vehicle.id)??vehicle.initialFuel;
      pose.durability=normalizeRedCarDurability(saved?.durability,
        durabilityByVehicle.get(vehicle.id)??RED_CAR_MAX_DURABILITY);
      ready=true;fueling=null;seats.fill(null);horn=null;setEngine(false);resetGear();clearControl();
      if(pose.windowsOpen){pose.windowsOpen=false;pose.windowSerial++;}
      parkPending=true;
      if(pose.durability===0&&[saved?.x,saved?.z,saved?.yaw].every(Number.isFinite)&&
         !redCarCollides(saved,bounds,blocks,ignore)){
        Object.assign(pose,{x:saved.x,z:saved.z,yaw:saved.yaw,speed:0,recoveryBusy:false,recoveryHold:false,tow:null});
        pose.parkSerial++;exactPose=true;setWreckedRoll();return true;
      }
      return parkAtStation(bounds,blocks,ignore,players);
    },
    near(pos){return ready&&redCarNear(pose,pos);},
    beginRecovery(){
      pose.recoveryBusy=true;setEngine(false);clearControl();resetGear();
      pose.speed=0;pose.headlights=0;rollTarget=0;
    },
    recoveryPose(where,roll,lift){
      if(![where?.x,where?.z,where?.yaw,roll,lift].every(Number.isFinite))return;
      Object.assign(pose,{x:where.x,z:where.z,yaw:where.yaw,roll:clamp(roll,-Math.PI,Math.PI),lift:clamp(lift,0,1),speed:0});
    },
    setRecoveryVisual(tow){pose.tow=tow;},
    roadsideReserve(){
      if(fuel>.00001||pose.recoveryBusy||pose.roll||fueling||seats.some(Boolean))return false;
      fuel=3;
      pose.recoveryHold=false;parkPending=false;parkAge=0;
      return true;
    },
    finishRecovery(reason){
      pose.recoveryBusy=false;pose.recoveryHold=reason==='fuel';pose.roll=pose.lift=rollTarget=0;impactContact=null;
      if(reason==='rollover')pose.durability=RED_CAR_MAX_DURABILITY;
      setEngine(false);resetGear();clearControl();parkPending=false;parkAge=0;
    },
    snapshot(){return {ready,...pose,tow:pose.tow?{...pose.tow}:null,shift:pose.shift?{...pose.shift}:null,fuel,fueling,seats:[...seats],
      horn:horn?{id:horn.id,x:horn.x,z:horn.z,age:clamp(clock-lastHonk,0,HORN_PACKET_WINDOW)}:null};},
    sync(packet){
      if(!packet||![packet.x,packet.z,packet.yaw,packet.speed].every(Number.isFinite)||
         !Array.isArray(packet.seats)||packet.seats.length!==4)return;
      if(lockVehicle&&packet.vehicleId!==undefined&&playerVehicleProfile(packet.vehicleId).id!==vehicle.id)return;
      if(!lockVehicle&&(packet.vehicleId!==undefined||vehicle.id!==DEFAULT_PLAYER_VEHICLE)){
        const profile=playerVehicleProfile(packet.vehicleId);
        if(profile.id!==vehicle.id){setProfile(profile.id);fuel=vehicle.initialFuel;pose.durability=RED_CAR_MAX_DURABILITY;exactPose=true;}
      }
      ready=packet.ready===true;
      const parking=serial(packet.parkSerial), oldShift=pose.shift;
      if(ready&&(!seenReady||parking!==pose.parkSerial))exactPose=true;
      if(!ready)seenReady=false;else seenReady=true;
      pose.parkSerial=parking;
      if(typeof packet.fuel==='number'&&Number.isFinite(packet.fuel))fuel=clamp(packet.fuel,0,vehicle.tank);
      // Older room packets omit the optional field; existing damage remains.
      if(Number.isFinite(packet.durability))pose.durability=normalizeRedCarDurability(packet.durability);
      fueling=typeof packet.fueling==='string'?packet.fueling:null;
      pose.x=packet.x;pose.z=packet.z;pose.yaw=packet.yaw;pose.speed=packet.speed;
      pose.roll=clamp(number(packet.roll),-Math.PI,Math.PI);pose.lift=clamp(number(packet.lift),0,1);
      pose.recoveryBusy=packet.recoveryBusy===true;pose.recoveryHold=packet.recoveryHold===true;
      const tow=packet.tow;
      pose.tow=tow&&['arrive','hook','carry','release','depart'].includes(tow.stage)&&['fuel','rollover'].includes(tow.reason)&&
        Number.isSafeInteger(tow.id)&&tow.id>0&&[tow.x,tow.z,tow.yaw,tow.loading].every(Number.isFinite)
        ?{id:tow.id,reason:tow.reason,stage:tow.stage,x:tow.x,z:tow.z,yaw:tow.yaw,loading:clamp(tow.loading,0,1)}:null;
      pose.headlights=validBeam(packet.headlights);
      pose.steering=clamp(number(packet.steering),-1,1);
      pose.braking=clamp(number(packet.braking),0,1);
      momentumYaw=pose.yaw;pedal=yawRate=cornerAssistAge=cornerAssistWeight=0;
      pose.windowsOpen=packet.windowsOpen===true;
      pose.windowSerial=serial(packet.windowSerial);
      pose.engineOn=packet.engineOn===true&&typeof packet.seats[0]==='string'&&packet.seats[0].length>0&&ready&&!pose.recoveryBusy;
      pose.engineCue=serial(packet.engineCue);
      pose.engineCueLeft=clamp(number(packet.engineCueLeft),0,.85);
      pose.engineLoad=pose.engineOn?clamp(number(packet.engineLoad),0,1):0;
      pose.gear=RED_CAR_GEARS.includes(packet.gear)?packet.gear:'N';
      const shiftSerial=serial(packet.shiftSerial),incoming=packet.shift;
      const nextShift=!vehicle.automatic&&shiftSerial>0&&incoming&&RED_CAR_GEARS.includes(incoming.from)&&RED_CAR_GEARS.includes(incoming.to)&&incoming.from!==incoming.to&&
        Number.isFinite(incoming.age)&&incoming.age>=0&&incoming.age<RED_CAR_SHIFT.end
        ?{from:incoming.from,to:incoming.to,age:incoming.age}:null;
      if(oldShift&&nextShift&&pose.shiftSerial===shiftSerial&&oldShift.from===nextShift.from&&oldShift.to===nextShift.to)
        nextShift.age=Math.max(oldShift.age,nextShift.age);
      pose.shiftSerial=shiftSerial;pose.shift=nextShift;
      pose.turnGrip=vehicle.automatic?0:clamp(number(packet.turnGrip),0,1);
      const event=packet.horn;
      horn=event&&Number.isSafeInteger(event.id)&&event.id>0&&Number.isFinite(event.x)&&Number.isFinite(event.z)
        ?{id:event.id,x:event.x,z:event.z,age:clamp(number(event.age),0,HORN_PACKET_WINDOW)}:null;
      if(horn)hornSequence=Math.max(hornSequence,horn.id);
      for(let i=0;i<4;i++)seats[i]=typeof packet.seats[i]==='string'&&packet.seats[i]?packet.seats[i]:null;
    },
    enter(id,position,preferredSlot=null){
      if(!ready)return 'not-ready';
      if(fueling&&seats[0]===null)return 'fueling';
      if(seatOf(id)>=0)return 'ok';
      if(pose.recoveryBusy||pose.roll||rollTarget||pose.durability===0||fuel<=.00001)return 'tow';
      if(!id||!redCarNear(pose,position))return 'far';
      if(Math.abs(pose.speed)>.75)return 'moving';
      const seat=preferredSlot==null?seats.indexOf(null):preferredSlot;
      if(!Number.isInteger(seat)||seat<0||seat>=seats.length||seats[seat])return 'full';
      seats[seat]=id;
      if(seat===0)clearControl();
      return 'ok';
    },
    leave(id,allowExit){
      const seat=seatOf(id);
      if(seat<0)return {status:'ok'};
      if(Math.abs(pose.speed)>.75)return {status:'moving'};
      const position=redCarExitPosition(pose,seat,allowExit);
      if(!position)return {status:'blocked'};
      this.remove(id);
      return {status:'ok',position};
    },
    remove(id){
      const seat=seatOf(id);
      if(seat<0)return;
      seats[seat]=null;
      if(seat===0){setEngine(false);pose.speed=0;pose.headlights=RED_CAR_HEADLIGHTS.OFF;resetGear();clearControl();}
    },
    clear(){
      fueling=null;
      pose.roll=pose.lift=rollTarget=0;impactContact=null;pose.recoveryBusy=pose.recoveryHold=false;pose.tow=null;
      setWreckedRoll();
      seats.fill(null);pose.speed=0;setEngine(false);
      if(pose.windowsOpen){pose.windowsOpen=false;pose.windowSerial++;}
      pose.headlights=RED_CAR_HEADLIGHTS.OFF;horn=null;resetGear();clearControl();parkPending=true;parkAge=0;parkCheck=.4;
    },
    startFuel(id,position,pumps){
      if(!ready||seatOf(id)>=0||!id)return 'not-ready';
      if(pose.recoveryBusy||pose.roll||rollTarget||pose.durability===0)return 'tow';
      if(fueling)return 'fueling';
      if(Math.abs(pose.speed)>STOPPED_SPEED)return 'moving';
      const pump=redCarFuelPump(pose,position,pumps);
      if(!pump)return 'pump-far';
      if(fuel>=vehicle.tank-.001)return 'tank-full';
      fueling=pump.id;
      pose.speed=0;clearControl();
      return 'ok';
    },
    input(id,packet,now){
      if(!ready||seatOf(id)!==0||!packet)return false;
      control={gas:clamp(number(packet.gas),-1,1),
        steer:clamp(number(packet.steer),-1,1),brake:packet.brake===true,at:now};
      return true;
    },
    accessory(id,action,now){
      if(!ready||seatOf(id)!==0||!Number.isFinite(now))return false;
      if(action==='windows'){
        if(now-lastWindowSwitch<710||pose.shift||pose.turnGrip>.25)return false;
        lastWindowSwitch=now;pose.windowsOpen=!pose.windowsOpen;pose.windowSerial++;return true;
      }
      if(action==='headlights'){
        if(now-lastLampSwitch<LAMP_COOLDOWN)return false;
        lastLampSwitch=now;
        pose.headlights=(pose.headlights+1)%3;
        return true;
      }
      if(action!=='horn'||now-lastHonk<HORN_COOLDOWN)return false;
      lastHonk=now;
      horn={id:++hornSequence,x:pose.x,z:pose.z};
      return true;
    },
    step(dt,now,bounds,blocks=[],ignore,players=[]){
      clock=Math.max(clock,number(now));
      if(horn&&clock-lastHonk>HORN_PACKET_WINDOW)horn=null;
      const elapsed=clamp(number(dt),0,.15);
      if(!ready||pose.recoveryBusy)return;
      pose.engineCueLeft=Math.max(0,pose.engineCueLeft-elapsed);
      if(pose.durability===0&&!pose.roll&&!rollTarget)setWreckedRoll();
      if(rollTarget){
        pose.roll=approach(pose.roll,rollTarget,elapsed*3.2);
        pose.lift=.46*Math.sin(Math.abs(pose.roll))+.34*Math.abs(pose.roll)/Math.PI;
        return;
      }
      if(observeParking(elapsed,bounds,blocks,ignore,players))return;
      if(fueling){
        resetGear();
        fuel=Math.min(vehicle.tank,fuel+REFUEL_RATE*elapsed);
        if(fuel>=1)pose.recoveryHold=false;
        if(fuel>=vehicle.tank)fueling=null;
        return;
      }
      if(seats[0]===null&&Math.abs(pose.speed)<STOPPED_SPEED){
        pose.speed=pose.braking=0;
        pose.steering=approach(pose.steering,0,elapsed*RED_CAR_HANDLING.rackCenter);
        pedal=yawRate=cornerAssistAge=cornerAssistWeight=0;momentumYaw=pose.yaw;
        return;
      }
      const active=seats[0]!==null&&now-control.at<=TIMEOUT;
      const steer=active?control.steer:0,brake=!active||control.brake;
      const rawGas=active&&fuel>0&&Math.abs(control.gas)>=.085?control.gas:0;
      if(!brake&&rawGas)setEngine(true);
      pose.engineLoad=approach(pose.engineLoad,pose.engineOn&&!brake?Math.abs(rawGas):0,elapsed*3.5);
      if(vehicle.automatic){
        // Direction changes feel like the manual sedan (slow to a stop),
        // but they never animate a reach, cut torque or lock the window buttons.
        const speed=pose.speed;
        const direction=Math.abs(speed)>.13?Math.sign(speed):Math.sign(rawGas);
        pose.gear=direction<0?'R':direction>0?redCarAutoGear(Math.max(.27,speed),pose.gear):'N';
      }else if(seats[0]!==null)updateGear(elapsed,rawGas,brake);
      const gas=rawGas<0&&pose.gear==='R'||rawGas>0&&pose.gear.startsWith('D')?rawGas:0;
      const H=RED_CAR_HANDLING, maxForward=vehicle.maxForward, maxReverse=vehicle.maxReverse;
      let remaining=elapsed;
      while(remaining>1e-7){
        const h=Math.min(remaining,1/60);
        remaining-=h;
        const previousX=pose.x,previousZ=pose.z,previousSpeed=pose.speed;
        const currentSpeed=Math.abs(previousSpeed);
        const opposite=Math.abs(previousSpeed)>.10&&rawGas*previousSpeed<0;
        const stopping=brake||opposite;
        pose.braking=approach(pose.braking,stopping?1:0,
          (stopping?H.brakeBuild:H.brakeRelease)*h);
        // Pedal take-up, engine drag and an opposing direction are separate:
        // releasing W coasts; S first slows a moving car then selects reverse.
        pedal=approach(pedal,stopping||fuel<=0?0:gas,(stopping?10:gas?11.2:8.4)*h);
        let speed=previousSpeed;
        if(stopping||pose.braking>.006){
          cornerAssistAge=0;cornerAssistWeight=approach(cornerAssistWeight,0,h*5.8);
          const power=(active?H.serviceDecel*vehicle.brake:13.6)*(.87+.13*Math.min(1,currentSpeed/11));
          speed=approach(previousSpeed,0,(.72+power*pose.braking)*h);
        }else if(Math.abs(pedal)>.004){
          const demand=Math.abs(pedal);
          const defaultTarget=(pedal<0?maxReverse:maxForward)*demand;
          // Parking and street corners should not require feathering a
          // keyboard's digital W/S keys. Ease speed into a sustained hard
          // turn; a brief high-speed evasive steer keeps the original grip.
          const maxSteer=Math.abs(steer);
          const tightness=smooth((maxSteer-.40)/.60);
          if(maxSteer>.47){
            if(cornerAssistAge===0)cornerAssistStartSpeed=currentSpeed;
            cornerAssistAge+=h;
          }
          else cornerAssistAge=0;
          const turnDelay=H.cornerAssistDelay*smooth((cornerAssistStartSpeed-11)/4);
          const assistAllowed=turnDelay===0||cornerAssistAge>=turnDelay||cornerAssistWeight>.01;
          cornerAssistWeight=approach(cornerAssistWeight,assistAllowed?tightness:0,h*(tightness>cornerAssistWeight?3.2:5.8));
          const turnSpeed=pedal<0?H.tightReverseSpeed:H.tightTurnSpeed;
          const speedCap=(pedal<0?maxReverse:maxForward)*(1-cornerAssistWeight)+turnSpeed*cornerAssistWeight;
          const target=Math.sign(pedal)*Math.min(defaultTarget,speedCap);
          const torque=(pedal<0?6.2:9.4-5.6*clamp(currentSpeed/maxForward,0,1))*vehicle.torque;
          const drive=pose.shift&&pose.shift.from.startsWith('D')&&pose.shift.to.startsWith('D')&&pose.shift.age>.24&&pose.shift.age<.48?.86:1;
          const force=Math.min(1,.56+.74*demand)*drive;
          speed=approach(previousSpeed,target,(currentSpeed>Math.abs(target)?1.53+(H.cornerDecel-1.53)*cornerAssistWeight:torque*force)*h);
        }else{
          cornerAssistAge=0;cornerAssistWeight=approach(cornerAssistWeight,0,h*5.8);
          const drag=1.32+currentSpeed*currentSpeed*.0048;
          speed=approach(previousSpeed,0,drag*h);
        }
        if(Math.abs(speed)<.027&&Math.abs(pedal)<.02)speed=0;

        const rack=redCarRackRequest(steer,speed);
        // Self-centering and reversal are monotonic; the normalized rack below
        // is also what every passenger's steering wheel and grip render.
        const unwind=Math.abs(rack)<Math.abs(pose.steering)||rack*pose.steering<0;
        pose.steering=approach(pose.steering,rack,(unwind?H.rackCenter:H.rackTurn)*h);
        const absolute=Math.abs(speed),frontAngle=pose.steering*H.rackAngle;
        const urbanGrip=1+H.urbanGripBoost*urbanTurnBoost(absolute);
        const grip=H.lateralGrip*urbanGrip*vehicle.grip*(1-.19*pose.braking);
        // Cap in proportion to wheel travel instead of flattening moderate and
        // full analogue steering into exactly the same heading rate.
        const rackLimit=Math.max(.01,Math.abs(redCarRackRequest(1,speed)));
        const effort=clamp(Math.abs(pose.steering)/rackLimit,0,1);
        const limit=grip*(.64+.36*effort)/Math.max(3.2,absolute);
        const requested=clamp(speed*Math.tan(frontAngle)/H.wheelBase,-limit,limit);
        const headingWeight=1-Math.exp(-h*(25.0-14.8*clamp(absolute/maxForward,0,1)));
        yawRate=absolute<.028?0:yawRate+(requested-yawRate)*headingWeight;
        const yaw=pose.yaw+yawRate*h;
        // Tyres align velocity to the chassis over a short settling time.
        // The higher-speed momentum lag is limited to ~7 degrees, never a
        // sideways slide when steering into a bay.
        const settle=1-Math.exp(-h*(24-15.5*clamp(absolute/maxForward,0,1)));
        const drift=.027+.09*clamp((absolute-3)/12,0,1);
        const skew=clamp(yawDelta(yaw,momentumYaw)*(1-settle),-drift,drift);
        momentumYaw=absolute<.028?yaw:yaw+skew;
        const average=(previousSpeed+speed)*.5;
        const next={x:pose.x+Math.sin(momentumYaw)*average*h,z:pose.z+Math.cos(momentumYaw)*average*h,yaw,speed};
        if(redCarCollides(next,bounds,blocks,ignore)){
          // Don't let the rotating chassis sweep through buildings. Straight
          // clearance still allows backing away from contact.
          const straight={x:pose.x+Math.sin(pose.yaw)*average*h,z:pose.z+Math.cos(pose.yaw)*average*h};
          if(redCarCollides({...straight,yaw:pose.yaw},bounds,blocks,ignore)){
            if(!brake)fuel=Math.max(0,fuel-Math.abs(gas)*THROTTLE_FUEL*h*vehicle.fuelUse);
            // Latch contact until the car genuinely pulls away. The blocked
            // 60 Hz steps while a player holds the pedal aren't fresh hits.
            const damage=seats[0]===null||impactContact?0:redCarImpactDamage(previousSpeed);
            impactContact??={x:pose.x,z:pose.z};
            if(damage){
              const before=pose.durability;
              pose.durability=Math.max(0,before-damage);
              rollTarget=redCarImpactRollover(pose.durability,before,steer,previousSpeed);
            }
            if(rollTarget){setEngine(false);pose.roll=Math.sign(rollTarget)*.001;pose.headlights=0;resetGear();clearControl();}
            pose.speed=0;pedal=yawRate=0;momentumYaw=pose.yaw;break;
          }
          yawRate=0;momentumYaw=pose.yaw;
          Object.assign(pose,straight,{speed});
        }else Object.assign(pose,next);
        if(impactContact&&Math.hypot(pose.x-impactContact.x,pose.z-impactContact.z)>=.40)impactContact=null;
        if(!stopping&&gas)fuel=Math.max(0,fuel-(Math.hypot(pose.x-previousX,pose.z-previousZ)*DISTANCE_FUEL+Math.abs(gas)*THROTTLE_FUEL*h)*vehicle.fuelUse);
      }
      if(fuel<=.00001)setEngine(false);
      if(!vehicle.automatic&&seats[0]!==null)updateCorner(elapsed,steer,brake);
    },
    render(dt,guest){
      const elapsed=Math.max(0,number(dt)),t=guest&&!exactPose?1-Math.exp(-18*elapsed):1;
      if(!guest&&pose.recoveryBusy)pose.engineCueLeft=Math.max(0,pose.engineCueLeft-elapsed);
      exactPose=false;
      shown.x+=(pose.x-shown.x)*t;shown.z+=(pose.z-shown.z)*t;
      shown.yaw+=yawDelta(shown.yaw,pose.yaw)*t;shown.speed=pose.speed;shown.headlights=pose.headlights;
      shown.windowsOpen=pose.windowsOpen;shown.windowSerial=pose.windowSerial;
      shown.vehicleId=vehicle.id;
      // The cockpit gear-lever rig consumes shown.gear. An automatic
      // selector stays neutral visually; its effective gear still drives sound/HUD.
      shown.gear=vehicle.automatic?'N':pose.gear;
      shown.roll+=(pose.roll-shown.roll)*t;shown.lift+=(pose.lift-shown.lift)*t;
      if(pose.shift){
        if(!guest||renderedSerial!==pose.shiftSerial){renderedSerial=pose.shiftSerial;renderedAge=pose.shift.age;}
        else renderedAge=Math.max(pose.shift.age,advanceGearReach(renderedAge,pose.shift.from,pose.shift.to,elapsed));
        shown.shift=renderedAge<RED_CAR_SHIFT.end?{...pose.shift,age:renderedAge}:null;
        if(renderedAge>=RED_CAR_SHIFT.commit)shown.gear=pose.shift.to;
      }else shown.shift=null;
      shown.shiftSerial=pose.shiftSerial;shown.parkSerial=pose.parkSerial;
      shown.turnGrip+=(pose.turnGrip-shown.turnGrip)*(guest?1-Math.exp(-18*elapsed):1);
      shown.steering+=(pose.steering-shown.steering)*t;
      shown.braking+=(pose.braking-shown.braking)*t;
      return shown;
    }
  };
}
