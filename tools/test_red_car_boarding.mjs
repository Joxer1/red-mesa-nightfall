import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRedCar,redCarCockpitEye,redCarOffset} from '../son-cikis/player-car.mjs';
import {RED_CAR_BOARD_MS,RED_CAR_BOARD_BEATS,redCarBoardSide,makeRedCarBoarding,selectRedCarBoarding,selectRedCarExit,redCarBoardingFrame,readRedCarBoardings,snapshotRedCarBoardings} from '../son-cikis/assets/station-scenery/red-car-boarding.mjs';
const car={x:12.2,z:-17.3,yaw:1.1};
const allowed=(slot)=>({...redCarOffset(car,redCarBoardSide(slot)*1.35,slot<2?.16:-.48),y:0,yaw:-.5,pitch:-.23});
test('each correctly approached door opens before the matching traveler crosses the sill',()=>{
 for(let slot=0;slot<4;slot++){
  const move=makeRedCarBoarding(car,allowed(slot),slot,'guest',slot+1,1000);
  assert.ok(move);
  const at=t=>redCarBoardingFrame(move,car,1000+t*RED_CAR_BOARD_MS);
  assert.equal(at(0).door,0);assert.equal(at(0).eye.pitch,-.23);
  const b=RED_CAR_BOARD_BEATS.enter,p=1e-9;
  assert.ok(at(b.grasp).door<p);assert.ok(at(b.grasp).grip>.98);
  assert.ok(at(b.open).door>.99);assert.ok(at(.52).duck>.85);
  assert.equal(at(b.open-p).feet[0].sweep,0);assert.equal(at(b.open-p).feet[1].sweep,0);
  assert.ok(Math.abs(at(.45).feet[0].sweep-at(.45).feet[1].sweep)>0);
  assert.ok(at(.57).feet.some(f=>f.sweep>.25&&f.sweep<1));
  assert.ok(at(b.sit+p).settled>.99);assert.equal(at(.84).shown,true);
  assert.ok(at(.86).insideGrip);assert.ok(at(.86).grip>.98);
  assert.ok(at(.94).door<.25);assert.equal(at(1).door,0);
  assert.notEqual(at(.34).headTurn,0);
  const eye=redCarCockpitEye(car,slot),final=at(1).eye;
  assert.ok(Math.hypot(final.x-eye.x,final.y-eye.y,final.z-eye.z)<1e-10);
  assert.ok(Math.abs(Math.sin(final.yaw-(car.yaw+Math.PI)))<1e-10);
 }
 assert.equal(makeRedCarBoarding(car,allowed(1),0,'guest',5,2000),null);
});
test('host snapshots attach the same boarding timeline to the reserved seat',()=>{
 const a=makeRedCarBoarding(car,allowed(0),0,'host',2,1000);
 const b=makeRedCarBoarding(car,allowed(2),2,'guest',3,1200);
 const map=new Map([[a.actor,a],[b.actor,b]]);
 const packet=snapshotRedCarBoardings(map,1630);
 const seats=['host',null,'guest',null];
 const r=readRedCarBoardings(packet,null,2630,seats);
 assert.equal(r.size,2);
 for(const m of [a,b])assert.deepEqual(redCarBoardingFrame(m,car,1700),redCarBoardingFrame(r.get(m.actor),car,2700));
 assert.equal(readRedCarBoardings(packet,null,2630,['guest',null,null,null]).size,0);
 const late=readRedCarBoardings(packet,r,2700,seats);
 assert.equal(late.get('guest').at,r.get('guest').at);
});

test('a stranger on the occupied driver side can board a free rear seat, and an opposite-side passenger may board first',()=>{
  assert.equal(selectRedCarBoarding(car,allowed(2),['host',null,null,null],'guest',4,0).slot,2);
  assert.equal(selectRedCarBoarding(car,allowed(1),[null,null,null,null],'guest',4,0).slot,1);
  assert.equal(selectRedCarBoarding(car,allowed(0),[null,null,null,null],'guest',4,0).slot,0);
  assert.equal(selectRedCarBoarding(car,allowed(0),['host',null,'third',null],'guest',4,0),null);
});

test('authority reserves exactly the selected free seat without changing old entry callers',()=>{
  const model=createRedCar(car); model.activate();
  assert.equal(model.enter('guest',allowed(1),1),'ok');
  assert.deepEqual(model.occupants(),[null,'guest',null,null]);
  assert.equal(model.enter('new',allowed(1),1),'full');
  assert.equal(model.enter('new',allowed(2),9),'full');
  assert.equal(model.enter('host',allowed(0)),'ok');
  assert.equal(model.enter('new',allowed(2),2),'ok');
  assert.deepEqual(model.occupants(),['host','guest','new',null]);
});


test('exit is door-first, leaves its correct side without crossing a wall, then closes once legs are on the ground',()=>{
 const seats=['host',null,null,'guest'];
 for(const slot of [0,3]){
   const m=selectRedCarExit(car,slot,seats[slot],2,1000,()=>true,()=>.12);
   assert.ok(m);
   assert.equal(selectRedCarExit(car,slot,seats[slot],2,1000,()=>false),null);
   const at=t=>redCarBoardingFrame(m,car,1000+t*RED_CAR_BOARD_MS);
   assert.equal(at(0).door,0);assert.equal(at(0).settled,1);
   const b=RED_CAR_BOARD_BEATS.exit;
   assert.ok(at(b.grasp).insideGrip&&at(b.grasp).grip>.98);
   assert.ok(at(.17).door>.75&&at(.17).settled===1);
   assert.equal(at(b.open+1e-7).door,1);assert.equal(at(.20).seated,1);
   assert.ok(at(.51).door>.99&&at(.51).duck>.9);
   assert.ok(at(.70).door<1&&at(.70).grip>.98&&!at(.70).insideGrip);
   assert.ok(at(.70).feet.every(f=>f.sweep===0));
   const entry=makeRedCarBoarding(car,allowed(slot),slot,'probe',9,1000);
   const restored=redCarBoardingFrame(entry,car,1000+.63*RED_CAR_BOARD_MS);
   assert.notEqual(at(.37).feet[0].sweep,restored.feet[0].sweep);
   assert.equal(at(1).door,0);assert.equal(at(1).pose.y,.12);
   assert.ok(Math.hypot(at(1).pose.x-m.x,at(1).pose.z-m.z)<1e-8);
   const ms=new Map([[m.actor,m]]),wire=snapshotRedCarBoardings(ms,1400);
   const rx=readRedCarBoardings(wire,null,2200,seats).get(m.actor);
   assert.deepEqual(redCarBoardingFrame(rx,car,2300),redCarBoardingFrame(m,car,1500));
 }
});
