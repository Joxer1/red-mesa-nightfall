import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {emergencyChaseFrame,CHASE} from '../son-cikis/road-emergency-cinematic.mjs';
import {createFlashlightEmergency,createFlashlightEmergencyView,emergencyAmbulancePose,emergencyMedicFrame,emergencyDown,emergencyPacket,EMERGENCY_AMBULANCE_SCALE,EMERGENCY_TIMING as T} from '../son-cikis/flashlight-emergency.mjs';
const key='fuel-driver:17';
const hit={target:'room-alice',driver:{x:4,y:1.35,z:1},victim:{x:5,y:0,z:5},voice:'f'};
const hits=new Map([[key,hit]]);
const packet={driverKey:key,...hit,id:1,age:0};
test('one roll per continuous flashlight encounter and no repeat roll on target switch',()=>{
 let rolls=0;
 const x=createFlashlightEmergency({random:()=>++rolls===2?0:0.5});
 for(let t=0;t<=2000;t+=70)x.tick(t,hits);
 assert.equal(rolls,1);assert.equal(x.snapshot(2000),null);
 for(let t=2100;t<=3500;t+=70)x.tick(t,new Map([[key,{...hit,target:'other-player'}]]));
 assert.equal(rolls,1);
 x.tick(3960,new Map());
 for(let t=4020;t<=5110;t+=70)x.tick(t,hits);
 const result=x.snapshot(5110);
 assert.equal(rolls,2);assert.equal(result.target,hit.target);assert.equal(result.voice,'f');
 assert.equal(x.snapshot(5110+T.departEnd),null);
});
test('scene cues synchronize; victim is down exactly 20 s, never another guest',()=>{
 const cues=[];
 const a=createFlashlightEmergencyView({onCue:(name)=>cues.push(name)});
 a.sync(packet,100);a.tick(100);a.tick(100+T.first);
 assert.ok(a.isDown(hit.target,100+T.first));
 assert.equal(a.state(hit.target,100+T.first).remaining,20000);
 assert.equal(a.isDown('another-peer',100+T.first),false);
 for(const when of [T.second,CHASE.follow,T.arriveStart,CHASE.swish,CHASE.burst,T.walkEnd])a.tick(100+when);
 assert.deepEqual(cues,['yell','shot','shot','pursuit','siren','swish','burst','medic']);
 assert.equal(a.state(hit.target,100+T.walkEnd).phase,'treat');
 assert.equal(a.isDown(hit.target,100+T.first+20000),false);
 a.sync({...packet,age:T.second},100+T.second+20);
 a.tick(100+T.second+20); // no replay, even on an older host snapshot
 assert.deepEqual(cues,['yell','shot','shot','pursuit','siren','swish','burst','medic']);
 assert.equal(emergencyDown(T.first-1),null);
 a.reset();assert.equal(a.isDown(hit.target,200),false);
});
test('ambulance pulls over beyond the highway and exits after treatment',()=>{
 const road={z:0,y:.02,width:8};
 assert.equal(emergencyAmbulancePose(packet,0,road).visible,false);
 const a=emergencyAmbulancePose(packet,T.arriveStart,road);
 const b=emergencyAmbulancePose(packet,T.arriveEnd,road);
 const c=emergencyAmbulancePose(packet,T.departEnd-20,road);
 assert.ok(a.z>road.width/2&&b.z===a.z&&c.z===b.z);
 assert.ok(a.x<b.x&&b.x<c.x);
 assert.equal(emergencyAmbulancePose(packet,T.departEnd,road).visible,false);
 assert.equal(emergencyPacket({...packet,victim:{x:Infinity,y:0,z:0}}),null);
 assert.equal(emergencyPacket({...packet,driverKey:'shop:2'}),null);
});
test('the ready-made Kenney GLBs and original cinematic cues are bundled with licenses',()=>{
 const source=new URL('../son-cikis/assets/police-open/',import.meta.url);
 const asset=(name)=>readFileSync(new URL(name,source));
 for(const name of ['emergency-ambulance.glb','emergency-blaster.glb']){
  const bytes=asset(name);
  assert.equal(bytes.toString('ascii',0,4),'glTF');
  assert.equal(bytes.readUInt32LE(8),bytes.length);
  const json=JSON.parse(bytes.toString('utf8',20,20+bytes.readUInt32LE(12)));
  assert.ok(json.meshes.length>0);
 }
 for(const cue of ['driver-m','driver-f','medic','pop','siren'])assert.equal(asset('emergency-'+cue+'.ogg').toString('ascii',0,4),'OggS');
 for(const cue of ['pop','swish','burst'])assert.equal(asset('roadside-comic-'+cue+'.ogg').toString('ascii',0,4),'OggS');
 for(const license of ['CAR','BLASTER'])assert.match(asset('EMERGENCY-KENNEY-'+license+'-LICENSE.txt').toString(),/Creative Commons Zero.*CC0/i);
});

