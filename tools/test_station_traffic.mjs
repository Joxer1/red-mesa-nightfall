import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stationRoadPlan,newHighwayState,stepHighway,waitingHighwayDriver,
  claimHighwayDriver,highwaySnapshot,waitingDriverTarget,queueDriverFrame,QUEUE_MELTDOWN} from '../son-cikis/station-traffic.mjs';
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
test('both directions are visible near the station in the first 12 seconds',()=>{
  const state=newHighwayState();
  let eastPassed=false,westPassed=false,firstPull=false;
  for(let i=0;i<120;i++){
    next(state,.1);
    for(const c of state.cars){
      if(Math.abs(c.x-road.approach)>33)continue;
      if(c.direction===1&&c.z===road.far)eastPassed=true;
      if(c.direction===-1&&c.z===road.near)westPassed=true;
      if(c.phase==='turning')firstPull=true;
    }
  }
  assert.ok(eastPassed&&westPassed&&firstPull);
  const visitor=waitingHighwayDriver(state,road);
  assert.deepEqual([visitor.x,visitor.z,visitor.yaw],[road.pullEnd,road.holdZ,-Math.PI/2]);
});
test('visible road traffic keeps flowing alongside an occupied off-road queue',()=>{
  const state=newHighwayState(),passed=[new Set(),new Set()];
  for(let i=0;i<720;i++){
    next(state,.1);
    for(const c of state.cars)if(c.phase==='cruise'&&Math.abs(c.x-road.approach)<14)passed[c.direction===1?0:1].add(c.id);
  }
  assert.ok(passed.every(s=>s.size>=3));
  assert.ok(state.eastTrips>=4&&state.westTrips>=5);
  assert.ok(state.cars.length<=13);
  assert.deepEqual(highwaySnapshot(state).queueCount,3);
  const waiting=state.queue.map(id=>state.cars.find(c=>c.id===id));
  assert.ok(waiting.every(c=>c.phase==='waiting'&&c.z<road.near-2));
  for(let i=1;i<waiting.length;i++)assert.ok(waiting[i].x-waiting[i-1].x>=6);
});
test('the queue admits only its head, remaining cars move forward one slot without a jump',()=>{
  const state=newHighwayState();next(state,70);
  assert.equal(state.queue.length,3);
  const [first,second,third]=state.queue;
  const prior=state.cars.find(c=>c.id===second);
  const x=prior.x;
  assert.equal(claimHighwayDriver(state,road).id,first);
  assert.equal(claimHighwayDriver(state,road),null);
  next(state,.1);
  assert.ok(prior.x<x&&x-prior.x<.4);
  next(state,4);
  assert.equal(waitingHighwayDriver(state,road).id,second);
  assert.equal(claimHighwayDriver(state,road).id,second);
  assert.equal(claimHighwayDriver(state,road),null);
  next(state,4);
  assert.equal(waitingHighwayDriver(state,road).id,third);
});
test('an impatient driver honks at separate intervals before leaving the queue',()=>{
  const state=newHighwayState();next(state,11);
  const visitor=waitingHighwayDriver(state,road);
  assert.ok(visitor);
  assert.equal(state.horn,null);
  while(visitor.wait<=10.8)next(state,.1);
  assert.equal(state.horn,null);
  next(state,1);
  assert.deepEqual(state.horn,{id:1,x:road.pullEnd,z:road.holdZ,repeat:false});
  let lastHorn=-Infinity,revision=0;
  for(let i=0;i<1200&&visitor.phase==='waiting';i++){
    next(state,.1);
    if(state.horn?.id!==revision){
      if(revision)assert.ok(state.clock-lastHorn>=4.6);
      revision=state.horn.id;lastHorn=state.clock;
    }
  }
  assert.equal(visitor.honks,3);
  assert.ok(visitor.phase==='merging'||visitor.phase==='cruise');
  assert.ok(state.queue[0]!==visitor.id);
});
test('blocked traffic cannot teleport through the player car',()=>{
  const state=newHighwayState();next(state,3.1);
  const [car]=state.cars,before=car.x;
  stepHighway(state,road,.25,()=>.5,()=>true);
  assert.equal(car.x,before);
  stepHighway(state,road,.25,()=>.5,()=>false);
  assert.ok(car.x<before);
});

