import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stationRoadPlan,newHighwayState,stepHighway,highwaySnapshot} from '../son-cikis/station-traffic.mjs';
import {disableAngryDriver,angryDriverFrame,beginAnger} from '../son-cikis/driver-anger.mjs';
import {TRAFFIC_BRAKE,TRAFFIC_CRASH,TRAFFIC_PUNCH,trafficBrakeMotion,trafficCrashFrame,trafficPunchFrame,trafficDriverSeated,trafficBypassFrame} from '../son-cikis/traffic-skid-crash.mjs';
const plan=stationRoadPlan({items:[...Array.from({length:7},(_,i)=>({part:'road-tile',position:[10*i-30,0,18],params:{length:10,width:8},rotY:90})),
  {id:'road-sedan',position:[0,0,16]},{id:'road-pickup',position:[0,0,20]}]});
function sim(direction=1,style='sedan'){
 const car={id:33,phase:'cruise',x:0,z:direction>0?plan.far:plan.near,direction,yaw:direction*Math.PI/2,style,speed:15,age:0,honks:0};
 const player={id:'p1',x:direction*16,z:car.z};
 const state=newHighwayState();state.nextEast=Infinity;state.nextWest=Infinity;state.cars.push(car);
 const tick=(dt=.05,roll=()=>.5,actors=[player])=>stepHighway(state,plan,dt,roll,()=>false,actors);
 return {state,car,player,tick};
}
test('fast traffic starts braking well before the player and never teleports to its stop',()=>{
 for(const direction of [-1,1]){
  const {tick,car,player,state}=sim(direction);
  let last=15,count=0;
  for(let i=0;i<50;i++){
   tick(.05,()=>{count++;return .5;});
   assert.ok(car.roadSpeed<=last+1e-9);
   last=car.roadSpeed;
   assert.ok(direction*(player.x-car.x)>=2.92);
  }
  assert.ok(direction*car.x>5);
  assert.equal(car.roadSpeed,0);
  assert.equal(count,1);
  assert.ok(highwaySnapshot(state).skid?.id);
 }
 const emergency=trafficBrakeMotion({style:'sedan',speed:16},{gap:3.02},.25);
 assert.ok(emergency.travel<.10,'late cut-in is swept before the bumper');
 const stopped=trafficBrakeMotion({style:'sedan',speed:16,roadSpeed:1},{gap:10},1);
 assert.ok(stopped.travel<.08,'low speed stops early in a long frame');
});
test('one out of 30 is the exact high-speed roll boundary and motion stays short of the blocker',()=>{
 const refuse=sim();
 refuse.tick(.05,()=>TRAFFIC_BRAKE.coin);
 assert.notEqual(refuse.car.phase,'crash');
 for(const dir of [-1,1]){
  const {tick,car,player,state}=sim(dir,'truck');
  let rolls=0;
  tick(.05,()=>{rolls++;return TRAFFIC_BRAKE.coin-1e-6;});
  assert.equal(car.phase,'crash');
  const initial=highwaySnapshot(state).cars[0];
  assert.notEqual(initial.crash,car.crash);
  assert.ok(trafficCrashFrame(initial.crash,1).lift>0);
  const landing=trafficCrashFrame(initial.crash,TRAFFIC_CRASH.roll);
  assert.ok(Math.abs(landing.roll)>Math.PI*2);
  assert.ok(Math.abs(landing.z-plan.z)>plan.width*.5);
  assert.ok(dir*(player.x-landing.x)>3.34);
  assert.ok(trafficCrashFrame(initial.crash,TRAFFIC_CRASH.exit+.05).driver.visible);
  assert.equal(trafficCrashFrame(initial.crash,TRAFFIC_CRASH.run+.1).driver.pose,'run');
  assert.ok(trafficCrashFrame(initial.crash,TRAFFIC_CRASH.run+.1).fire>.9);
  assert.equal(trafficCrashFrame(initial.crash,TRAFFIC_CRASH.driverGone+.1).driver.visible,false);
  for(let i=0;i<180;i++)tick(.05,()=>{rolls++;return 0;});
  assert.equal(rolls,1);assert.equal(state.cars.length,0);
 }
});
test('non-crash scene follows a moving player, then shock interrupts the pursuit and returns to the car',()=>{
 const {tick,car,player,state}=sim();
 for(let i=0;i<160&&car.phase!=='road-punch';i++)tick(.05,()=>.059);
 assert.equal(car.phase,'road-punch');
 assert.equal(highwaySnapshot(state).cars[0].punch.target,player.id);
 for(let i=0;i<60;i++)tick(.05,()=>.059);
 assert.ok(['chase','strike'].includes(car.punch.stage));
 player.x+=22;player.z+=5;
 for(let i=0;i<35;i++)tick(.05,()=>.059);
 const frame=angryDriverFrame(car.punch);assert.equal(frame.pose,'run');
 assert.ok(frame.x>car.x+5);
 assert.ok(disableAngryDriver(car,'shock'));
 assert.equal(car.punch.stage,'down');
 for(let i=0;i<240&&car.phase==='road-punch';i++)tick(.05,()=>.059);
 assert.equal(car.phase,'bypass');
 for(let i=0;i<100;i++)tick(.05,()=>.059);
 assert.equal(car.phase,'cruise');assert.ok(car.x>10);
});
test('never attacks a player who disconnected before the first strike',()=>{
 const {tick,car,state}=sim();
 for(let i=0;i<160&&car.phase!=='road-punch';i++)tick(.05,()=>.059);
 assert.equal(car.phase,'road-punch');
 for(let i=0;i<120;i++)tick(.05,()=>.059,[]);
 assert.equal(highwaySnapshot(state).rageHit,null);
 assert.notEqual(car.punch?.stage,'strike');
});

