import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stationRoadPlan,newHighwayState,stepHighway,highwaySnapshot} from '../son-cikis/station-traffic.mjs';
import {angerMeter,queueAngerTarget,tickAnger,beginAnger,disableAngryDriver,stepAngryDriver,angryDriverFrame,driverAngerFace,angerEmojiFrame,ANGER} from '../son-cikis/driver-anger.mjs';
const road=stationRoadPlan({items:[...Array.from({length:7},(_,i)=>({part:'road-tile',position:[10*i-30,0,18],params:{length:10,width:8},rotY:90})),{id:'road-sedan',position:[0,0,16]},{id:'road-pickup',position:[0,0,20]}]});
const make=(id,x,dir=1)=>({id,x,z:dir>0?road.far:road.near,direction:dir,yaw:dir*Math.PI/2,phase:'cruise',style:'sedan',roadSpeed:0,speed:15,age:0,honks:0});
test('patience ring increases gradually, resets for new target and fades when clear',()=>{
 const c=make(4,0),a={id:'host',x:3,z:c.z};
 assert.equal(angerMeter(c),0);tickAnger(c,1,a,1);assert.ok(angerMeter(c)>0&&angerMeter(c)<.3);
 const before=angerMeter(c);tickAnger(c,1,a,2);assert.ok(angerMeter(c)>before);
 tickAnger(c,1,{...a,id:'guest'},3);assert.equal(angerMeter(c),before);
 tickAnger(c,1,null,4);assert.equal(angerMeter(c),0);
});
test('queued motorists share original actual blocker and independently exit, capped by the shared group limit',()=>{
 for(const dir of [-1,1]){
   const state=newHighwayState();state.nextEast=state.nextWest=Infinity;
   const cars=Array.from({length:5},(_,i)=>make(i+1,-dir*i*6.1,dir));
   state.cars=cars;const guest={id:'guest',x:dir*2.94,z:cars[0].z};
   const tick=()=>stepHighway(state,road,.05,()=>.5,()=>false,[guest]);
   for(let i=0;i<95;i++)tick();
   const before=highwaySnapshot(state);assert.ok(before.cars[0].meter>.5);assert.ok(before.cars[1].meter>.25);
   for(let i=0;i<110;i++)tick();
   const attack=cars.filter(c=>c.punch?.dynamic);
   assert.ok(attack.length===5&&attack.length<=ANGER.groupLimit,JSON.stringify(cars.map(c=>[c.id,c.phase,c.angerTime])));
   assert.ok(attack.some(c=>c.punch.group));assert.ok(attack.every(c=>c.punch.target==='guest'));
   assert.equal(new Set(attack.map(c=>c.punch.weapon)).size>=2,true);
   const snapshot=highwaySnapshot(state);assert.equal(snapshot.cars.find(c=>c.id===attack[0].id).punch.stage,attack[0].punch.stage);
 }
});
test('ordinary stopped traffic without a blocker never propagates rage',()=>{
 const a=make(1,0),b=make(2,-6);assert.equal(queueAngerTarget(b,[a,b],[]),null);
 const state=newHighwayState();state.nextEast=state.nextWest=Infinity;state.cars=[a,b];
 for(let i=0;i<200;i++)stepHighway(state,road,.05,()=>.5,()=>true,[]);
 assert.ok(!state.cars.some(c=>c.punch?.dynamic));
});
test('chase tracks moving target; shock and punch interrupt, fall, recover, return and board',()=>{
 for(const kind of ['shock','punch']){
  const c=make(2,0),a={id:'guest',x:2.94,z:c.z};beginAnger(c,a,road);
  for(let i=0;i<25;i++)stepAngryDriver(c,.05,[a]);assert.equal(c.punch.stage,'chase');
  a.x=12;a.z+=4;const x=c.punch.atX;
  for(let i=0;i<30;i++)stepAngryDriver(c,.05,[a]);assert.ok(c.punch.atX>x+3);
  assert.equal(angryDriverFrame(c.punch).pose,'run');
  assert.ok(disableAngryDriver(c,kind));assert.equal(disableAngryDriver(c,kind),false);
  let result=null;for(let i=0;i<200&&!result?.done;i++){
    result=stepAngryDriver(c,.05,[a]);
    if(i===10)assert.ok(angryDriverFrame(c.punch).fall>.9);
    assert.ok(!result?.target);
  }
  assert.ok(result?.done&&result.escaped);
 }
});
test('hit is sampled only in range and does not strike through a wall',()=>{
 const c=make(1,0),a={id:'guest',x:3,z:c.z};beginAnger(c,a,road);
 Object.assign(c.punch,{stage:'strike',atX:2,atZ:a.z,time:.48,hit:false});
 assert.equal(stepAngryDriver(c,.05,[a],()=>true),null);
 Object.assign(c.punch,{stage:'strike',time:.48,hit:false});
 assert.equal(stepAngryDriver(c,.05,[a])?.target,'guest');
 assert.equal(stepAngryDriver(c,.05,[a]),null);
});

