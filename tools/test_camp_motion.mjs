import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {dist,groundTrack,preferAnimalClip,tripMotion} from '../son-cikis/camp-motion.mjs';
test('existing rabbit asset has animated paws and run is preferred over first-listed walk',()=>{
  const glb=readFileSync(new URL('../son-cikis/assets/station-scenery/camp-rabbit.glb',import.meta.url));
  const j=JSON.parse(glb.subarray(20,20+glb.readUInt32LE(12)));
  assert.deepEqual(j.animations.map(x=>x.name),['Walk','Idle','Run']);
  const run=preferAnimalClip(j.animations,['run','gallop','hop','walk']);
  assert.equal(run.name,'Run');
  assert.ok(run.channels.some(c=>/HindLeg/.test(j.nodes[c.target.node].name)&&c.target.path==='rotation'));
});
test('stance contact remains world-fixed within a stride before the swing raises the foot',()=>{
  const from={x:2,z:8},to={x:7,z:8};
  const on=groundTrack(from,to,.07,-1),plant=groundTrack(from,to,.16,-1),swing=groundTrack(from,to,.22,-1);
  assert.equal(on.height,0);assert.equal(plant.height,0);assert.equal(dist(on,plant),0);assert.ok(swing.height>.05);
});
test('obstacle anticipation recovers before the next ordinary step',()=>{
  const before=tripMotion(.08,2.12),at=tripMotion(1.11,2.12),after=tripMotion(2.12,2.12);
  assert.ok(at.hit>.55&&at.toeLock>.90&&at.recover>.03);
  assert.equal(before.hit,0);assert.equal(after.hit,0);assert.equal(after.curve,1);
});
