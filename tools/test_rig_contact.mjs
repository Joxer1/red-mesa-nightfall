import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {contactTriangle,contactWindow} from '../son-cikis/rig-contact.mjs';
const source=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');

test('inverse contact preserves upper and lower segment lengths',()=>{
  for(const [upper,lower,length] of [[.3,.26,.42],[.42,.21,.3],[.22,.41,.45]]){
    const t=contactTriangle(upper,lower,length);
    assert.ok(Math.abs(Math.hypot(t.along,t.bend)-upper)<1e-8);
    assert.ok(Math.abs(Math.hypot(t.distance-t.along,t.bend)-lower)<1e-8);
    assert.equal(t.distance,length);
  }
});
test('unreachable and degenerate contact does not stretch the chain',()=>{
  assert.ok(contactTriangle(.26,.25,10).distance<.51);
  assert.ok(contactTriangle(.26,.25,0).distance>.01);
  assert.equal(contactTriangle(NaN,.4,.3),null);
  assert.equal(contactTriangle(.3,0,.3),null);
});
test('contact pauses at both pickup and release, then settles back to neutral',()=>{
  for(const t of [.48,.62]){
    assert.equal(contactWindow(0,t),0);
    assert.equal(contactWindow(t,t),1);
    assert.equal(contactWindow(t+.04,t),1);
    assert.ok(contactWindow(t+.15,t)<1);
    assert.equal(contactWindow(1,t),0);
  }
});
test('world contact target replicates and wrist poses are rebuilt between animated frames',()=>{
  assert.match(source,/targetWorld:action\.targetWorld\?\.toArray/);
  assert.match(source,/if\(packet\.contactLocked===true\)remote\.action\.contactLocked=true/);
  assert.match(source,/restoreRemoteMixerPose\(remote\);\s*if\(remote\.doorRootReturn&&remote\.avatar\)\{\s*remote\.avatar\.position\.copy\(remote\.doorRootReturn\);remote\.doorRootReturn=null;\s*\}\s*resetContactRoot\(remote\);/);
  const reach=source.slice(source.indexOf('function poseHingedDoorActor('),source.indexOf('function updateManualDoors('));
  assert.match(reach,/swingJointToWorld\(spine,arm,/);
  assert.match(reach,/solveContactArm\(actor,arm,fore,hand,route\.position,/);
  assert.doesNotMatch(reach,/actor\.(?:position|scale)\b/,'native bend must not shift or stretch the observer model');
  assert.match(source,/poseHingedDoorActor\(remote\.avatar,bones,grip,active\.frame\)/);
  assert.match(source,/restoreActorContact\(marketOfficer\);\s*(?:restoreActorContact\(shiftState\.customer\);\s*)?for\(const entry of animatedMixers\)\{\s*if\(entry\.advanceSharedWalk\)entry\.advanceSharedWalk\(delta\);else entry\.mixer\.update\(delta\);\s*\}\s*applyThiefContactRigs\(now\);/);
});

test('door handles are grasped before the hinge moves and held until it stops',async()=>{
  const {manualDoorFrame,MANUAL_DOOR_MS}=await import('../son-cikis/rig-contact.mjs');
  const now=1234,opening={at:now,open:true},closing={at:now,open:false};
  for(const kind of ['home','staff']){
    const span=MANUAL_DOOR_MS[kind];
    const before=manualDoorFrame(kind,now+span*.17,opening);
    assert.equal(before.progress,0);
    assert.ok(before.hand>.80);
    for(const t of [.23,.48,.61,.76]){
      const frame=manualDoorFrame(kind,now+t*span,opening);
      assert.equal(frame.hand,1);
      assert.ok(frame.progress>0&&frame.progress<1);
      assert.ok(Math.abs(frame.progress+manualDoorFrame(kind,now+t*span,closing).progress-1)<1e-10);
    }
    const last=manualDoorFrame(kind,now+span,opening);
    assert.equal(last.progress,1);assert.equal(last.hand,0);
  }
  const garage=manualDoorFrame('garage',now+MANUAL_DOOR_MS.garage*.9,opening);
  assert.equal(garage.hand,0);assert.equal(garage.progress,1);
});

test('host door snapshots cannot override the actor during an active motion',async()=>{
  const {readManualDoorMoves,manualDoorFrame}=await import('../son-cikis/rig-contact.mjs');
  const move={id:7,actor:'Guest',open:true,side:-1,elapsed:400};
  const first=readManualDoorMoves({home:move},null,850);
  assert.equal(first.home.at,450);
  const next=readManualDoorMoves({home:{...move,actor:'Other',open:false,elapsed:100}},first,975);
  assert.deepEqual(next,first);
  assert.ok(manualDoorFrame('home',975,next.home).progress>manualDoorFrame('home',850,first.home).progress);
  assert.deepEqual(readManualDoorMoves({home:{...move,id:-2},garage:{...move,elapsed:9000}},null,1000),{});
});
