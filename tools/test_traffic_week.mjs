import test from 'node:test';
import assert from 'node:assert/strict';
import {trafficDayProfile,normalizeTrafficCheckpoint} from '../son-cikis/traffic-day.mjs';
import {stationRoadPlan,newHighwayState,stepHighway,highwaySnapshot,trafficCheckpoint,restoreHighway,
  activeQueueDepartureVoice,queueDriverFrame,QUEUE_DEPARTURE,queuePatience,waitingHighwayDriver,
  trafficDriverLine} from '../son-cikis/station-traffic.mjs';
import {cleanShiftSave} from '../son-cikis/shift-save.mjs';

const road=stationRoadPlan({items:[...Array.from({length:7},(_,i)=>({part:'road-tile',position:[10*i-30,-.012,18],params:{length:10,width:8},rotY:90})),
  {id:'road-sedan',position:[-4,0,16]},{id:'road-pickup',position:[26,0,20]},{id:'kerb-4',position:[10,0,14]}]});
const checkpoint=queued=>({version:1,queued});
const rand=()=>.5;
const step=(s,day=1,actors=[],block=()=>false)=>stepHighway(s,road,.1,rand,block,actors,null,day);
const run=(s,sec,day=1,actors=[],block=()=>false)=>{
  let maxMoving=0,maxQueue=0;
  for(let i=0;i<sec*10;i++){step(s,day,actors,block);maxMoving=Math.max(maxMoving,s.cars.length-s.queue.length);maxQueue=Math.max(maxQueue,s.queue.length);}
  return {maxMoving,maxQueue};
};
test('five bounded busy days and two visibly calmer days recur on the saved world calendar',()=>{
  assert.deepEqual(Array.from({length:14},(_,i)=>trafficDayProfile(i+1).quiet),
    [false,false,false,false,false,true,true,false,false,false,false,false,true,true]);
  const wk=newHighwayState(),we=newHighwayState();
  const m=run(wk,200,2),q=run(we,200,7);
  assert.ok(wk.westTrips>we.westTrips*1.35&&wk.eastTrips>we.eastTrips*1.20);
  assert.ok(Math.max(m.maxMoving,q.maxMoving)<=10);
  assert.ok(m.maxQueue<=3&&q.maxQueue<=2);
  assert.ok(wk.westTrips>9&&we.westTrips>6);
});
test('save acceptance preserves valid queue count, ignoring malformed optional payloads and legacy absence',()=>{
  const save={version:1,savedAt:12,mode:'host',player:{position:{x:0,y:0,z:0},yaw:0,pitch:0,character:'camper',color:'#ffffff'},
    world:{cash:300,stock:0,served:0,shopOpened:true,generatorFound:false,shelfLayout:{installed:[],available:0},shelves:[],crates:[],
      supplier:{supply:0,bulk:0,premium:0},redCar:{x:0,z:0,yaw:0,fuel:60},doors:{store:true,staff:false,garage:false}}};
  // Catalog IDs can change independently of traffic.
  return import('../son-cikis/store-economy.mjs').then(({SUPPLIER_IDS})=>{
    save.world.supplier=Object.fromEntries(SUPPLIER_IDS.map(id=>[id,0]));
    assert.equal(cleanShiftSave(save).world.traffic,undefined);
    save.world.traffic={version:1,queued:2,cars:[{id:0}]};
    assert.deepEqual(cleanShiftSave(save).world.traffic,checkpoint(2));
    save.world.traffic={version:1,queued:132};
    assert.equal(cleanShiftSave(save).world.traffic,undefined);
    assert.equal(normalizeTrafficCheckpoint({version:2,queued:2}),null);
  });
});
test('legacy continue primes both lanes immediately, with a small weekday station queue',()=>{
  const s=newHighwayState();
  assert.equal(s.cars.length,0);
  restoreHighway(s,road,null,1,[{x:road.approach,z:road.z-12}],()=>false,rand);
  const mirrored=JSON.parse(JSON.stringify(highwaySnapshot(s)));
  assert.ok(mirrored.cars.some(c=>c.phase==='cruise'&&c.z===road.near));
  assert.ok(mirrored.cars.some(c=>c.phase==='cruise'&&c.z===road.far));
  assert.equal(mirrored.queueCount,1);
  assert.ok(waitingHighwayDriver(s,road));
  assert.equal(mirrored.horn,null);assert.equal(mirrored.shout,null);
  assert.equal(trafficCheckpoint(s,true).queued,2);
  const count=s.cars.length;
  restoreHighway(s,road,checkpoint(3),1,[],()=>false,rand);
  assert.equal(s.cars.length,count);
});
test('resume never creates a bumper next to a player or the restored car; missed patrons approach safely',()=>{
  const s=newHighwayState(),walker={x:road.pullEnd,z:road.holdZ};
  const carBody=(car,x,z)=>z===road.far&&Math.abs(x-(road.approach-54))<7;
  restoreHighway(s,road,checkpoint(3),1,[walker],carBody,rand);
  assert.equal(s.queue.length,0);assert.equal(s.resumeDemand,3);
  assert.ok(s.cars.every(c=>Math.hypot(c.x-walker.x,c.z-walker.z)>=24&&!carBody(c,c.x,c.z)));
  run(s,33,1);
  assert.ok(s.queue.length>0);
  assert.ok(s.resumeDemand<3);
  assert.ok(s.queue.every(id=>s.cars.find(c=>c.id===id).z<=road.near+.01));
  const we=newHighwayState();
  restoreHighway(we,road,checkpoint(3),6,[],()=>false,rand);
  assert.equal(we.queue.length,2);
});
test('distant roadside saves receive visible traffic without placing a car on their lane position',()=>{
  const s=newHighwayState(),walker={x:road.approach-115,z:road.z};
  restoreHighway(s,road,checkpoint(0),1,[walker],()=>false,rand);
  assert.ok(s.cars.filter(c=>Math.hypot(c.x-walker.x,c.z-walker.z)<65).length>=2);
  assert.ok(s.cars.every(c=>Math.hypot(c.x-walker.x,c.z-walker.z)>=25));
});
test('an angry driver gestures, voices a shared timed line, then waits for a safe pull-out',()=>{
  const s=newHighwayState();
  restoreHighway(s,road,checkpoint(2),1,[],()=>false,rand);
  s.nextWest=s.nextEast=Infinity;
  s.cars=s.cars.filter(c=>s.queue.includes(c.id));
  const c=s.cars[0],following=s.cars[1];
  c.wait=queuePatience(c.id)+.1;c.honks=3;
  following.honks=3;
  // Hold the lane with the saved red car to keep the queue stationary
  // until the angry driver's speech and hand gesture are done.
  const red=(car,x,z)=>x===road.mergeEnd&&z===road.near;
  step(s,1,[],red);
  assert.equal(c.reaction.kind,'queue-exit');
  assert.equal(waitingHighwayDriver(s,road),null);
  const first=c.x;
  run(s,1.15,1,[],red);
  const packet=JSON.parse(JSON.stringify(highwaySnapshot(s))),other=packet.cars.find(a=>a.id===c.id);
  assert.ok(trafficDriverLine(packet.shout.key).includes('gidiyorum'));
  assert.equal(packet.shout.key,other.reaction.lineKey);
  assert.equal(packet.horn.kind,'queue-exit');
  assert.ok(queueDriverFrame(other.reaction).shrug>.3);
  assert.deepEqual(queueDriverFrame(other.reaction),queueDriverFrame(c.reaction));
  const late=activeQueueDepartureVoice(packet);
  assert.equal(late.key,packet.shout.key);
  assert.ok(late.offset>0&&late.offset<1.6);
  run(s,QUEUE_DEPARTURE.duration+1,1,[],red);
  assert.equal(c.phase,'waiting');assert.equal(c.x,first);
  step(s);assert.equal(c.phase,'merging');
  const followingX=following.x;
  step(s);assert.ok(c.x<first&&c.z>road.holdZ&&following.x<followingX);
  run(s,6);
  assert.ok(s.cars.includes(c)&&c.phase==='cruise'&&c.z===road.near);
  assert.equal(s.queue[0],following.id);
});