test('host and guest snapshot agree on exactly one seated or outside driver, including a late guest',()=>{
 const {car,player,state}=sim();beginAnger(car,player,plan,true);
 for(const [stage,time,inside] of [['exit',.1,true],['exit',.55,false],['cheer',.2,false],
   ['chase',.4,false],['strike',.55,false],['down',.9,false],['return',.4,false],['enter',.83,false]]){
  Object.assign(car.punch,{stage,time});
  const mirror=highwaySnapshot(state).cars[0];
  assert.equal(trafficDriverSeated(car),inside);assert.equal(trafficDriverSeated(mirror),inside);
  assert.equal(angryDriverFrame(mirror.punch).visible,!inside);
 }
 car.phase='bypass';car.punch=null;
 assert.equal(trafficDriverSeated(car),true);assert.equal(trafficDriverSeated(highwaySnapshot(state).cars[0]),true);
});
test('reboarded angry cars accelerate on their own asphalt lane in both directions, core and outer',()=>{
 for(const dir of [-1,1])for(const outer of [false,true]){
  const {state,car,player}=sim(dir,'truck');
  if(outer){
    state.cars=[];car.x=(plan.west+plan.stationWest)/2;car.side='west';car.outer=true;state.outerCars=[car];
  }else car.x=plan.approach-65;
  const startX=car.x,startZ=car.z;player.x=startX+dir*2.94;player.z=car.z;
  beginAnger(car,player,plan);
  Object.assign(car.punch,{stage:'enter',time:.84,downKind:'shock'});
  const observer={id:'guest',x:startX,z:car.z};const tick=(blocked=()=>false,vehicles=[])=>stepHighway(state,plan,.05,()=>.5,blocked,[],null,1,{observers:outer?[observer]:[],vehicles});
  tick();assert.equal(car.phase,'bypass');assert.equal(car.bypass.laneZ,startZ);
  for(let i=0;i<10;i++)tick(()=>true);
  assert.equal(car.x,startX,'obstacle stops it rather than driving around shoulder');
  let previous=startX;
  for(let i=0;i<100&&car.phase==='bypass';i++){
    tick();assert.ok(dir*(car.x-previous)>=-.00001);
    assert.equal(car.z,startZ,'exact authored lane throughout departure');
    assert.ok(Math.abs(car.z-plan.z)+1.05<plan.width/2,'wheelbase inside asphalt');
    previous=car.x;
  }
  assert.equal(car.phase,'cruise');assert.ok(dir*(car.x-startX)>13.8);
 }
});
test('lane return trajectory never jumps laterally or crosses centerline',()=>{
 for(const dir of [-1,1]){
  const z=dir<0?plan.near:plan.far,p={x:0,z,dir,sign:dir,laneZ:z};
  const frames=Array.from({length:89},(_,i)=>trafficBypassFrame(p,i*.05));
  assert.ok(frames.every(f=>f.z===z&&Math.abs(f.yaw-dir*Math.PI/2)<1e-7));
  assert.ok(frames.every((f,i)=>i===0||dir*(f.x-frames[i-1].x)>=0));
 }
});
