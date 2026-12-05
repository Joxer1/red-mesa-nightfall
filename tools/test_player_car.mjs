import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRedCar,redCarCollides,redCarExitPosition,redCarSeatPosition} from '../son-cikis/player-car.mjs';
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
