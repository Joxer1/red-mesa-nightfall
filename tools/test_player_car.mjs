import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRedCar,createRedCarLook,RED_CAR_TANK,redCarFuelPump,redCarCollides,redCarExitPosition,redCarSeatPosition,redCarCockpitEye,redCarAutoGear,redCarGearRequest,redCarShiftFrame,redCarStationBay} from '../son-cikis/player-car.mjs';
import {redCarSoundFrame} from '../son-cikis/assets/station-scenery/red-car-audio.mjs';
import {redCarSteeringWheelAngle} from '../son-cikis/assets/station-scenery/player-car-cabin.mjs';
const start={x:2,z:3,yaw:0};
const bounds={minX:-20,maxX:20,minZ:-20,maxZ:20};
const tick=(car,gas=1,steer=0,obstacles=[],steps=120,driver='driver')=>{
  for(let i=0;i<steps;i++){
    const now=i*16.667;
    car.input(driver,{gas,steer},now);
    car.step(1/60,now,bounds,obstacles);
  }
};
test('cinematic lock, distance and four unique seats',()=>{
  const car=createRedCar(start);
  assert.equal(car.enter('driver',start),'not-ready');
  car.activate();
  assert.equal(car.enter('driver',{x:10,z:10}),'far');
  for(const id of ['driver','a','b','c'])assert.equal(car.enter(id,start),'ok');
  assert.equal(car.enter('c',start),'ok','repeated requests do not claim extra seats');
  assert.equal(car.enter('d',start),'full');
  assert.deepEqual(car.snapshot().seats,['driver','a','b','c']);
  assert.equal(new Set([0,1,2,3].map(i=>JSON.stringify(redCarSeatPosition(car.pose,i)))).size,4);
});
test('only the driver moves the authoritative car and clients see the same four seats',()=>{
  const car=createRedCar(start);car.activate();
  car.enter('driver',start);car.enter('guest',start);
  tick(car,1,0,[],40,'guest');
  assert.equal(car.pose.z,start.z);
  tick(car,1,0,[],68);
  assert.ok(car.pose.z>start.z+1);
  const mirror=createRedCar(start);
  mirror.sync(JSON.parse(JSON.stringify(car.snapshot())));
  assert.equal(mirror.seatOf('guest'),1);
  assert.equal(mirror.pose.z,car.pose.z);
  for(let i=0;i<100;i++)mirror.render(1/60,true);
  assert.ok(Math.abs(mirror.shown.z-car.pose.z)<1e-5);
});
test('car reverses and does not drive through an obstacle or the map edge',()=>{
  const car=createRedCar(start);car.activate();car.enter('driver',start);
  const wall={x:2,z:8,halfX:4,halfZ:.45};
  tick(car,1,0,[wall]);
  assert.ok(car.pose.z>3.5&&car.pose.z<5.6,car.pose.z);
  assert.equal(redCarCollides(car.pose,bounds,[wall]),false);
  tick(car,-1,0,[],320);
  assert.ok(car.pose.z<0&&car.pose.z>=bounds.minZ+2.25,car.pose.z);
});
test('stale controls brake; departing driver frees exactly one seat',()=>{
  const car=createRedCar(start);car.activate();car.enter('driver',start);car.enter('guest',start);
  tick(car,1,0,[],40);
  assert.equal(car.leave('guest',()=>true).status,'moving');
  for(let i=100;i<180;i++)car.step(1/60,i*16.667,bounds,[]);
  assert.equal(car.pose.speed,0);
  assert.equal(car.leave('driver',()=>false).status,'blocked');
  assert.equal(car.leave('driver',()=>true).status,'ok');
  assert.equal(car.seatOf('guest'),1);
  car.enter('new driver',car.pose);
  assert.equal(car.seatOf('new driver'),0);
  car.remove('new driver');
  assert.equal(car.seatOf('new driver'),-1);
  assert.equal(car.seatOf('guest'),1);
});
test('exit searches a different door when the nearest one is blocked',()=>{
  const candidates=[];
  const pos=redCarExitPosition(start,0,p=>{candidates.push(p);return p.x<start.x;});
  assert.ok(candidates[0].x>start.x);
  assert.ok(pos.x<start.x);
  assert.notEqual(pos.x,start.x);
});

