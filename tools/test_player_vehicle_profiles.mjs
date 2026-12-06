import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRedCar,PLAYER_VEHICLES,DEFAULT_PLAYER_VEHICLE} from '../son-cikis/player-car.mjs';
import {redCarSoundFrame} from '../son-cikis/assets/station-scenery/red-car-audio.mjs';
const park={x:0,z:0,yaw:0};
const bounds={minX:-250,maxX:250,minZ:-250,maxZ:250};
const variants=Object.values(PLAYER_VEHICLES).filter(v=>v.automatic);

test('each alternative automatic accelerates forward, brakes before reverse, and never moves the gear hand',()=>{
  for(const profile of variants){
    const host=createRedCar(park,[],{vehicleId:profile.id});
    host.activate();
    assert.equal(host.enter('driver',park),'ok');
    assert.equal(host.enter('passenger',park),'ok');
    let now=0;
    function drive(gas,steer,frames){
      for(let i=0;i<frames;i++){
        now+=1000/60;host.input('driver',{gas,steer},now);host.step(1/60,now,bounds);
        const shown=host.render(1/60,false);
        assert.equal(shown.gear,'N',profile.id);
        assert.equal(shown.shift,null,profile.id);
        assert.equal(shown.turnGrip,0,profile.id);
        assert.equal(host.pose.shiftSerial,0,profile.id);
      }
    }
    drive(1,0,120);
    assert.ok(host.pose.speed>7,profile.id);
    assert.match(host.pose.gear,/^D/);
    assert.equal(host.accessory('driver','windows',3600),true);
    assert.equal(host.accessory('driver','headlights',3600),true);
    const prior=host.pose.speed;
    drive(-1,0,8);
    assert.ok(host.pose.speed>0&&host.pose.speed<prior,'must slow first');
    drive(-1,0,160);
    assert.ok(host.pose.speed<-2,profile.id);
    assert.equal(host.pose.gear,'R');
    const guest=createRedCar(park);
    guest.sync({...host.snapshot(),shift:{from:'D1',to:'D2',age:.30},turnGrip:1,shiftSerial:4});
    assert.equal(guest.vehicle.id,profile.id);
    assert.equal(guest.seatOf('passenger'),1);
    assert.equal(guest.pose.windowsOpen,true);
    assert.equal(guest.pose.headlights,1);
    assert.equal(guest.render(1/60,true).shift,null,'automatic guests cannot apply a lever animation packet');
    assert.equal(guest.shown.turnGrip,0);
  }
});

test('new vehicles fill to distinct capacities and legacy save and wire data remain a 42L sedan',()=>{
  assert.deepEqual(variants.map(p=>p.tank),[66,82,64,100]);
  for(const profile of variants){
    const host=createRedCar(park,[],{vehicleId:profile.id,lockVehicle:true});
    host.activate();
    const pump={id:'fuel',x:2.65,z:0};
    assert.equal(host.startFuel('driver',park,[pump]),'ok');
    for(let i=0;i<120;i++)host.step(.15,i*150,bounds);
    assert.equal(host.fuel,profile.tank);
    assert.equal(host.fueling,null);
    assert.equal(host.startFuel('driver',park,[pump]),'tank-full');
    const guest=createRedCar(park,[],{vehicleId:profile.id,lockVehicle:true});
    guest.sync({...host.snapshot(),fuel:999});
    assert.equal(guest.tank,profile.tank);
    assert.equal(guest.fuel,profile.tank);
  }
  const host=createRedCar(park);
  host.restore({fuel:23},bounds);
  assert.equal(host.vehicle.id,DEFAULT_PLAYER_VEHICLE);
  const legacy={...host.snapshot(),fuel:120};
  delete legacy.vehicleId;
  const guest=createRedCar(park,[],{vehicleId:variants[0].id});
  guest.sync(legacy);
  assert.equal(guest.vehicle.id,DEFAULT_PLAYER_VEHICLE);
  assert.equal(guest.fuel,42);
});

test('selection rejects busy vehicles and persists a separate fuel level for every garage model',()=>{
  const car=createRedCar(park);
  assert.equal(car.selectVehicle('rally-hatch'),false);
  car.activate();
  assert.equal(car.selectVehicle('__proto__'),false);
  assert.equal(car.enter('driver',park),'ok');
  assert.equal(car.selectVehicle('rally-hatch'),false);
  car.remove('driver');
  assert.equal(car.selectVehicle('rally-hatch'),true);
  car.sync({...car.snapshot(),fuel:37,durability:63});
  assert.equal(car.selectVehicle('utility-pickup'),true);
  const save=car.garageSave();
  assert.deepEqual(save,{vehicleId:'utility-pickup',fuel:30,
    fuelByVehicle:{'station-sedan':16,'rally-hatch':37,'utility-pickup':30},durability:100,
    durabilityByVehicle:{'station-sedan':100,'rally-hatch':63,'utility-pickup':100}});
  const restored=createRedCar(park);
  restored.restore(save,bounds);
  assert.equal(restored.vehicle.id,'utility-pickup');
  assert.equal(restored.selectVehicle('rally-hatch'),true);
  assert.equal(restored.fuel,37);assert.equal(restored.durability,63);
});

test('profile audio has distinct ignition, timbre and engine loop rate while retaining spatial falloff',()=>{
  const take=(vehicleId,x=3)=>redCarSoundFrame({vehicleId,speed:9,gear:'D2',engineOn:true,engineLoad:.8},
    {x,z:0},{x:0,z:0},0);
  const sounds=Object.keys(PLAYER_VEHICLES).map(id=>take(id));
  for(const key of ['driveRate','idleRate','ignitionRate','tone'])assert.equal(new Set(sounds.map(v=>v[key])).size,sounds.length,key);
  assert.ok(take('rally-hatch').driveRate>take(DEFAULT_PLAYER_VEHICLE).driveRate);
  assert.ok(take('utility-pickup').tone<take('desert-suv').tone);
  assert.equal(take('rally-hatch',70).gain,0);
  assert.deepEqual(take('unknown'),take(DEFAULT_PLAYER_VEHICLE));
});
