import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createVacuumVoice,vacuumVoiceEvent,vacuumVoiceMouth} from '../son-cikis/vacuum-voice.mjs';
import {VACUUM_VOICE_CLIPS as clips} from '../son-cikis/vacuum-voice-clips.mjs';

const state=(ready,captured=0,fired=0)=>({ready,captured,fired});
test('only authoritative owner state changes generate lines; final reset is distinct',()=>{
  assert.equal(vacuumVoiceEvent(null,state(false)),null);
  assert.equal(vacuumVoiceEvent(state(false),state(true)),'ready');
  assert.equal(vacuumVoiceEvent(state(true),state(true,1)),'capture');
  assert.equal(vacuumVoiceEvent(state(true,4,2),state(true,4,3)),'fire');
  assert.equal(vacuumVoiceEvent(state(true,5,4),state(false)),'final');
  assert.equal(vacuumVoiceEvent(state(true,1),state(true,1)),null);
});
test('all eight original Turkish clips have bounded mouth motion, valid ordered offsets and a small local bank',()=>{
  let last=0,count=0;
  for(const kind of ['ready','capture','fire','final'])for(const clip of clips[kind]){
    assert.ok(clip.text.length>9&&clip.duration>.65&&clip.duration<4.8);
    assert.ok(clip.at>=last);last=clip.at+clip.duration;count++;
    assert.ok(clip.mouth.length>=Math.floor(clip.duration*25));
    assert.ok(clip.mouth.every(n=>n>=0&&n<=100));
    assert.ok(Math.max(...clip.mouth)>65);
    assert.equal(vacuumVoiceMouth(clip,clip.duration+.01),0);
  }
  assert.equal(count,8);
  const bytes=readFileSync(new URL('../son-cikis/assets/station-scenery/cartoon-vacuum/voice-bank.mp3',import.meta.url));
  assert.ok(bytes.length<110*1024);
  assert.ok(bytes.subarray(0,3).toString()==='ID3'||bytes[0]===0xff);
});
const flush=()=>new Promise(resolve=>setImmediate(resolve));
test('cache, master destination, local mouth, coalescing, mute, hidden and clear semantics',async()=>{
  let enabled=true,visible=true,loads=0,stops=0;const outputs=[],started=[];
  const terminal={};const ctx={state:'running',currentTime:0,
    createGain(){return {gain:{value:0},connect(dst){outputs.push(dst)},disconnect(){}}},
    createBufferSource(){return {connect(){},disconnect(){},start(...args){started.push({source:this,args})},stop(){stops++}}}
  };
  const toy=createVacuumVoice({context:()=>ctx,destination:()=>terminal,enabled:()=>enabled,visible:()=>visible,load:async()=>{loads++;return {duration:20}}});
  toy.update(state(false),0);toy.update(state(true),1);await flush();toy.update(state(true),2);
  assert.equal(started.length,1);assert.equal(loads,1);assert.deepEqual(outputs,[terminal]);assert.equal(toy.mood(),'excited');
  const peak=clips.ready[0].mouth.findIndex(n=>n>65);ctx.currentTime=peak/25;
  assert.ok(toy.mouth()>.65);
  toy.update(state(true,1),100);toy.update(state(true,2),102);
  assert.equal(started.length,1);
  started[0].source.onended();toy.update(state(true,2),110);assert.equal(started.length,1);
  toy.update(state(true,2),clips.ready[0].duration*1000+300);
  // The pending capture might have expired during a long ready line. Never stack.
  assert.ok(started.length<=2);assert.equal(loads,1);
  if(started.length===2)started[1].source.onended();
  toy.update(state(true,5,4),5000);toy.update(state(false),5010); // in-flight launch coalesced
  if(started.length>1)started.at(-1).source.onended();
  toy.update(state(false),7600);
  assert.equal(started.at(-1).args[1],clips.final[0].at);
  assert.equal(toy.mood(),'angry');
  enabled=false;toy.update(state(false),7700);assert.equal(stops,1);assert.equal(toy.mouth(),0);
  visible=false;enabled=true;toy.update(state(true),7800);visible=true;toy.update(state(true),9000);
  assert.equal(toy.mood(),'idle');toy.clear();assert.equal(toy.mouth(),0);
});
test('a rejected/stale bank cannot queue late voice or refetch on every frame',async()=>{
  let requests=0;const ctx={state:'running'};
  const toy=createVacuumVoice({context:()=>ctx,destination:()=>null,load:async()=>{requests++;throw Error('offline')}});
  toy.update(state(true),0);await flush();
  for(let i=0;i<150;i++)toy.update(state(true),i*20);
  assert.equal(requests,1);
  toy.update(state(true),90000);assert.equal(requests,1);assert.equal(toy.mouth(),0);
});