import {sampleCampFace} from '../son-cikis/camp-facial-acting.mjs';
test('emoji face continuously changes brows, eyes, jaw, color and movement at fixed patience',()=>{
 const frames=Array.from({length:100},(_,i)=>angerEmojiFrame(.87,'wait',i*.037));
 for(const key of ['eyeHeight','browTilt','mouthOpen','heat','shake'])assert.ok(new Set(frames.map(f=>f[key].toFixed(3))).size>10,key);
 assert.ok(Math.min(...frames.map(f=>f.eyeHeight))<1.5,'blink produces distinct eyelids');
 assert.ok(angerEmojiFrame(.95,'wait',.2).heat>angerEmojiFrame(.35,'wait',.2).heat);
 assert.equal(angerEmojiFrame(.3,'attack',.2).anger,1);
 assert.ok(frames.every(f=>f.progress===.87));
});
test('real actor anger ramps from calm to chase/strike and recovers; mouth and brows move independently',()=>{
 const calm=sampleCampFace(driverAngerFace(0,'wait',1));
 const rising=sampleCampFace(driverAngerFace(.7,'wait',1));
 const angry=sampleCampFace(driverAngerFace(1,'chase',1));
 assert.ok(angry.anger>rising.anger&&rising.anger>calm.anger);
 assert.ok(angry.shut>calm.shut&&angry.browTilt>calm.browTilt);
 const frames=Array.from({length:60},(_,i)=>sampleCampFace(driverAngerFace(1,'strike',i*.03)));
 assert.ok(Math.max(...frames.map(f=>f.open))-Math.min(...frames.map(f=>f.open))>.09);
 assert.ok(Math.max(...frames.map(f=>f.browTilt))-Math.min(...frames.map(f=>f.browTilt))>.05);
 assert.equal(driverAngerFace(1,'return',1).anger,0);
 assert.equal(driverAngerFace(1,'down',1).anger,0);
 assert.equal(driverAngerFace(1,'enter',1).anger,0);
 const cue={speaking:true,lineText:'Çekil!',lineElapsed:.3,lineDuration:1.5};
 assert.equal(driverAngerFace(1,'chase',1,cue).lineText,cue.lineText);
});

test('all grouped followers exit independently, cheer around one fighter, then join without body overlap',()=>{
 for(const dir of [-1,1]){
  const state=newHighwayState();state.nextEast=Infinity;state.nextWest=Infinity;
  const cars=Array.from({length:5},(_,i)=>make(i+1,-dir*i*6.1,dir));
  state.cars=cars;const player={id:'guest',x:dir*2.94,z:cars[0].z};
  const seen=new Set(),hitters=new Set(),cues=new Map();
  let closest=Infinity;
  const tick=()=>{
    stepHighway(state,road,.05,()=>.5,()=>false,[player],null,1,{observers:[],
      driverBlocked:(car,x,z)=>cars.some(other=>other!==car&&Math.abs(x-other.x)<2.38&&Math.abs(z-other.z)<1.11)});
    const outside=cars.filter(c=>angryDriverFrame(c.punch)?.visible);
    for(const c of outside){seen.add(c.id);if(c.punch.hit)hitters.add(c.id);
      const cue=c.punch.arenaCue;if(cue&&!cues.has(cue.id)){
        cues.set(cue.id,{...cue,at:state.clock,speaker:c.id});
        assert.deepEqual(highwaySnapshot(state).cars.find(other=>other.id===c.id).punch.arenaCue,cue);
      }
    }
    for(let i=0;i<outside.length;i++)for(let j=i+1;j<outside.length;j++){
      const a=outside[i].punch,b=outside[j].punch;
      closest=Math.min(closest,Math.hypot(a.atX-b.atX,a.atZ-b.atZ));
    }
  };
  for(let i=0;i<330;i++)tick();
  assert.equal(seen.size,5,'five drivers leave their own car');
  const leader=cars.find(c=>c.punch?.dynamic&&!c.punch.group);
  const rest=cars.filter(c=>c!==leader);
  assert.ok(leader&&['chase','strike'].includes(leader.punch.stage));
  assert.ok(rest.every(c=>c.punch.stage==='cheer'),JSON.stringify(rest.map(c=>[c.id,c.punch?.stage,c.punch?.cheerMoving])));
  assert.ok(rest.every(c=>!c.punch.hit),'spectators cannot attack before the lead falls');
  assert.ok(rest.filter(c=>!c.punch.cheerMoving).length>=3,'spectators reach their assigned ring slots');
  const snapshot=highwaySnapshot(state);assert.equal(snapshot.cars.filter(c=>c.punch?.stage==='cheer').length,4);
  assert.ok(disableAngryDriver(leader,'shock'));
  for(let i=0;i<100;i++)tick();
  assert.ok(rest.every(c=>['chase','strike'].includes(c.punch.stage)),'remaining drivers join together');
  assert.ok(closest>=.78,'minimum separation '+closest);
  const timeline=[...cues.values()];
  assert.deepEqual(timeline.map(c=>c.kind),['lead','cheer','swarm']);
  assert.equal(timeline[0].speaker,leader.id);assert.notEqual(timeline[1].speaker,leader.id);
  assert.ok(timeline.slice(1).every((cue,i)=>cue.at-timeline[i].at>=4.29),'spaced voice cues');
 }
});

