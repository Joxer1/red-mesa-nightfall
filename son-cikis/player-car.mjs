const clamp=(value,min,max)=>Math.max(min,Math.min(max,value));
const approach=(value,target,step)=>value+clamp(target-value,-step,step);
const number=value=>typeof value==='number'&&Number.isFinite(value)?value:0;
const yawDelta=(from,to)=>Math.atan2(Math.sin(to-from),Math.cos(to-from));
const HALF_WIDTH=.97, HALF_LENGTH=2.25;
const MAX_FORWARD=17, MAX_REVERSE=6;
const TIMEOUT=350;
export const RED_CAR_TANK=42;
export const RED_CAR_INITIAL_FUEL=16;
const REFUEL_RATE=9;
const DISTANCE_FUEL=.011;
const THROTTLE_FUEL=.045;
const STOPPED_SPEED=.05;
const HORN_COOLDOWN=660,HORN_PACKET_WINDOW=550,LAMP_COOLDOWN=145;
export const RED_CAR_HEADLIGHTS=Object.freeze({OFF:0,LOW:1,HIGH:2});
export const RED_CAR_BEAM_NAMES=Object.freeze(['FAR KAPALI','KISA FAR','UZUN FAR']);
const validBeam=value=>value===1||value===2?value:0;
const serial=value=>Number.isSafeInteger(value)&&value>=0?value:0;
export const RED_CAR_GEARS=Object.freeze(['R','N','D1','D2','D3','D4']);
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
export function redCarExitPosition(pose,seat,isClear){
  const sign=seat%2===0?1:-1;
  const row=seat<2?.65:-.72;
  const candidates=[[sign*1.9,row],[sign*2.4,-row],[-sign*1.9,row],[-sign*2.4,-row],[0,-3.2],[0,3.2]];
  for(const [x,z] of candidates){
    const pos=redCarOffset(pose,x,z);
    if(isClear(pos))return pos;
  }
  return null;
}
export function createRedCar(park){
  const pose={x:park.x,z:park.z,yaw:park.yaw,speed:0,steering:0,windowsOpen:false,windowSerial:0,gear:'N',shiftSerial:0,headlights:RED_CAR_HEADLIGHTS.OFF};
  const shown={...pose},seats=Array(4).fill(null);
  let fuel=RED_CAR_INITIAL_FUEL,fueling=null,horn=null,hornSequence=0,lastHonk=-Infinity,lastLampSwitch=-Infinity,lastWindowSwitch=-Infinity,lastShift=-Infinity,clock=0;
  let ready=false,control={gas:0,steer:0,brake:false,at:-Infinity};
  const clearControl=()=>{control={gas:0,steer:0,brake:false,at:-Infinity};};
  const resetGear=()=>{
    if(pose.gear!=='N'){pose.gear='N';pose.shiftSerial++;}
    pose.steering=0;
  };
  const seatOf=id=>typeof id==='string'&&id?seats.indexOf(id):-1;
  return {
    get ready(){return ready;},get fuel(){return fuel;},get fueling(){return fueling;},get horn(){return horn;},pose,shown,seatOf,occupants:()=>seats,
    activate(){ready=true;},
    near(pos){return ready&&redCarNear(pose,pos);},
    snapshot(){return {ready,...pose,fuel,fueling,seats:[...seats],
      horn:horn?{id:horn.id,x:horn.x,z:horn.z}:null};},
    sync(packet){
      if(!packet||![packet.x,packet.z,packet.yaw,packet.speed].every(Number.isFinite)||
         !Array.isArray(packet.seats)||packet.seats.length!==4)return;
      ready=packet.ready===true;
      if(typeof packet.fuel==='number'&&Number.isFinite(packet.fuel))fuel=clamp(packet.fuel,0,RED_CAR_TANK);
      fueling=typeof packet.fueling==='string'?packet.fueling:null;
      pose.x=packet.x;pose.z=packet.z;pose.yaw=packet.yaw;pose.speed=packet.speed;
      pose.headlights=validBeam(packet.headlights);
      pose.steering=clamp(number(packet.steering),-1,1);
      pose.windowsOpen=packet.windowsOpen===true;
      pose.windowSerial=serial(packet.windowSerial);
      pose.gear=RED_CAR_GEARS.includes(packet.gear)?packet.gear:'N';
      pose.shiftSerial=serial(packet.shiftSerial);
      const event=packet.horn;
      horn=event&&Number.isSafeInteger(event.id)&&event.id>0&&Number.isFinite(event.x)&&Number.isFinite(event.z)
        ?{id:event.id,x:event.x,z:event.z}:null;
      if(horn)hornSequence=Math.max(hornSequence,horn.id);
      for(let i=0;i<4;i++)seats[i]=typeof packet.seats[i]==='string'&&packet.seats[i]?packet.seats[i]:null;
    },
    enter(id,position){
      if(!ready)return 'not-ready';
      if(fueling&&seats[0]===null)return 'fueling';
      if(seatOf(id)>=0)return 'ok';
      if(!id||!redCarNear(pose,position))return 'far';
      if(Math.abs(pose.speed)>.75)return 'moving';
      const seat=seats.indexOf(null);
      if(seat<0)return 'full';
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
      if(seat===0){pose.speed=0;pose.headlights=RED_CAR_HEADLIGHTS.OFF;resetGear();clearControl();}
    },
    clear(){
      fueling=null;
      seats.fill(null);pose.speed=0;
      if(pose.windowsOpen){pose.windowsOpen=false;pose.windowSerial++;}
      pose.headlights=RED_CAR_HEADLIGHTS.OFF;horn=null;resetGear();clearControl();
    },
    startFuel(id,position,pumps){
      if(!ready||seatOf(id)>=0||!id)return 'not-ready';
      if(fueling)return 'fueling';
      if(Math.abs(pose.speed)>STOPPED_SPEED)return 'moving';
      const pump=redCarFuelPump(pose,position,pumps);
      if(!pump)return 'pump-far';
      if(fuel>=RED_CAR_TANK-.001)return 'tank-full';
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
        if(now-lastWindowSwitch<710)return false;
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
    step(dt,now,bounds,blocks,ignore){
      clock=Math.max(clock,number(now));
      if(horn&&clock-lastHonk>HORN_PACKET_WINDOW)horn=null;
      if(!ready)return;
      const elapsed=clamp(number(dt),0,.15);
      if(fueling){
        resetGear();
        fuel=Math.min(RED_CAR_TANK,fuel+REFUEL_RATE*elapsed);
        if(fuel>=RED_CAR_TANK)fueling=null;
        return;
      }
      const active=seats[0]!==null&&now-control.at<=TIMEOUT;
      const steer=active?control.steer:0;
      pose.steering=steer;
      const brake=!active||control.brake;
      let remaining=elapsed;
      while(remaining>1e-7){
        const h=Math.min(remaining,1/60);
        remaining-=h;
        const gas=active&&fuel>0?control.gas:0;
        const previousX=pose.x,previousZ=pose.z;
        const target=brake?0:gas>=0?gas*MAX_FORWARD:gas*MAX_REVERSE;
        const reversing=pose.speed*target<0;
        const speed=approach(pose.speed,target,(brake?20:reversing?14:gas?7.5:4)*h);
        const yaw=pose.yaw+steer*Math.sign(speed)*Math.min(Math.abs(speed)/3,1)*1.24*h;
        const next={x:pose.x+Math.sin(yaw)*speed*h,z:pose.z+Math.cos(yaw)*speed*h,yaw,speed};
        if(redCarCollides(next,bounds,blocks,ignore)){
          // Back out of minor spawn overlaps or a wall without permitting a
          // turn that sweeps the body through the obstruction.
          const straight={x:pose.x+Math.sin(pose.yaw)*speed*h,z:pose.z+Math.cos(pose.yaw)*speed*h};
          if(redCarCollides({...straight,yaw:pose.yaw},bounds,blocks,ignore)){
            if(!brake)fuel=Math.max(0,fuel-Math.abs(gas)*THROTTLE_FUEL*h);
            pose.speed=0;break;
          }
          Object.assign(pose,straight,{speed});
        }else Object.assign(pose,next);
        if(!brake&&gas)fuel=Math.max(0,fuel-Math.hypot(pose.x-previousX,pose.z-previousZ)*DISTANCE_FUEL-Math.abs(gas)*THROTTLE_FUEL*h);
      }
      const gear=seats[0]===null?'N':redCarAutoGear(pose.speed,pose.gear);
      if(gear!==pose.gear&&now-lastShift>=255){
        pose.gear=gear;pose.shiftSerial++;lastShift=now;
      }
    },
    render(dt,guest){
      const t=guest?1-Math.exp(-18*dt):1;
      shown.x+=(pose.x-shown.x)*t;shown.z+=(pose.z-shown.z)*t;
      shown.yaw+=yawDelta(shown.yaw,pose.yaw)*t;shown.speed=pose.speed;shown.headlights=pose.headlights;
      shown.windowsOpen=pose.windowsOpen;shown.windowSerial=pose.windowSerial;
      shown.gear=pose.gear;shown.shiftSerial=pose.shiftSerial;
      shown.steering+=(pose.steering-shown.steering)*(1-Math.exp(-12*Math.max(0,dt)));
      return shown;
    }
  };
}
