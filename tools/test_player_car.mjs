import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRedCar,createRedCarLook,RED_CAR_TANK,redCarFuelPump,redCarCollides,redCarExitPosition,redCarSeatPosition,redCarCockpitEye,redCarAutoGear} from '../son-cikis/player-car.mjs';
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
  tick(car,1,0,[],40);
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
  tick(car,1,0,[],16);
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
test('automatic gear is selected by signed speed without flapping at a threshold',()=>{
  const sequence=[-1,0,1,4.3,8.4,12.7].map(v=>redCarAutoGear(v));
  assert.deepEqual(sequence,['R','N','D1','D2','D3','D4']);
  assert.equal(redCarAutoGear(8.0,'D3'),'D3');
  assert.equal(redCarAutoGear(8.0,'D2'),'D2');
  const car=createRedCar(start),guest=createRedCar(start);
  car.activate();car.enter('driver',start);
  car.input('driver',{gas:1,steer:.65},330);
  car.step(.15,330,bounds,[]);
  guest.sync(car.snapshot());guest.render(.25,true);
  assert.equal(car.pose.gear,'D1');assert.equal(guest.shown.gear,'D1');
  assert.equal(guest.shown.shiftSerial,1);
  assert.ok(guest.shown.steering>.55&&guest.shown.steering<.66);
  car.remove('driver');
  assert.equal(car.pose.gear,'N');assert.equal(car.pose.steering,0);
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
