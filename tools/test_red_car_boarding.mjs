import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createRedCar,redCarCockpitEye,redCarOffset} from '../son-cikis/player-car.mjs';
import {RED_CAR_BOARD_MS,redCarBoardSide,makeRedCarBoarding,selectRedCarBoarding,redCarBoardingFrame,readRedCarBoardings,snapshotRedCarBoardings} from '../son-cikis/assets/station-scenery/red-car-boarding.mjs';
const car={x:12.2,z:-17.3,yaw:1.1};
const allowed=(slot)=>({...redCarOffset(car,redCarBoardSide(slot)*1.35,slot<2?.16:-.48),y:0,yaw:-.5,pitch:-.23});
test('each correctly approached door opens before the matching traveler crosses the sill',()=>{
 for(let slot=0;slot<4;slot++){
  const move=makeRedCarBoarding(car,allowed(slot),slot,'guest',slot+1,1000);
  assert.ok(move);
  const at=t=>redCarBoardingFrame(move,car,1000+t*RED_CAR_BOARD_MS);
  assert.equal(at(0).door,0);assert.equal(at(0).eye.pitch,-.23);
  assert.ok(at(.22).grip>.6);
  assert.ok(at(.44).door>.96);assert.ok(at(.52).duck>.85);
  assert.ok(at(.144).duck>.03&&at(.144).grip>.95&&at(.144).door===0);
  assert.ok(at(.38).leadKnee>.8&&at(.38).trailKnee===0);
  assert.ok(at(.57).trailKnee>.9&&at(.57).leadKnee===0);
  assert.ok(at(.79).settled>.4);assert.equal(at(.84).shown,true);
  assert.ok(at(.88).inside&&at(.88).grip>.9&&at(.88).door<.4);
  assert.equal(at(.98).shown,false);
  for(let n=1;n<=100;n++){
    const f=at(n/100),prev=at((n-1)/100);
    assert.ok(Math.hypot(f.eye.x-prev.eye.x,f.eye.y-prev.eye.y,f.eye.z-prev.eye.z)<.10);
  }
  assert.ok(at(.94).door<.25);assert.equal(at(1).door,0);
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
