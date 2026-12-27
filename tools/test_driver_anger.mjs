import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stationRoadPlan,newHighwayState,stepHighway,highwaySnapshot} from '../son-cikis/station-traffic.mjs';
import {angerMeter,queueAngerTarget,tickAnger,beginAnger,disableAngryDriver,stepAngryDriver,angryDriverFrame,driverAngerFace,angerEmojiFrame} from '../son-cikis/driver-anger.mjs';
const road=stationRoadPlan({items:[...Array.from({length:7},(_,i)=>({part:'road-tile',position:[10*i-30,0,18],params:{length:10,width:8},rotY:90})),{id:'road-sedan',position:[0,0,16]},{id:'road-pickup',position:[0,0,20]}]});
const make=(id,x,dir=1)=>({id,x,z:dir>0?road.far:road.near,direction:dir,yaw:dir*Math.PI/2,phase:'cruise',style:'sedan',roadSpeed:0,speed:15,age:0,honks:0});
test('patience ring increases gradually, resets for new target and fades when clear',()=>{
 const c=make(4,0),a={id:'host',x:3,z:c.z};
 assert.equal(angerMeter(c),0);tickAnger(c,1,a,1);assert.ok(angerMeter(c)>0&&angerMeter(c)<.3);
 const before=angerMeter(c);tickAnger(c,1,a,2);assert.ok(angerMeter(c)>before);
 tickAnger(c,1,{...a,id:'guest'},3);assert.equal(angerMeter(c),before);
 tickAnger(c,1,null,4);assert.equal(angerMeter(c),0);
});
test('queued motorists share original actual blocker and independently exit, capped at four',()=>{
 for(const dir of [-1,1]){
   const state=newHighwayState();state.nextEast=state.nextWest=Infinity;
   const cars=Array.from({length:5},(_,i)=>make(i+1,-dir*i*6.1,dir));
   state.cars=cars;const guest={id:'guest',x:dir*2.94,z:cars[0].z};
   const tick=()=>stepHighway(state,road,.05,()=>.5,()=>false,[guest]);
   for(let i=0;i<95;i++)tick();
   const before=highwaySnapshot(state);assert.ok(before.cars[0].meter>.5);assert.ok(before.cars[1].meter>.25);
   for(let i=0;i<110;i++)tick();
   const attack=cars.filter(c=>c.punch?.dynamic);
   assert.ok(attack.length>=3&&attack.length<=4,JSON.stringify(cars.map(c=>[c.id,c.phase,c.angerTime])));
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
