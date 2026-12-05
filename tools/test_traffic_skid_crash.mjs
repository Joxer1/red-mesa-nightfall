import {test} from 'node:test';
import assert from 'node:assert/strict';
import {stationRoadPlan,newHighwayState,stepHighway,highwaySnapshot} from '../son-cikis/station-traffic.mjs';
import {TRAFFIC_BRAKE,TRAFFIC_CRASH,TRAFFIC_PUNCH,trafficBrakeMotion,trafficCrashFrame,trafficPunchFrame} from '../son-cikis/traffic-skid-crash.mjs';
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
test('the non-crash scene mirrors one 5-second daze, driver return and a non-contact pass',()=>{
 const {tick,car,player,state}=sim();
 for(let i=0;i<78&&car.phase!=='road-punch';i++)tick(.05,()=>.059);
 assert.equal(car.phase,'road-punch');
 const packet=highwaySnapshot(state);
 assert.equal(packet.cars[0].punch.target,player.id);
 assert.equal(trafficPunchFrame(packet.cars[0].punch,TRAFFIC_PUNCH.hit+.2).pose,'punch');
 assert.equal(trafficPunchFrame(packet.cars[0].punch,TRAFFIC_PUNCH.back+.2).pose,'walk');
 const hits=[];
 for(let i=0;i<330;i++){
  tick(.05,()=>.059);
  const event=highwaySnapshot(state).rageHit;
  if(event)hits.push(event);
 }
 assert.ok(hits.length>=98&&hits.length<=101);
 assert.equal(new Set(hits.map(x=>x.id)).size,1);
 assert.equal(hits[0].target,player.id);
 assert.equal(hits[0].remaining,5000);
 assert.equal(car.phase,'cruise');
 assert.ok(car.x>player.x+10);
});
test('never attacks a distant player who moved away before the first strike',()=>{
 const {tick,car,state}=sim();
 for(let i=0;i<78&&car.phase!=='road-punch';i++)tick(.05,()=>.059);
 assert.equal(car.phase,'road-punch');
 for(let i=0;i<58;i++)tick(.05,()=>.059,[]);
 assert.equal(highwaySnapshot(state).rageHit,null);
});
