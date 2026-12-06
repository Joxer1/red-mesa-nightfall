import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {
  COURIER_REST_SECONDS,COURIER_HURRY_MS,COURIER_REQUEST_TEXT,createCourierPerformance,
  markCourierActualDrop,courierGaitScale,startCourierRest,tickCourierPerformance,requestCourierHurry,
  courierPerformancePacket,mirrorCourierPerformance,courierTimeline,courierAngerFrame,courierRecoveryFrame
} from '../son-cikis/courier-fatigue.mjs';
import {truckBedCanUnload} from '../son-cikis/truck-cargo.mjs';
import {selectNpcClip} from '../son-cikis/assets/station-scenery/npc-dialogue.mjs';
import {npcTalkRequest,npcTalkLine} from '../son-cikis/assets/station-scenery/npc-interact.mjs';
const close={x:1,y:0,z:1}, courier={x:2,y:0,z:2};
const request={position:close,name:'Diyar',voice:'m'};

test('third courier drop after physical set-down, distinct from help counts, arms fatigue once',()=>{
  const p=createCourierPerformance('shipment');
  assert.equal(markCourierActualDrop(p,1),false);
  assert.equal(markCourierActualDrop(p,2),false);
  assert.equal(startCourierRest(p,800),false);
  assert.equal(courierGaitScale(p),1);
  assert.equal(markCourierActualDrop(p,3),true);
  assert.equal(p.scene,null);
  assert.equal(startCourierRest(p,1200),true);
  assert.equal(p.scene.kind,'worn');
  assert.equal(startCourierRest(p,2000),false);
  assert.equal(markCourierActualDrop(p,4),false);
  assert.equal(courierGaitScale(p),.75);
  assert.equal(courierGaitScale(createCourierPerformance('second')),1);
});

test('recovery weights reach contact in sequence and do not leave gestures applied on departure',()=>{
  assert.ok(courierRecoveryFrame(.32,true,true).breath>.9);
  const brow=courierRecoveryFrame(1.35,true,true);
  assert.equal(brow.wipe,1);
  assert.ok(brow.sweep>.4&&brow.sweep<.9);
  assert.equal(brow.back,0);
  const back=courierRecoveryFrame(2.47,true,true);
  assert.equal(back.wipe,0);assert.equal(back.back,1);
  assert.deepEqual(courierRecoveryFrame(COURIER_REST_SECONDS,true,true),
    {breath:0,wipe:0,sweep:1,back:0,lean:0});
  assert.ok(courierRecoveryFrame(100,false,true).lean>0);
});

test('explicit request queues behind the initial breath and never multiplies the shipment or speaker',()=>{
  const p=createCourierPerformance('same-shift');
  markCourierActualDrop(p,3);startCourierRest(p,1000);
  assert.equal(requestCourierHurry(p,request,1800),true);
  assert.equal(p.scene.kind,'worn');
  assert.equal(p.pending.kind,'hurry');
  assert.equal(requestCourierHurry(p,request,1801),false);
  const old=p.scene.serial;
  tickCourierPerformance(p,6500);
  assert.equal(p.scene.kind,'hurry');
  assert.ok(p.scene.serial>old);
  assert.equal(p.pending,null);
  const scene=courierTimeline(p,7200,courier,close,()=>courier);
  assert.equal(scene.lines[0].name,'Diyar');
  assert.equal(selectNpcClip(scene.lines[0]).text,COURIER_REQUEST_TEXT);
  assert.match(selectNpcClip(scene.lines[1]).text,/Tamam be/);
  const cueStart=p.scene.at+scene.lines[1].at*1000;
  assert.equal(courierAngerFrame(p,cueStart-50),0);
  assert.ok(courierAngerFrame(p,cueStart+400)>.7);
  assert.equal(requestCourierHurry(p,request,1800+COURIER_HURRY_MS-1),false);
});

test('accepted request has priority during recovery and never replays stale early cues on late join',()=>{
  const p=createCourierPerformance('same-shift');
  assert.equal(requestCourierHurry(p,request,1000),true);
  markCourierActualDrop(p,3);startCourierRest(p,1400);
  assert.equal(p.scene.kind,'hurry');
  const raw=courierPerformancePacket(p,3600);
  const late=mirrorCourierPerformance(raw,'same-shift',25000);
  assert.ok(late.tired);
  const a=courierTimeline(p,3600,courier,close,()=>courier);
  const b=courierTimeline(late,25000,courier,close,()=>courier);
  assert.equal(a.id,b.id); assert.equal(a.elapsed,b.elapsed);
  assert.deepEqual(a.lines.map(q=>q.key),b.lines.map(q=>q.key));
  assert.equal(mirrorCourierPerformance({scene:{...raw.scene,which:255}},'same-shift',25000).scene,null);
  assert.equal(courierTimeline(late,25000,courier,{x:28,y:0,z:1},()=>courier),null);
  assert.equal(courierTimeline(late,80000,courier,close,()=>courier),null);
});

test('many recorded replies, both caller voices, and exact courier quick-button text',()=>{
  assert.deepEqual(npcTalkRequest('courier','rude'),{target:'courier',intent:'rude'});
  assert.equal(npcTalkLine('courier','rude').label,COURIER_REQUEST_TEXT);
  assert.equal(npcTalkRequest('courier',COURIER_REQUEST_TEXT),null);
  const p=createCourierPerformance('seeded');
  const texts=new Set();
  for(let i=0;i<12;i++){
    const now=100+i*10000;
    assert.ok(requestCourierHurry(p,{...request,voice:i%2?'f':'m'},now));
    const cue=courierTimeline(p,now+400,courier,close,()=>courier);
    assert.equal(selectNpcClip(cue.lines[0]).text,COURIER_REQUEST_TEXT);
    texts.add(selectNpcClip(cue.lines[1]).text);
  }
  assert.equal(texts.size,12);
  const asset=readFileSync(new URL('../son-cikis/assets/station-scenery/voices/courier-voice-v1.mp3',import.meta.url));
  assert.ok(asset.length>90000 && asset.length<540000);
});

test('game snapshot and input use the existing host-validated NPC lane, not the truck interaction key',()=>{
  const page=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(page,/state\.delivered\+\+;\s*markCourierActualDrop\(state\.performance,\+\+state\.courierDrops\)/);
  assert.match(page,/case 'npc-talk':[\s\S]+authorizeNpcTalk\(data,peerId,remote\.target\)/);
  assert.match(page,/function authorizeNpcTalk[\s\S]+npcTalkReach\(entry,position\)[\s\S]+requestCourierHurry\(staffDeliveryState\.performance/);
  assert.match(page,/performance:courierPerformancePacket\(courier\.performance/);
  assert.match(page,/state\.performance=mirrorCourierPerformance\(delivery\.performance/);
  assert.match(page,/staffCourierTimeline\(position\)\?\?marketWaitTimeline\(position\)/);
  assert.doesNotMatch(page.slice(page.indexOf('function claimTruckCargo('),page.indexOf('function useTruckCargo(')),/markCourierActualDrop|courierDrops/);
  assert.equal(truckBedCanUnload('courier_fatigue',.80),true);
  assert.equal(truckBedCanUnload('courier_fatigue',.49),false);
  assert.match(page,/tryPlayerCarFuel\(\)\|\|useCustomerFuel\(\)\|\|useTruckCargo\(\)/);
});