test('only one deterministic driver-side player receives the impatient reaction',()=>{
  const state=newHighwayState();next(state,11);
  const visitor=waitingHighwayDriver(state,road);
  assert.equal(visitor.id%3,1);
  const near=(id,x=visitor.x,z=visitor.z-1.9)=>({id,x,z});
  assert.deepEqual(waitingDriverTarget(visitor,[near('wrong-side',visitor.x,visitor.z+1.5),near('b'),near('a')]),
    near('a'));
  assert.equal(waitingDriverTarget(visitor,[near('remote',visitor.x-8)]),null);
  while(visitor.wait<8.1)stepHighway(state,road,.1,()=>.59,()=>false,[near('b'),near('a')]);
  assert.equal(visitor.reaction.kind,'comic');
  assert.equal(visitor.reaction.target.id,'a');
  const packet=highwaySnapshot(state);
  assert.deepEqual(packet.cars.find(c=>c.id===visitor.id).reaction,visitor.reaction);
  assert.notEqual(packet.cars.find(c=>c.id===visitor.id).reaction,visitor.reaction);
  // Head turns, middle finger rises, and only the latter hand strike sounds.
  state.nextEast=state.nextWest=Infinity;
  for(let i=0;i<7;i++)stepHighway(state,road,.1,()=>.59,()=>false,[near('a')]);
  const gesture=queueDriverFrame(visitor.reaction);
  assert.ok(gesture.look>.9&&gesture.flip>.9&&gesture.hornPress===0);
  assert.equal(state.horn,null);
  while(!state.horn)stepHighway(state,road,.025,()=>.59,()=>false,[near('a')]);
  const honk=queueDriverFrame(visitor.reaction);
  assert.ok(honk.hornArm>.9&&honk.hornPress>.8&&honk.flip===0);
  assert.equal(state.horn.id,1);
  next(state,2);
  assert.equal(visitor.reaction,null);
  assert.equal(visitor.comicShown,true);
});

test('polite queued drivers can honk without making the rude gesture',()=>{
  const state=newHighwayState();next(state,11);
  const visitor=waitingHighwayDriver(state,road);
  state.queue=[3];visitor.id=3;visitor.wait=10.9;
  const actors=[{id:'near',x:visitor.x,z:visitor.z-1.8}];
  for(let i=0;i<5;i++)stepHighway(state,road,.1,()=>.59,()=>false,actors);
  assert.equal(visitor.reaction.kind,'horn');
  assert.equal(queueDriverFrame(visitor.reaction).flip,0);
  assert.equal(state.horn.id,1);
});

test('only a rare long-wait driver bonks the wheel once on its last scheduled horn',()=>{
  const ready=(id,wait)=>{
    const state=newHighwayState();next(state,11);
    const car=waitingHighwayDriver(state,road);
    state.queue=[id];car.id=id;car.honks=2;car.wait=wait;
    state.nextEast=state.nextWest=Infinity;
    return [state,car];
  };
  const [state,car]=ready(4,QUEUE_MELTDOWN.wait-.2);
  const near=[{id:'neighbor',x:car.x,z:car.z-1.8}];
  stepHighway(state,road,.1,()=>.59,()=>false,near);
  assert.equal(car.reaction,undefined);
  stepHighway(state,road,.11,()=>.59,()=>false,near);
  assert.equal(car.reaction.kind,'meltdown');
  assert.equal(state.horn,null);
  next(state,.6);
  assert.ok(queueDriverFrame(car.reaction).bonk>.5);
  assert.equal(state.horn,null);
  stepHighway(state,road,.13,()=>.59);
  const packet=highwaySnapshot(state);
  assert.equal(packet.cars.find(c=>c.id===4).reaction.kind,'meltdown');
  assert.ok(queueDriverFrame(car.reaction).bonk>.9);
  assert.equal(packet.horn.kind,'meltdown');
  assert.equal(packet.horn.repeat,false);
  assert.equal(packet.horn.id,1);
  stepHighway(state,road,.45,()=>.59);
  const recoil=queueDriverFrame(car.reaction);
  assert.ok(recoil.bonk<.01&&recoil.yell>.9);
  next(state,6);
  assert.equal(car.reaction,null);
  assert.equal(state.horn.id,1);

  const [ordinary,other]=ready(5,QUEUE_MELTDOWN.wait+.1);
  next(ordinary,.5);
  assert.equal(other.reaction.kind,'horn');
  assert.equal(ordinary.horn.kind,undefined);
});