test('fuel is authoritative, burns in forward or reverse, and a dry tank cannot accelerate',()=>{
  const car=createRedCar(start);car.activate();car.enter('driver',start);
  const fuel=car.fuel;
  tick(car,0,0,[],180);
  assert.equal(car.fuel,fuel,'no idle penalty');
  tick(car,-1,0,[],90);
  assert.ok(car.fuel<fuel);
  const empty={...car.snapshot(),fuel:0,speed:0};
  car.sync(empty);
  tick(car,1,0,[],120);
  assert.equal(car.pose.z,empty.z);
  assert.equal(car.fuel,0);
});
test('a foot player near the flank can refuel; remote settings and filling sync',()=>{
  const car=createRedCar(start),guest=createRedCar(start);
  const pump={id:'pump-a1',x:4.65,z:3.45};
  car.activate();
  assert.equal(redCarFuelPump(car.pose,pump,[pump]),pump);
  assert.equal(redCarFuelPump(car.pose,pump,[{...pump,x:2,z:4}]),null,'nose-on park invalid');
  assert.equal(car.startFuel('guest',{x:50,z:50},[pump]),'pump-far');
  car.enter('driver',start);
  assert.equal(car.startFuel('driver',pump,[pump]),'not-ready');
  tick(car,1,0,[],34);
  assert.equal(car.startFuel('guest',pump,[pump]),'moving');
  car.remove('driver');
  assert.equal(car.startFuel('guest',pump,[pump]),'ok');
  assert.equal(car.startFuel('stranger',pump,[pump]),'fueling');
  assert.equal(car.enter('driver',car.pose),'fueling');
  let previous=car.fuel;
  for(let i=0;i<360;i++){
    car.step(1/60,i*16.7,bounds,[]);
    assert.ok(car.fuel>=previous);
    previous=car.fuel;
    guest.sync(JSON.parse(JSON.stringify(car.snapshot())));
    if(i===12)assert.equal(guest.fueling,'pump-a1');
  }
  assert.equal(car.fueling,null);
  assert.equal(guest.fuel,RED_CAR_TANK);
  assert.equal(car.startFuel('guest',pump,[pump]),'tank-full');
});
test('smoothed local camera inputs do not turn the vehicle and reset for each ride',()=>{
  const car=createRedCar(start),look=createRedCarLook();
  const before=car.snapshot();
  look.move(110,60,.008);
  assert.deepEqual(look.step(0),{yaw:0,pitch:0});
  const first=look.step(1/60);
  assert.ok(first.yaw<0&&first.yaw>-.88&&first.pitch<0&&first.pitch>-.48);
  const next=look.step(.25);
  assert.ok(next.yaw<first.yaw&&next.pitch<first.pitch);
  assert.deepEqual(car.snapshot(),before);
  look.reset();
  assert.deepEqual(look.step(1),{yaw:0,pitch:0});
});

