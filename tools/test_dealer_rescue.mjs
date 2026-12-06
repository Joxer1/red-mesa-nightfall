import test from 'node:test';
import assert from 'node:assert/strict';
import {DEALER_RESCUE_TIMING as D, createFlashlightEmergency, createFlashlightEmergencyView,
  dealerRescuePose, emergencyPacket, emergencyAmbulancePose, emergencyMedicFrame} from '../son-cikis/flashlight-emergency.mjs';

const request={target:'peer-player',driver:{x:129,y:.22,z:-21},victim:{x:127,y:.22,z:-19},
  destination:{x:12,y:.09,z:2},variant:'rocket',voice:'m'};
const road={z:-12,y:.12,width:9};
function mine(){
  const authority=createFlashlightEmergency({random:()=>1});
  assert.equal(authority.triggerDealer(700,request),true);
  return authority;
}

test('authority owns dealer rescue, rejects invalid positions/variants and overlapping incidents',()=>{
  const authority=createFlashlightEmergency();
  assert.equal(authority.triggerDealer(10,{...request,variant:'unauthored'}),false);
  assert.equal(authority.triggerDealer(10,{...request,destination:{...request.destination,x:Infinity}}),false);
  assert.equal(authority.triggerDealer(10,{...request,target:'??'}),false);
  assert.equal(authority.triggerDealer(10,request),true);
  assert.equal(authority.triggerDealer(11,request),false);
  authority.tick(900,new Map(),()=>({x:9,y:9,z:9}));
  const packet=authority.snapshot(900);
  assert.equal(packet.source,'dealer');
  assert.deepEqual(packet.victim,request.victim);
  assert.deepEqual(emergencyPacket(packet),packet);
  for(const swap of [{driverKey:'fuel-driver:wrong'},{source:'made-up'},{variant:'no'},{destination:null}]){
    assert.equal(emergencyPacket({...packet,...swap}),null);
  }
  assert.equal(authority.snapshot(10+D.departEnd),null);
  assert.equal(authority.triggerDealer(11+D.departEnd,{...request,variant:'fakeout'}),true);
  assert.equal(authority.snapshot(11+D.departEnd).id,packet.id+1);
});

test('victim is held still, lifted gradually, carried by both medics and recovers at store',()=>{
  const p=mine().snapshot(700);
  const sample=t=>dealerRescuePose(p,t,road);
  assert.deepEqual(sample(D.first).position,request.victim);
  assert.equal(sample(D.first).phase,'stagger');
  assert.equal(sample(D.down+800).blend,1);
  assert.equal(sample(D.walkEnd).phase,'treat');
  assert.equal(sample(D.liftStart).position.y,request.victim.y);
  assert.ok(sample(D.carryStart).position.y>request.victim.y+.5);
  const walked=sample((D.carryStart+D.board)/2);
  assert.equal(walked.phase,'carry');
  const van=emergencyAmbulancePose(p,D.carryStart,road);
  const crew=[0,1].map(i=>emergencyMedicFrame(p,(D.carryStart+D.board)/2,i,van));
  assert.ok(crew.every(c=>c.visible&&c.carrying&&Math.hypot(c.x-walked.position.x,c.z-walked.position.z)<.6));
  assert.equal(emergencyMedicFrame(p,D.board+300,0,van).visible,false);
  assert.equal(sample(D.departStart).hidden,true);
  const rec=sample(D.recover);
  assert.equal(rec.recovering,true);
  assert.deepEqual(rec.position,request.destination);
  assert.equal(sample(D.recoverEnd),null);
});

test('two room clocks see identical recovery timing without fuel chase or duplicate effects',()=>{
  const authority=mine(), cues=[];
  const views=[0,1].map(i=>createFlashlightEmergencyView({road,onCue:(name,p)=>cues.push([i,name,p.source]),
    listener:()=>request.victim,playAudio:()=>{}}));
  const packet=authority.snapshot(700);
  views.forEach((v,i)=>v.sync(packet,i*200));
  for(const t of [1,D.first-390,D.first,D.arriveStart,D.walkEnd,D.carryStart,D.board,D.recover,D.recoverEnd]){
    views.forEach((v,i)=>v.tick(t+i*200));
    assert.deepEqual(views[0].state(request.target,t),views[1].state(request.target,t+200));
    assert.equal(views[0].state('other-player',t),null);
  }
  const names=i=>cues.filter(x=>x[0]===i).map(x=>x[1]);
  assert.deepEqual(names(0),['swish','burst','siren','medic']);
  assert.deepEqual(names(0),names(1));
  views[0].sync({...packet,age:D.first},D.recoverEnd);
  views[0].tick(D.recoverEnd);
  assert.deepEqual(names(0),['swish','burst','siren','medic']);
});
