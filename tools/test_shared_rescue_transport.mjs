import assert from 'node:assert/strict';
import test from 'node:test';
import {createFlashlightEmergency,createFlashlightEmergencyView,emergencyPacket,EMERGENCY_TIMING} from '../son-cikis/flashlight-emergency.mjs';
import {makeRescueTransportPlan,rescueTimings,sharedRescueFrame,rescueMarketCamera} from '../son-cikis/rescue-transport.mjs';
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

for(const source of ['road','dealer'])test(source+' parks the deck during the hand-to-mattress transfer, then lifts both together',()=>{
  const victim={x:14,y:.07,z:23},rescue=makeRescue({victim});
  const packet={source,victim,rescue},t=rescueTimings(packet),at=age=>sharedRescueFrame(packet,age);
  const grasp=at(t.load),placed=at(t.settled),raise=at(t.raise);
  assert.equal(grasp.transferPhase,'load-across');
  assert.deepEqual(grasp.position,victim,'body is still on the road once the hands are in place');
  assert(grasp.medics.every(m=>m.transferWeight>.99&&m.transferHands.length===2));
  assert.equal(placed.stretcher.patientWeight,1);
  assert(Math.abs(placed.position.y-placed.stretcher.y-.12)<1e-7);
  assert(t.raise-t.settled>650);
  assert.deepEqual(placed.position,raise.position);
  assert(raise.medics.every(m=>m.gripWeight>.99&&m.transferWeight===0));
  for(let age=t.lift;age<t.raise;age+=17)assert.equal(at(age).stretcher.y,grasp.stretcher.y);
  for(let age=t.raise;age<t.carry;age+=17){
    const f=at(age);
    assert(Math.abs(f.position.y-f.stretcher.y-.12)<1e-7);
    assert.equal(f.stretcher.patientWeight,1);
  }
  let ground;
  for(let age=t.grounded;age<t.getUp;age+=16){
    const f=at(age);
    assert.equal(f.transferPhase,'grounded');assert.equal(f.standProgress,0);
    if(ground)assert.deepEqual(f.position,ground);
    ground=f.position;
  }
  assert(t.upright-t.getUp>1600);
  const stood=at(t.upright);
  assert.equal(stood.standProgress,1);assert.equal(stood.recovering,true);
  assert.deepEqual(stood.position,destination);
  assert.equal(at(t.stand).recovery,true);
  assert.equal(stood.yaw,at(t.stand).recoveryYaw);
});

test('market recovery cuts to a door-relative interior shot even with a reversed doorway, stays clear of foreground blockage',()=>{
  for(const yaw of [0,1.8,-1.57,Math.PI]){
    const facing={x:Math.sin(yaw),z:Math.cos(yaw)},door={x:5,y:.06,z:9,yaw};
    for(const sign of [-1,1]){
      const at=depth=>({x:door.x+depth*facing.x*sign,y:door.y,z:door.z+depth*facing.z*sign});
      const inside=p=>(p.x-door.x)*facing.x*sign+(p.z-door.z)*facing.z*sign;
      const destination=at(2.35);
      const base={destination,yaw:yaw+(sign<0?Math.PI:0)};
      const approaching=rescueMarketCamera({...base,position:at(-1)},door);
      assert.match(approaching.shot,/^entrance-/);
      assert(inside(approaching.eye)<0);
      let attempts=0;
      const falling=rescueMarketCamera({...base,position:at(2.4),recovering:true,transferPhase:'lower'},door,()=>++attempts===1);
      assert.match(falling.shot,/^interior-1$/);
      assert(inside(falling.eye)>0&&inside(falling.aim)>0);
      const waking=rescueMarketCamera({...base,position:at(2.4),recovering:true,transferPhase:'get-up',standProgress:.92},door);
      assert(inside(waking.eye)>.54);
      assert(waking.aim.y>falling.aim.y+.55);
    }
  }
});
