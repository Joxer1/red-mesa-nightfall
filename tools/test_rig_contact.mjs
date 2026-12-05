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
  assert.match(source,/restoreRemoteMixerPose\(remote\);\s*resetContactRoot\(remote\);/);
  assert.match(source,/restoreActorContact\(marketOfficer\);\s*(?:restoreActorContact\(shiftState\.customer\);\s*)?for\(const entry of animatedMixers\)entry\.mixer\.update\(delta\);\s*applyThiefContactRigs\(now\);/);
});
