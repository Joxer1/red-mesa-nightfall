import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stationRoadPlan,newHighwayState,stepHighway,waitingHighwayDriver,
  claimHighwayDriver,highwaySnapshot} from '../son-cikis/station-traffic.mjs';
const input={items:[...Array.from({length:7},(_,i)=>({part:'road-tile',
  position:[10*i-30,-.012,18],params:{length:10,width:8},rotY:90})),
  {id:'road-sedan',position:[-4,0,16]}, {id:'road-pickup',position:[26,0,20]},
  {id:'kerb-4',position:[10,0,14]}]};
const road=stationRoadPlan(input);
const next=(state,seconds,rng=()=>.59)=>{for(let i=0;i<seconds*10;i++)stepHighway(state,road,.1,rng);};
test('the extended lanes use the authored tile transform with 18 slabs beyond each end and no overlap',()=>{
  assert.deepEqual([road.west,road.east,road.near,road.far],[-215,215,16,20]);
  assert.equal(road.tiles.length,36);
  assert.deepEqual([road.tiles[0],road.tiles[1],road.tiles.at(-2),road.tiles.at(-1)],[-40,40,-210,210]);
  assert.ok(road.tiles.every(x=>x<road.first||x>road.last));
  assert.ok(road.holdZ<road.near-2);
});
test('the first arriving driver visibly traverses the near lane and pulls into the pocket with matching pose',()=>{
  const state=newHighwayState();next(state,3.1);
  let visitor=state.cars[0];
  assert.equal(visitor.phase,'cruise');
  assert.equal(visitor.direction,-1);
  assert.equal(visitor.z,road.near);
  next(state,4);
  assert.equal(visitor.phase,'turning');
  assert.ok(visitor.z<road.near&&visitor.z>road.holdZ);
  next(state,5);
  visitor=waitingHighwayDriver(state);
  assert.ok(visitor);
  assert.deepEqual([visitor.x,visitor.z,visitor.yaw],[road.pullEnd,road.holdZ,-Math.PI/2]);
  assert.equal(claimHighwayDriver(state),visitor);
  assert.equal(claimHighwayDriver(state),null);
  assert.equal(highwaySnapshot(state).cars.some(car=>car.id===visitor.id),false);
});
test('cars use both directions and the stream stays sparse instead of immediately wrapping',()=>{
  const state=newHighwayState();next(state,15);
  assert.equal(state.cars.length,1);
  next(state,2);
  const east=state.cars.find(c=>c.direction===1);
  assert.ok(east&&east.z===road.far&&east.x<road.first);
  let max=state.cars.length;
  for(let i=0;i<180;i++){
    next(state,1,()=>.5);
    max=Math.max(max,state.cars.length);
    if(i%8===0)claimHighwayDriver(state);
  }
  assert.ok(max<=4);
  assert.ok(state.serial<13);
});
test('a waiting driver honks at paced intervals and leaves if not served',()=>{
  const state=newHighwayState();next(state,11);
  const visitor=waitingHighwayDriver(state);
  assert.ok(visitor);
  while(visitor.age<9.5)next(state,.1);
  assert.equal(state.horn,null);
  next(state,1);
  assert.deepEqual(state.horn,{id:1,x:road.pullEnd,z:road.holdZ,repeat:false});
  next(state,12);
  assert.equal(state.horn.id,1);
  next(state,1);
  assert.equal(state.horn.id,2);
  assert.equal(state.horn.repeat,true);
  while(visitor.phase==='waiting')next(state,.1);
  assert.equal(state.horn.id,3);
  assert.equal(visitor.phase,'merging');
  next(state,5);
  assert.equal(visitor.phase,'cruise');
  assert.equal(visitor.z,road.near);
  assert.ok(visitor.x<road.mergeEnd);
});
test('blocked red car can hold back lane traffic without teleporting through it',()=>{
  const state=newHighwayState();next(state,3.1);
  const [car]=state.cars,before=car.x;
  stepHighway(state,road,.25,()=>.5,()=>true);
  assert.equal(car.x,before);
  stepHighway(state,road,.25,()=>.5,()=>false);
  assert.ok(car.x<before);
});