test('the driver owns the replicated headlight cycle and the lamps turn off on exit',()=>{
  const car=createRedCar(start),guest=createRedCar(start);
  assert.equal(car.accessory('driver','headlights',0),false);
  car.activate();car.enter('driver',start);car.enter('rider',start);
  assert.equal(car.accessory('rider','headlights',30),false);
  assert.equal(car.accessory('driver','headlights',100),true);
  assert.equal(car.pose.headlights,1);
  assert.equal(car.accessory('driver','headlights',120),false);
  assert.equal(car.accessory('driver','headlights',260),true);
  const packet=car.snapshot();guest.sync(packet);guest.render(.1,true);
  assert.equal(guest.shown.headlights,2);
  assert.equal(car.accessory('driver','headlights',420),true);
  assert.equal(car.pose.headlights,0);
  assert.equal(car.accessory('driver','headlights',580),true);
  car.remove('driver');
  assert.equal(car.pose.headlights,0);
  guest.sync({...packet,headlights:999});
  assert.equal(guest.pose.headlights,0);
  guest.sync({...packet,headlights:undefined});
  assert.equal(guest.pose.headlights,0);
});
test('horn events are spatial, short lived, increasing and driver-authorized',()=>{
  const car=createRedCar(start),guest=createRedCar(start);
  car.activate();car.enter('driver',start);car.enter('rider',start);
  assert.equal(car.accessory('rider','horn',100),false);
  assert.equal(car.accessory('driver','beep',100),false);
  assert.equal(car.accessory('driver','horn',NaN),false);
  assert.equal(car.accessory('driver','horn',100),true);
  assert.equal(car.accessory('driver','horn',475),false);
  assert.deepEqual(car.snapshot().horn,{id:1,x:start.x,z:start.z});
  guest.sync(car.snapshot());assert.deepEqual(guest.horn,{id:1,x:start.x,z:start.z});
  car.step(0,651,bounds,[]);
  assert.equal(car.snapshot().horn,null);
  assert.equal(car.accessory('driver','horn',760),true);
  assert.equal(car.snapshot().horn.id,2);
  car.clear();
  assert.equal(car.snapshot().horn,null);
});

test('powered side windows are owned by the driver and survive authoritative replication',()=>{
  const car=createRedCar(start),guest=createRedCar(start);
  car.activate();car.enter('driver',start);car.enter('rider',start);
  assert.equal(car.accessory('rider','windows',20),false);
  assert.equal(car.accessory('driver','windows',21),true);
  assert.equal(car.accessory('driver','windows',730),false,'hand has time to complete its first reach');
  guest.sync(car.snapshot());guest.render(.1,true);
  assert.equal(guest.shown.windowsOpen,true);assert.equal(guest.shown.windowSerial,1);
  assert.equal(car.accessory('driver','windows',731),true);
  guest.sync(car.snapshot());guest.render(.1,true);
  assert.equal(guest.shown.windowsOpen,false);assert.equal(guest.shown.windowSerial,2);
});
test('a real shift waits for the hand, moves the lever, and completes before another reach',()=>{
  assert.deepEqual([-1,0,1,4.3,8.4,12.7].map(v=>redCarAutoGear(v)),['R','N','D1','D2','D3','D4']);
  assert.equal(redCarGearRequest(4.8,'D1',.7,false),'D1');
  assert.equal(redCarGearRequest(4.8,'D2',.7,false),'D2','wide hysteresis near the same threshold');
  assert.equal(redCarGearRequest(0,'D3',0,true),'D1','skips empty intermediate downshift reaches when fully stopped');
  assert.equal(redCarGearRequest(1,'D1',-.8,false),'D1','cannot select reverse until almost stopped');
  const road={minX:-500,maxX:500,minZ:-500,maxZ:500},car=createRedCar(start);
  car.activate();car.enter('driver',start);
  let now=0;
  const step=(gas,steer=0,brake=false)=>{now+=1000/60;car.input('driver',{gas,steer,brake},now);car.step(1/60,now,road,[]);};
  for(let i=0;i<7;i++)step(1);
  assert.equal(car.pose.gear,'N');
  assert.equal(car.pose.speed,0);
  const hand=redCarShiftFrame(car.pose.gear,car.pose.shift);
  assert.ok(hand.grip>.82&&hand.shifting);
  const follow=createRedCar(start);follow.sync(car.snapshot());
  const mirrored=follow.render(0,true);
  assert.deepEqual(redCarShiftFrame(mirrored.gear,mirrored.shift),hand,'a late join samples the authoritative reach phase');
  assert.ok(redCarShiftFrame(follow.render(.22,true).gear,follow.shown.shift).angle>hand.angle);
  assert.equal(redCarShiftFrame(follow.render(1,true).gear,follow.shown.shift).grip,0);
  assert.equal(redCarShiftFrame(follow.render(.1,true).gear,follow.shown.shift).grip,0,'no repeated reach with cached packet');
  for(let i=0;i<15;i++)step(1);
  assert.equal(car.pose.gear,'D1');assert.ok(car.pose.speed>1.35);
  const serial=car.pose.shiftSerial;
  for(let i=0;i<180;i++)step(0);
  assert.equal(car.pose.gear,'D1');assert.equal(car.pose.shiftSerial,serial,'stopping does not select neutral');
  for(let i=0;i<70;i++)step(-1);
  assert.equal(car.pose.gear,'R');assert.ok(car.pose.speed<0);
  const before=car.pose.shiftSerial;car.remove('driver');
  assert.equal(car.pose.gear,'N');assert.equal(car.pose.shift,null);assert.equal(car.pose.shiftSerial,before);
});

