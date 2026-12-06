import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {makeViewGait,stepViewGait,resetViewGait,viewSwayMode,viewSwayStrength,gaitActivityRate,nativeGaitSpeed,sampleRunActing,sampleWalkActing} from '../son-cikis/player-gait.mjs';
function sequence(fps,n,speed,settings={},state=makeViewGait()){
  const dt=1/fps;
  return Array.from({length:Math.round(n*fps)},()=>stepViewGait(state,{delta:dt,travel:speed*dt,...settings}));
}
test('camera and ground-footfall share natural walk and run cadence at 30, 60 and 120 fps',()=>{
  for(const fps of [30,60,120]){
    const walk=sequence(fps,5,4.2),run=sequence(fps,5,8,{sprinting:true});
    const stepCount=frames=>frames.filter(f=>f.footfall).length;
    assert.ok(stepCount(walk)>=9&&stepCount(walk)<=10);
    assert.ok(stepCount(run)>=13&&stepCount(run)<=15);
    const peak=(frames,k)=>Math.max(...frames.map(f=>Math.abs(f[k])));
    assert.ok(peak(walk,'y')>.055&&peak(walk,'y')<.067);
    assert.ok(peak(run,'y')>peak(walk,'y')*1.45&&peak(run,'y')<.103);
    assert.ok(peak(walk,'roll')>.018&&peak(run,'roll')>peak(walk,'roll')*1.26&&peak(run,'roll')<.033);
    assert.ok(peak(run,'freeArmDepth')>peak(walk,'freeArmDepth')*2&&peak(run,'freeArmDepth')<.10);
  }
});
test('speed transitions, player stopping against a wall, and tab gaps do not pop the view',()=>{
  const state=makeViewGait();
  const walk=sequence(60,1.5,4.2,{},state),run=sequence(60,1.5,8,{sprinting:true},state);
  assert.ok(run[0].run<.15&&run.at(-1).run>.92);
  assert.ok(Math.abs(run[0].y-walk.at(-1).y)<.016);
  const stop=sequence(60,.5,0,{sprinting:true},state);
  assert.ok(stop.every(v=>!v.footfall));
  assert.ok(Math.abs(stop.at(-1).y)<.00012&&Math.abs(stop.at(-1).roll)<.0001);
  const warp=stepViewGait(state,{delta:.016,travel:183,sprinting:true});
  assert.equal(warp.footfall,false);assert.ok(warp.run<.04);
  resetViewGait(state);
  assert.deepEqual(state,makeViewGait());
});
test('mobile/reduced-motion tuning changes only local camera offsets, not footsteps',()=>{
  const main=sequence(60,2,8,{sprinting:true});
  const touch=sequence(60,2,8,{sprinting:true,mobile:true});
  const reduced=sequence(60,2,8,{sprinting:true,reduceMotion:true});
  main.forEach((f,i)=>{
    assert.ok(Math.abs(touch[i].y-f.y*.76)<1e-8);
    assert.equal(Math.abs(reduced[i].x)+Math.abs(reduced[i].y)+Math.abs(reduced[i].z)+Math.abs(reduced[i].roll),0);
    assert.equal(Math.abs(reduced[i].freeArmDepth)+Math.abs(reduced[i].freeArmLift)+Math.abs(reduced[i].freeArmRoll),0);
    assert.equal(f.footfall,reduced[i].footfall);assert.equal(f.footfall,touch[i].footfall);
  });
});
test('remote cadence smoothly follows movement and accents upper body only',()=>{
  let pace=0;
  for(let i=0;i<45;i++)pace=gaitActivityRate(pace,1/60,7.9/60);
  assert.ok(pace>7.75&&pace<7.95);
  const fast=nativeGaitSpeed('run',pace,.86);
  assert.ok(fast>1&&fast<1.28);
  assert.equal(nativeGaitSpeed('sit',8,.5),1);
  const f=sampleRunActing(.21,1);
  assert.ok(f.lean>.074&&f.lean<.121);
  assert.notEqual(f.rightPump,f.leftPump);
  assert.ok(Math.abs(f.counterRoll)<.04);
  assert.equal(sampleRunActing(.21,0).lean,0);
  const walking=sampleWalkActing(.21,1);
  assert.ok(walking.lean>0&&walking.lean<f.lean);
  assert.ok(Math.abs(walking.twist)>.01);
  assert.equal(walking.leftPump,-walking.rightPump);
  const html=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  const camera=html.slice(html.indexOf('function updateFirstPersonCamera('),html.indexOf('function findRearServiceDoor('));
  assert.doesNotMatch(camera,/pitchPivot\.rotation|playerBody\.rotation|viewBobTime/);
  const run=html.slice(html.indexOf('function applyRemoteRunActing('),html.indexOf('function smoothRemotePlayers('));
  assert.doesNotMatch(run,/\.position|\.scale|b\.(hips|rightLeg|leftLeg|leftFoot|rightFoot)/);
  assert.match(run,/if\(!remote\.flashlightOn\)/);
});

test('camera setting overrides system preference without touching steps, limb swing or shared gait',()=>{
  assert.equal(viewSwayMode('other'),'auto');
  assert.equal(viewSwayStrength('auto',true),0);
  assert.equal(viewSwayStrength('normal',true),1);
  assert.equal(viewSwayStrength('light',true),.43);
  assert.equal(viewSwayStrength('off',false),0);
  const normal=sequence(60,3,4.2);
  for(const mode of ['normal','light','off']){
    const cameraSway=viewSwayStrength(mode,true);
    const frames=sequence(60,3,4.2,{cameraSway});
    frames.forEach((frame,i)=>{
      for(const k of ['x','y','z','roll','pitch'])assert.ok(Math.abs(frame[k]-normal[i][k]*cameraSway)<1e-9);
      for(const k of ['footfall','stridePhase','freeArmLift','freeArmDepth'])assert.equal(frame[k],normal[i][k]);
    });
  }
  const html=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(html,/allowWalkSway=gameActive&&viewMode==='walk'&&!interfaceLocked/);
  assert.match(html,/cameraSway:allowWalkSway\?viewSwayStrength/);
});