test('larger van is held in place and both medics route around its body, then face the patient',()=>{
 const road={z:0,y:.02,width:8};
 const plan=emergencyAmbulancePose(packet,T.arriveEnd,road);
 assert.ok(EMERGENCY_AMBULANCE_SCALE>=1.60);
 assert.equal(emergencyAmbulancePose(packet,T.walkBack,road).x,plan.x);
 for(let i=0;i<2;i++){
  const foot=emergencyMedicFrame(packet,T.walkEnd+400,i,plan);
  assert.ok(foot.visible&&!foot.walking);
  assert.ok(Math.hypot(foot.x-packet.victim.x,foot.z-packet.victim.z)<1.05);
  assert.ok(Math.abs(foot.yaw-Math.atan2(packet.victim.x-foot.x,packet.victim.z-foot.z))<1e-7);
  for(let age=T.arriveEnd+600;age<T.walkEnd;age+=45){
   const p=emergencyMedicFrame(packet,age,i,plan);
   const inside=Math.abs(p.x-plan.park.x)<1.625*EMERGENCY_AMBULANCE_SCALE&&
     Math.abs(p.z-plan.park.z)<.75*EMERGENCY_AMBULANCE_SCALE;
   assert.equal(inside,false);
  }
  assert.equal(emergencyMedicFrame(packet,T.departStart,i,plan).visible,false);
 }
});

test('validated host car pose drives identical staged escape and storyboard beats for a room guest',()=>{
 const p={...packet,car:{x:10,y:0,z:7,yaw:Math.PI/2}};
 const road={z:10,width:8,near:8,far:12,y:.016,east:180,west:-180};
 const guest=JSON.parse(JSON.stringify(emergencyPacket(p)));
 assert.deepEqual(guest.car,p.car);
 assert.equal(emergencyPacket({...p,car:{...p.car,yaw:Infinity}}).car,null);
 assert.ok(T.qualify<=450);
 const get=t=>emergencyChaseFrame(p,t,road);
 assert.equal(get(CHASE.run-1).car.visible,false);
 assert.equal(get(CHASE.run).car.x,p.car.x);
 assert.ok(get(CHASE.follow).patrol.x<get(CHASE.follow).car.x);
 assert.ok(get(CHASE.swish+165).dots[0].y>3&&get(CHASE.swish+165).streak);
 assert.ok(get(CHASE.burst+374).blast&&get(CHASE.burst+374).car.y>1.2);
 assert.ok(get(CHASE.gone-2).smoke&&get(CHASE.gone-2).driver.visible);
 assert.equal(get(CHASE.gone).car.visible,false);assert.equal(get(CHASE.gone).smoke,false);
 assert.ok(CHASE.gone-CHASE.burst<3400);
 const stop=get(CHASE.officerExit);
 assert.ok(stop.officer.visible&&stop.patrol.door>.8&&!stop.patrol.moving);
 assert.ok(stop.patrol.x>get(CHASE.gone).patrol.x);
 assert.equal(get(CHASE.officerGone).patrol.visible,false);
 for(let age=0;age<=T.departEnd;age+=83)
  assert.deepEqual(emergencyChaseFrame(guest,age,road),get(age));
});
test('an approaching guest hears the same timely events without repeat shots or duplicate stale audio',()=>{
 const cues=[];
 const view=createFlashlightEmergencyView({onCue:name=>cues.push(name)});
 const t0=3300;
 view.sync({...packet,age:1430},t0);view.tick(t0);
 for(const delta of [30,360,389,610])view.tick(t0+delta);
 view.sync({...packet,age:1700},t0+620);view.tick(t0+625);
 assert.deepEqual(cues,['shot','shot']);
 const late=[];
 const other=createFlashlightEmergencyView({onCue:name=>late.push(name)});
 other.sync({...packet,age:CHASE.gone+5},t0);other.tick(t0);
 assert.deepEqual(late,[]);
});