test('on selected slow sustained turns the right hand settles on the lever without shifting',()=>{
  const road={minX:-500,maxX:500,minZ:-500,maxZ:500},car=createRedCar(start);
  car.activate();car.enter('driver',start);
  let now=0;
  const frame=(steer,gas=.19)=>{now+=1000/60;car.input('driver',{gas,steer},now);car.step(1/60,now,road,[]);};
  for(let i=0;i<67;i++)frame(0);
  for(let i=0;i<75;i++)frame(.66);
  assert.ok(car.pose.turnGrip>.95&&car.pose.shift===null);
  const guest=createRedCar(start);guest.sync(car.snapshot());
  assert.ok(guest.render(.25,true).turnGrip>.95);
  const serial=car.pose.shiftSerial;
  for(let i=0;i<35;i++)frame(0);
  assert.equal(car.pose.turnGrip,0);assert.equal(car.pose.shiftSerial,serial);
  for(let i=0;i<60;i++)frame(-.65);
  assert.equal(car.pose.turnGrip,0,'not every turn causes the gesture');
});

test('saved-car recovery picks a clear marked station bay, preserves fuel, and never moves an occupied car',()=>{
  const alternate={x:5,z:3,yaw:0};
  const occupied={x:start.x,z:start.z,halfX:.55,halfZ:1};
  assert.deepEqual(redCarStationBay([start,alternate],bounds,[occupied],null),alternate);
  assert.equal(redCarStationBay([start,alternate],bounds,[occupied],null,[alternate]),null);
  const car=createRedCar(start,[alternate]),guest=createRedCar(start,[alternate]);
  car.activate();guest.sync(car.snapshot());guest.render(.1,true);
  assert.ok(car.restore({x:300,z:400,yaw:0,fuel:8.875},bounds,[occupied]));
  assert.equal(car.fuel,8.875);assert.deepEqual([car.pose.x,car.pose.z],[alternate.x,alternate.z]);
  guest.sync(car.snapshot());assert.equal(guest.render(.001,true).x,alternate.x,'recovered car does not ghost across the map');
  car.enter('driver',alternate);
  for(let i=0;i<230;i++)car.step(.15,100*i,bounds,[occupied],null,[]);
  assert.equal(car.pose.x,alternate.x);
});

test('an unoccupied car outside the station returns only after everyone is away',()=>{
  const road={minX:-500,maxX:500,minZ:-500,maxZ:500},car=createRedCar(start);
  car.activate();car.sync({...car.snapshot(),x:-24,z:5});
  const lastSeen={x:-24,z:6};
  for(let i=0;i<260;i++)car.step(.15,150*i,road,[],null,[lastSeen]);
  assert.equal(car.pose.x,-24,'no relocation while a player can still see it');
  for(let i=0;i<220;i++)car.step(.15,39000+150*i,road,[],null,[start]);
  assert.equal(car.pose.x,-24,'do not materialize on the person at the bay');
  car.step(.15,74600,road,[],null,[]);
  assert.equal(car.pose.x,start.x);assert.ok(car.pose.parkSerial>0);
});

