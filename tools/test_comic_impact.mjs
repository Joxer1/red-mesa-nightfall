import test from 'node:test';
import assert from 'node:assert/strict';
import {findShockTarget,flightFrame,shockVoice,shockBeat} from '../son-cikis/comic-impact.mjs';
test('short-range torch selects visible adult targets and respects barriers',()=>{
  const actor={x:0,y:0,z:0,yaw:0};
  const entry=(z,model='trucker')=>({model,rig:{parent:{},visible:true,position:{x:0,y:0,z}}});
  const woman=entry(-2,'mechanic-f'),man=entry(-2.2);
  const targets=[entry(-1,'schoolgirl'),entry(1),entry(-4),man,woman];
  assert.equal(findShockTarget(actor,targets,()=>false),woman);
  assert.equal(findShockTarget(actor,targets,()=>true),null);
  woman.rig.visible=false;
  assert.equal(findShockTarget(actor,targets,()=>false),man);
  assert.equal(shockVoice('gas-attendant-f'),'f');assert.equal(shockVoice('office-worker'),'f');
  assert.equal(shockVoice('cashier'),'m');assert.equal(shockVoice('schoolboy'),null);
});
test('zap, fall, second impact and recovery are separate phases',()=>{
  assert(shockBeat(.45).flash);assert.equal(shockBeat(2).fall,1);
  assert(shockBeat(.25,true).slam>.9);assert.equal(shockBeat(.55,true).slam,0);
  assert(shockBeat(4,true).done);assert(shockBeat(5.4).done);
});
test('bat launches once, bounces lower and recovers without additional travel',()=>{
  assert.equal(flightFrame(0).distance,0);assert.equal(flightFrame(.53).height,1.88);
  assert.equal(flightFrame(1.06).height,0);assert(flightFrame(1.29).height<.3);
  assert.equal(flightFrame(5).distance,4.5);assert.equal(flightFrame(5).prone,0);
});
