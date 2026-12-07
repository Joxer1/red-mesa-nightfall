import {test} from 'node:test';
import assert from 'node:assert/strict';
import {redCarHornFrame,createRedCarHornCue,createRedCarDoorCues,redCarDoorSoundFrame}
  from '../son-cikis/assets/station-scenery/red-car-controls-cues.mjs';
test('shared horn cue presses at contact and duplicate or stale packets never replay the audible cue',()=>{
  const host=createRedCarHornCue(),guest=createRedCarHornCue(),e={id:1,x:3,z:-5};
  assert.equal(host(e,1000,true).reach,0);
  assert.equal(host(e,1117,true).sound,false);
  const contact=host(e,1118,true);
  assert.ok(contact.sound&&contact.reach===1&&contact.press>.35);
  assert.equal(host(e,1130,true).sound,false);
  assert.deepEqual(redCarHornFrame(146),{reach:1,press:1,gain:1});
  assert.ok(guest({...e,age:146},6100,true).sound);
  assert.equal(guest({...e,age:160},6118,true).sound,false);
  assert.equal(guest({...e,id:2,age:530},7000,true).sound,false);
  assert.equal(guest(e,7310,true).reach,0);
  assert.equal(guest(e,7310,true).sound,false);
  assert.equal(createRedCarHornCue()(e,0,false).sound,false);
});
test('car door cues are paired, separate by slot and skipped on old progress or older moves',()=>{
  const evaluate=createRedCarDoorCues(),events=[],emit=(...args)=>events.push(args);
  const f=(cueId,t,exit=false)=>({cueActor:'driver',cueId,t,exit});
  evaluate([f(1,.16),null],emit);
  evaluate([f(1,.17),f(2,.12,true)],emit);
  evaluate([f(1,.17),f(2,.12,true)],emit);
  evaluate([f(1,.94),f(2,.87,true)],emit);
  evaluate([f(3,.5),null],emit);
  evaluate([f(1,.17),null],emit);
  evaluate([f(3,.96),null],emit);
  assert.deepEqual(events,[[0,'open'],[1,'open'],[0,'close'],[1,'close'],[0,'close']]);
  const l={x:0,z:0};
  const close=redCarDoorSoundFrame({x:2,z:0},l);
  assert.ok(close.gain>.28&&close.pan>.9);
  assert.equal(redCarDoorSoundFrame({x:-2,z:0},l).pan,-close.pan);
  assert.ok(redCarDoorSoundFrame({x:12,z:0},l).gain<close.gain);
  assert.equal(redCarDoorSoundFrame({x:28,z:0},l).gain,0);
});