test('cockpit cameras follow four distinct seat eye anchors on the chassis',()=>{
  const p={x:10,z:20,yaw:Math.PI/2};
  const eyes=[0,1,2,3].map(n=>redCarCockpitEye(p,n));
  assert.equal(new Set(eyes.map(v=>JSON.stringify(v))).size,4);
  assert.ok(eyes[0].x>eyes[2].x&&eyes[0].z<eyes[1].z);
  assert.ok(eyes.every(v=>v.y>1.20&&v.y<1.4));
});

test('driving forward turns wheel and vehicle toward the same side from the driver view',()=>{
  for(const [steer,sign] of [[1,-1],[-1,1]]){
    const car=createRedCar(start);car.activate();car.enter('driver',start);
    tick(car,1,steer,[],36);
    // Forward is +Z at yaw zero, so driver-view right is world -X.
    const screenDisplacement=-(car.pose.x-start.x);
    const rimTopScreenX=Math.sin(redCarSteeringWheelAngle(car.pose.steering));
    assert.equal(Math.sign(screenDisplacement),sign);
    assert.equal(Math.sign(rimTopScreenX),sign);
    const guest=createRedCar(start);guest.sync(car.snapshot());guest.render(.2,true);
    assert.equal(Math.sign(redCarSteeringWheelAngle(guest.shown.steering)),sign);
  }
  assert.equal(Math.abs(redCarSteeringWheelAngle(0)),0);
});

test('standard front wheels turn left and right with a tighter inside radius and stop straight at neutral',async()=>{
  const {redCarWheelAngles,redCarRackRequest}=await import('../son-cikis/player-car.mjs');
  const left=redCarWheelAngles(1),right=redCarWheelAngles(-1);
  assert.ok(left.left>left.right&&left.right>.55);
  assert.equal(left.left,-right.right);
  assert.equal(left.right,-right.left);
  assert.deepEqual(redCarWheelAngles(0),{left:0,right:0});
  assert.ok(redCarRackRequest(1,3)>.9);
  assert.ok(redCarRackRequest(1,17)<.36);
});

test('driver enters silently, throttle ignites once, passenger exit does not kill idle, driver exit does',()=>{
  const car=createRedCar(start),guest=createRedCar(start);
  car.activate();car.enter('driver',start);car.enter('friend',start);
  const frame=(gas,brake=false)=>{car.input('driver',{gas,steer:.45,brake},time+=16.7);car.step(1/60,time,bounds);};
  let time=0;
  frame(0);frame(1,true);
  assert.equal(car.pose.engineOn,false);
  assert.equal(car.pose.engineCue,0);
  frame(1);frame(1);
  assert.equal(car.pose.engineOn,true);assert.equal(car.pose.engineCue,1);
  guest.sync(car.snapshot());
  assert.equal(guest.pose.engineOn,true);
  assert.equal(guest.pose.engineCue,1);
  assert.ok(guest.pose.engineLoad>0);
  for(let i=0;i<70;i++)frame(0,true);
  assert.equal(car.pose.engineOn,true);
  assert.equal(car.pose.engineCueLeft,0);
  car.remove('friend');assert.equal(car.pose.engineOn,true);
  car.remove('driver');assert.equal(car.pose.engineOn,false);
  assert.equal(car.pose.engineCue,2);
  assert.ok(car.pose.engineCueLeft>0);
  guest.sync(car.snapshot());assert.equal(guest.pose.engineOn,false);
});

