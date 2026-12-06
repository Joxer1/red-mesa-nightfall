import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {rescueRisePose,rescueVictimMotion} from '../son-cikis/rescue-rise.mjs';

test('fall and ground transfer stay prone; get-up rolls, braces and then hands control back fully upright',()=>{
  for(const transferPhase of ['slide','lower'])assert.equal(rescueRisePose({transferPhase,standProgress:.8,blend:1}).pitch,1.51);
  const rise=n=>rescueRisePose({transferPhase:'get-up',standProgress:n,blend:1-n});
  assert.equal(rise(0).pitch,1.51);
  assert(rise(.35).roll>0&&rise(.35).brace>.75);
  assert(rise(.53).squat>.8);
  for(let i=1;i<=20;i++)assert(rise(i/20).pitch<=rise((i-1)/20).pitch+1e-6);
  assert.deepEqual(rise(1),{pitch:0,roll:0,tuck:0,brace:0,squat:0});
});
test('cinematic patient has an idle animation before overrides, and spectators do not see an active walk or carry pose',()=>{
  const html=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(html,/const idle=mixer\.clipAction\(clip\);idle\.play\(\).*mixer\.update\(0\)/);
  assert.match(html,/const desiredAnimation=activeRescue(?:\|\|busSeat)?\?'idle'/);
  assert.match(html,/rescueRiseRig\.restore\(\);/);
  assert.doesNotMatch(html,/rescuePatientPose\.apply/);
});

test('original key poses progress from asymmetrical recoil to mattress and loaded recovery without clip names',()=>{
  const pose=(stage,p)=>rescueVictimMotion({motionStage:stage,motionProgress:p,standProgress:p,motionIntro:true});
  const flinch=pose('stagger',.52).posture,recoil=pose('stagger',1).posture;
  assert.deepEqual(recoil,pose('fall',0).posture,'cut into fall preserves hand and ankle contact');
  assert.notDeepEqual(flinch[0],recoil[0]);
  assert.deepEqual(pose('fall',1).posture,pose('floor',0).posture);
  assert.deepEqual(pose('floor',0).posture,pose('pickup',0).posture);
  assert.deepEqual(pose('pickup',1).posture,pose('stretcher',0).posture);
  assert.deepEqual(pose('stretcher',0).posture,pose('slide',0).posture);
  assert.deepEqual(pose('slide',1).posture,pose('lower',0).posture);
  assert.deepEqual(pose('lower',1).posture,pose('rise',0).posture);
  assert.notDeepEqual(pose('rise',.33).posture,pose('rise',.65).posture);
  assert.equal(pose('rise',1).weight,0,'upright releases the authored rescue overlay');
  assert.equal(rescueVictimMotion({motionStage:'fall',motionProgress:0,motionIntro:false}).weight,0);
});
