import assert from 'node:assert/strict';
import test from 'node:test';
import {createFlashlightEmergency,createFlashlightEmergencyView,emergencyPacket,EMERGENCY_TIMING} from '../son-cikis/flashlight-emergency.mjs';
import {makeRescueTransportPlan,rescueTimings,sharedRescueFrame} from '../son-cikis/rescue-transport.mjs';
const road={z:18,width:8,y:0};
const door={x:-6,y:0,z:-11.52,yaw:0},destination={x:-6,y:.06,z:-13.8};
const makeRescue=incident=>makeRescueTransportPlan({victim:incident.victim,road,door,destination,spaceAt:()=>0});
const near=(a,b,max)=>assert.ok(Math.hypot(a.x-b.x,a.z-b.z)<max);
for(const source of ['dealer','road'])test(source+' shares patient, stretcher, actual entry door and entire rescue duration between peers',()=>{
  const host=createFlashlightEmergency({makeRescue,random:()=>0});
  const victim={x:source==='dealer'?57:10,y:.05,z:source==='dealer'?9:25};
  const driver={x:victim.x+2,y:1,z:victim.z};
  const now=1000;
  if(source==='dealer')assert.ok(host.triggerDealer(now,{target:'t',driver,victim,destination,variant:'fakeout'}));
  else {
    const hits=new Map([['fuel-driver:1',{target:'t',driver,victim}]]);
    host.tick(now-EMERGENCY_TIMING.qualify,hits);
    host.tick(now-150,hits);host.tick(now,hits);
    host.tick(now+EMERGENCY_TIMING.first,new Map(),()=>victim);
  }
  const packet=emergencyPacket(JSON.parse(JSON.stringify(host.snapshot(now+EMERGENCY_TIMING.first))));
  assert.ok(packet?.rescue);
  const t=rescueTimings(packet);
  const peer=createFlashlightEmergencyView();
  peer.sync(packet,9500);
  assert.ok(t.end>t.stand&&t.stand>18000);
  for(const phase of ['treat','carry','ride','unload','recover']) {
    const time={treat:t.reach+100,carry:t.carry+320,ride:t.leave+150,unload:t.unload+250,recover:t.place+1040}[phase];
    const local=sharedRescueFrame(packet,time);
    const viewed=peer.state('t',9500+time-packet.age);
    assert.equal(local.phase,phase);near(viewed.position,local.position,1e-7);
    assert.equal(peer.state('witness',9500+time-packet.age),null);
    if(phase==='treat'){near(local.position,victim,.001);for(const medic of local.medics){near(medic,local.contact,.7);assert.ok(medic.treating);}}
    if(phase==='carry'){assert.ok(local.stretcher.visible&&local.medics.every(m=>m.carrying));near(local.position,local.stretcher,1);}
    if(phase==='ride')assert.ok(local.hidden&&local.van.visible);
    if(phase==='recover'){assert.equal(local.transferPhase,'slide'); assert.equal(local.standProgress,0); assert.ok(local.position.y>=local.stretcher.y);}
  }
  for(let at=t.unload;at<t.place;at+=50){
    const f=sharedRescueFrame(packet,at);
    if(Math.abs(f.stretcher.z-door.z)<.2){assert.ok(f.doorOpen);assert.ok(Math.abs(f.stretcher.x-door.x)<.32);}
  }
  assert.equal(peer.state('t',9500+t.stand-packet.age),null);
  near(sharedRescueFrame(packet,t.stand).position,destination,.001);
});
test('older rescue packet cannot overwrite the accepted route',()=>{
  const p={source:'dealer',id:3,driverKey:'dealer:showroom',target:'t',victim:{x:40,y:0,z:9},
    driver:{x:39,y:1,z:9},destination,variant:'fakeout',age:3000};
  const peer=createFlashlightEmergencyView();peer.sync({...p,rescue:makeRescue(p)},10000);
  peer.sync({...p,age:2000},10200);assert.ok(peer.scene(10200).incident.rescue);
  assert.equal(emergencyPacket({...p,rescue:{arrival:[]}}),null);
});