test('car sound uses listener radius, changing rev, and moving-only hard-brake skid',()=>{
  const heard=(distance,changes={})=>redCarSoundFrame({speed:18,gear:'D3',engineOn:true,engineLoad:.8,...changes},
    {x:distance,z:0},{x:0,z:0});
  assert.ok(heard(3).gain>heard(18).gain);
  assert.equal(heard(60).gain,0);
  assert.ok(heard(15).pan>.5);
  assert.ok(heard(1).driveRate>heard(1,{speed:0,engineLoad:0}).driveRate);
  assert.equal(heard(1,{speed:0,braking:1}).skid,0);
  assert.equal(heard(1,{braking:.2}).skid,0);
  assert.ok(heard(1,{braking:1}).skid>.1);
  assert.equal(heard(1,{engineOn:false}).idle,0);
  assert.equal(heard(1,{engineOn:false}).drive,0);
});

test('parking taps cause no damage; sustained wall contact counts one impact; a fresh impact can cause rollover',()=>{
  const start={x:0,z:0,yaw:0},road={minX:-70,maxX:70,minZ:-80,maxZ:80};
  const near={x:0,z:2.55,halfX:22,halfZ:.12},wall={x:0,z:20,halfX:22,halfZ:.24};
  const car=createRedCar(start),guest=createRedCar(start);car.activate();car.enter('driver',start);
  let now=0;
  function step(gas,blocks,stop=()=>false,count=300){
    for(let i=0;i<count;i++){
      now+=1000/60;car.input('driver',{gas,steer:0},now);car.step(1/60,now,road,blocks);
      if(stop())return;
    }
  }
  step(.17,[near],()=>false,300);
  assert.equal(car.durability,100);assert.equal(car.pose.roll,0);
  step(-1,[],()=>car.pose.z<-7);
  step(1,[wall],()=>car.durability<100,700);
  const after=car.durability;
  assert.ok(after<90&&after>40,after);assert.equal(car.pose.roll,0);
  step(1,[wall],()=>false,360);
  assert.equal(car.durability,after);
  const mirror=()=>guest.sync(JSON.parse(JSON.stringify(car.snapshot())));
  mirror();assert.equal(guest.durability,after);assert.equal(guest.pose.roll,0);
  for(let round=0;round<4&&car.durability>0;round++){
    step(-1,[wall],()=>car.pose.z<-7,850);
    step(1,[wall],()=>car.pose.speed===0&&car.pose.z>16,900);
    if(car.durability>0)assert.equal(car.pose.roll,0);
  }
  assert.equal(car.durability,0);assert.ok(car.pose.roll>0);
  step(1,[wall],()=>false,150);mirror();
  assert.equal(guest.durability,0);assert.ok(guest.render(1/60,true).roll>0);
});

test('restoring wreck does not repair it and an older snapshot does not erase known damage',()=>{
  const road={minX:-40,maxX:40,minZ:-40,maxZ:40},car=createRedCar({x:0,z:0,yaw:0});
  assert.equal(car.restore({vehicleId:'station-sedan',durability:0,fuel:12,x:6,z:-8,yaw:1},road),true);
  assert.equal(car.durability,0);assert.equal(car.pose.roll,Math.PI);assert.equal(car.enter('driver',car.pose),'tow');
  assert.deepEqual([car.pose.x,car.pose.z],[6,-8]);
  const {durability,...old}=car.snapshot();
  car.sync(old);assert.equal(car.durability,0);
  car.finishRecovery('rollover');assert.equal(car.durability,100);
  assert.equal(car.enter('driver',car.pose),'ok');
});

