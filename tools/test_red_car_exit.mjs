import {test} from 'node:test';
import assert from 'node:assert/strict';
import {redCarOffset,redCarCockpitEye,redCarExitPosition,createRedCar} from '../son-cikis/player-car.mjs';
import {RED_CAR_EXIT_MS,redCarBoardSide,makeRedCarExit,redCarBoardingFrame,readRedCarBoardings,snapshotRedCarBoardings} from '../son-cikis/assets/station-scenery/red-car-boarding.mjs';
const car={x:12.2,z:-17.3,yaw:1.1};
const localX=(p)=>Math.cos(car.yaw)*(p.x-car.x)-Math.sin(car.yaw)*(p.z-car.z);
test('all four exits start in their seat, open before crossing the side, close in reach and land',()=>{
 for(let seat=0;seat<4;seat++){
  const side=redCarBoardSide(seat),landing=redCarExitPosition(car,seat,()=>true);
  const move=makeRedCarExit(car,landing,seat,'rider',seat+1,100);
  const sample=t=>redCarBoardingFrame(move,car,100+t*RED_CAR_EXIT_MS);
  const a=sample(0),expect=redCarCockpitEye(car,seat);
  assert.deepEqual({x:a.eye.x,y:a.eye.y,z:a.eye.z},expect);
  assert.equal(sample(.10).inside,true);
  assert.ok(sample(.075).pitchBody>.075&&sample(.075).door===0,"the rider leans and reaches before the door opens");
  assert.ok(sample(.10).grip>.98&&sample(.10).door<.01);
  assert.ok(sample(.19).duck>.25&&sample(.19).seated<1);
  assert.ok(sample(.37).leadKnee>.85&&sample(.37).trailKnee===0);
  assert.ok(sample(.51).trailKnee>.9&&sample(.51).leadKnee<.25);
  assert.ok(sample(.42).door>.99&&localX(sample(.42).pose)*side<1.04);
  for(let t=.32;t<.60;t+=.002){
    const f=sample(t);
    if(Math.abs(localX(f.pose))>.91)assert.ok(f.door>.95);
  }
  const close=sample(.78);
  assert.ok(close.door<.60&&close.door>.35&&close.grip>.99);
  assert.ok(Math.abs(localX(close.pose)*side-1.43)<1e-8);
  assert.equal(close.inside,false);
  assert.equal(sample(1).door,0);
  assert.equal(sample(1).shown,true);
  assert.equal(sample(1).done,true);
  assert.ok(Math.hypot(sample(1).pose.x-landing.x,sample(1).pose.z-landing.z)<1e-8);
  assert.equal(makeRedCarExit(car,redCarOffset(car,-side*1.9,0),seat,'rider',5,0),null);
 }
});
test('spectators reconstruct exit phases through repeated snapshots while seat stays reserved',()=>{
 const state=createRedCar(car);state.activate();
 const start=redCarOffset(car,1.38,.43),landing=redCarExitPosition(car,0,()=>true);
 assert.equal(state.enter('rider',start,0),'ok');
 const exit=makeRedCarExit(car,landing,0,'rider',3,0), moves=new Map([['rider',exit]]);
 const p=snapshotRedCarBoardings(moves,2040);
 const seatPacket=state.snapshot().seats;
 const remote=readRedCarBoardings(p,null,3000,seatPacket);
 const frame=redCarBoardingFrame(remote.get('rider'),car,3000);
 assert.ok(frame.exit&&frame.door<.02&&frame.t>.86&&frame.shown);
 assert.equal(state.seatOf('rider'),0);
 const stale=snapshotRedCarBoardings(moves,1700);
 assert.equal(readRedCarBoardings(stale,remote,3000,seatPacket).get('rider').at,remote.get('rider').at);
 const result=state.leave('rider',p=>Math.hypot(p.x-landing.x,p.z-landing.z)<.001);
 assert.equal(result.status,'ok');
 assert.equal(state.seatOf('rider'),-1);
 assert.equal(readRedCarBoardings(p,remote,3000,state.snapshot().seats).size,0);
});
