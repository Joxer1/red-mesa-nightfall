import test from 'node:test';
import assert from 'node:assert/strict';
import {authoredStep,isAuthoredPlayerLocomotion,stepPlayerLocomotion,stepPlayerTurn} from '../son-cikis/player-authored-locomotion.mjs';

test('authored walk has alternating support and easier swing than running',()=>{
  for(const type of ['walk','run']){
    for(const phase of [0,.01,.95,.99999]){
      assert.deepEqual(authoredStep(type,phase,1),authoredStep(type,phase+.5,0));
    }
    const before=authoredStep(type,-1e-8),after=authoredStep(type,1e-8);
    for(const key of ['x','y','z','pitch'])if(key in before)assert.ok(Math.abs(before[key]-after[key])<.0001);
  }
  assert.ok(authoredStep('run',.78).y>authoredStep('walk',.78).y+.04);
  assert.ok(isAuthoredPlayerLocomotion({name:'player-authored-walk'}));
  assert.equal(isAuthoredPlayerLocomotion({name:'camp-library-walk'}),false);
});

test('the same resolved distance drives the same phase across local and remote frame rates',()=>{
  function simulate(fps,crouch=0){
    const actor={},mixer={update(){}};
    const action={getClip:()=>({name:'player-authored-walk',duration:1}),getEffectiveTimeScale:()=>0,time:0};
    for(let f=0;f<fps;f++)stepPlayerLocomotion(actor,mixer,action,1/fps,3.4/fps,crouch);
    const ending=action.time;
    stepPlayerLocomotion(actor,mixer,action,.033,16,crouch);
    assert.equal(action.time,ending,'network teleport does not animate a huge stride');
    return ending;
  }
  assert.ok(Math.abs(simulate(30)-simulate(120))<1e-8);
  assert.notEqual(simulate(30,1),simulate(30,0));
});

test('smooth yaw changes cause only a small visual counter-rotation that decays at rest',()=>{
  const actor={};
  assert.equal(stepPlayerTurn(actor,3.13,.016),0);
  assert.ok(Math.abs(stepPlayerTurn(actor,-3.13,.016))<.025,'wrap must not make a full turn');
  for(let i=0;i<120;i++)stepPlayerTurn(actor,-3.13,.016,false);
  assert.ok(Math.abs(stepPlayerTurn(actor,-3.13,.016,false))<1e-8);
});