test('all cars take tighter city and parking turns in either direction but remain steady at road speed',()=>{
  const road={minX:-500,maxX:500,minZ:-500,maxZ:500};
  const measure=(vehicleId,speed,steer)=>{
    const park={x:0,z:0,yaw:0},car=createRedCar(park,[],{vehicleId});
    car.activate();car.enter('driver',park);
    const gear=speed<0?'R':speed>=13?'D4':speed>=9?'D3':speed>=5?'D2':'D1';
    const gas=speed<0?speed/car.vehicle.maxReverse:speed/car.vehicle.maxForward;
    car.sync({...car.snapshot(),speed,gear});
    let now=0,path=0,slip=0;
    const frame=value=>{now+=1000/60;car.input('driver',{gas,steer:value},now);car.step(1/60,now,road);};
    for(let i=0;i<45;i++)frame(0);
    const before=car.pose.yaw;
    for(let i=0;i<350&&Math.abs(car.pose.yaw-before)<Math.PI/2;i++){
      const prior={...car.pose};frame(steer);
      const dx=car.pose.x-prior.x,dz=car.pose.z-prior.z,dir=Math.sign(speed);
      path+=Math.hypot(dx,dz);
      const difference=Math.atan2(dx*dir,dz*dir)-car.pose.yaw;
      slip=Math.max(slip,Math.abs(Math.atan2(Math.sin(difference),Math.cos(difference))));
      assert.equal(car.durability,100);
    }
    assert.ok(Math.abs(car.pose.yaw-before)>=Math.PI/2,'turn makes a full 90 degrees');
    assert.equal(Math.sign(car.pose.yaw-before),Math.sign(steer*speed));
    assert.ok(Math.abs(car.pose.speed-speed)<.12,'steering does not stall the engine or cut throttle');
    const hold=car.pose.yaw;
    for(let i=0;i<24;i++)frame(0);
    assert.equal(car.pose.steering,0);
    assert.ok(Math.abs(car.pose.yaw-hold)<.28,'quick centering without a skid');
    assert.ok(slip<.065,'body and actual direction of travel do not slide sideways');
    return path;
  };
  for(const vehicle of ['station-sedan','rally-hatch','utility-pickup','desert-suv']){
    const left=measure(vehicle,3,1),right=measure(vehicle,3,-1),reverse=measure(vehicle,-3,-1);
    assert.ok(left<4.2&&Math.abs(left-right)<.05&&Math.abs(reverse-left)<.05);
    const city=measure(vehicle,8,1),highway=measure(vehicle,14,1);
    assert.ok(city>7&&city<9.7);
    assert.ok(highway>21&&highway<29&&highway>city*2);
  }
});
test('a grazing kerb permits the safe part of a turn without clipping or treating it as an impact',()=>{
  const park={x:0,z:0,yaw:0};
  function setup(blocks=[]){
    const car=createRedCar(park);car.activate();car.enter('driver',park);
    car.sync({...car.snapshot(),speed:4,gear:'D1',steering:1});
    car.input('driver',{gas:4/17,steer:1},0);
    car.step(1/60,0,bounds,blocks);
    return car;
  }
  const open=setup(),wall={x:.99,z:2.24,halfX:.009,halfZ:.25};
  assert.ok(redCarCollides(open.pose,bounds,[wall]));
  const nudged=setup([wall]);
  assert.ok(nudged.pose.yaw>0&&nudged.pose.yaw<open.pose.yaw);
  assert.equal(redCarCollides(nudged.pose,bounds,[wall]),false);
  assert.equal(nudged.durability,100);
  assert.ok(nudged.pose.speed>3.9);
});

test('full touch diagonals can accelerate and steer simultaneously without losing analog precision',async()=>{
  const {redCarTouchControls}=await import('../son-cikis/player-car.mjs');
  assert.deepEqual(redCarTouchControls(0,0),{gas:0,steer:0});
  for(const x of [-1,1])for(const y of [-1,1]){
    const full=redCarTouchControls(x*Math.SQRT1_2,y*Math.SQRT1_2);
    const half=redCarTouchControls(x*Math.SQRT1_2*.5,y*Math.SQRT1_2*.5);
    assert.ok(Math.abs(full.steer+x)<1e-9&&Math.abs(full.gas+y)<1e-9);
    assert.ok(Math.abs(half.steer+x*.5)<1e-9&&Math.abs(half.gas+y*.5)<1e-9);
  }
  const nearCenter=redCarTouchControls(.10,-.25);
  assert.ok(nearCenter.steer<-.10&&nearCenter.steer>-.12&&nearCenter.gas>.25&&nearCenter.gas<.28);
});
