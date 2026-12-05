import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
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
 a.tick(100+T.second);a.tick(100+T.arriveStart);a.tick(100+T.walkEnd);
 assert.deepEqual(cues,['yell','shot','shot','siren','medic']);
 assert.equal(a.state(hit.target,100+T.walkEnd).phase,'treat');
 assert.equal(a.isDown(hit.target,100+T.first+20000),false);
 a.sync({...packet,age:T.second},100+T.second+20);
 a.tick(100+T.second+20); // no replay, even on an older host snapshot
 assert.deepEqual(cues,['yell','shot','shot','siren','medic']);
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
test('the ready-made Kenney GLBs and five cues are bundled with licenses',()=>{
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