test('every cartoon prop must make close game contact; running away before impact avoids it',()=>{
 for(const weapon of ['blaster','spiked','bat','fist']){
  const c=make(6,0),actor={id:'host',x:3,z:c.z};beginAnger(c,actor,road,true);
  const p=c.punch;
  // Player is no longer nearby when the animation reaches contact.
  Object.assign(p,{weapon,stage:'strike',atX:0,atZ:actor.z,time:ANGER.impact-.02,hit:false});
  assert.equal(stepAngryDriver(c,.05,[actor]),null,weapon);
  actor.x=1.30;Object.assign(p,{stage:'strike',atX:0,time:ANGER.impact-.02,hit:false});
  assert.equal(stepAngryDriver(c,.05,[actor])?.target,actor.id,weapon);
  actor.x=2.5;Object.assign(p,{stage:'chase',atX:0,time:0,hit:false});
  stepAngryDriver(c,.02,[actor]);
  assert.equal(p.stage,'chase',weapon);
 }
});

test('host records at most one bounded impact per player per recovery window, all players sync independently',()=>{
 const state=newHighwayState();state.nextEast=state.nextWest=Infinity;
 const host={id:'host',x:12,z:road.far},guest={id:'guest',x:-20,z:road.near};
 const actors=[host,guest];
 const cars=[make(10,9),make(11,9),make(12,-17,-1),make(13,-17,-1)];
 state.cars=cars;
 for(const [i,car] of cars.entries()){
  const target=i<2?host:guest;beginAnger(car,target,road,true);
  Object.assign(car.punch,{stage:'strike',atX:target.x+.8,atZ:target.z,time:ANGER.impact-.01});
 }
 const histories=new Map(actors.map(a=>[a.id,[]])),ids=new Set();
 let seenBoth=false;
 for(let i=0;i<760;i++){
  // Force persistent incoming fictional attacks to exercise worst-case
  // host arbitration even while all four actors are clustered in contact.
  for(const [j,car] of cars.entries()){
   const target=j<2?host:guest;
   Object.assign(car.punch,{stage:'strike',atX:target.x+.8,atZ:target.z,time:ANGER.impact-.01,hit:false});
  }
  stepHighway(state,road,.05,()=>.5,()=>false,actors,null,1,{observers:[]});
  const snap=JSON.parse(JSON.stringify(highwaySnapshot(state)));
  assert.deepEqual(new Set(snap.rageHits.map(h=>h.target)).size,snap.rageHits.length);
  if(snap.rageHits.length===2)seenBoth=true;
  for(const h of snap.rageHits){
   assert.ok(h.remaining<=5000&&h.remaining>0);
   if(!ids.has(h.id)){ids.add(h.id);histories.get(h.target).push(state.clock);}
  }
 }
 assert.ok(seenBoth,'host and guest impacts coexist on the network packet');
 for(const [id,times] of histories){
  assert.ok(times.length>=3,id);
  assert.ok(times.slice(1).every((t,i)=>t-times[i]>=9.49),JSON.stringify(times));
 }
});
