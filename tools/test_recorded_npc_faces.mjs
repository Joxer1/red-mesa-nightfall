import assert from 'node:assert/strict';
import {test} from 'node:test';
import {npcPcmLevel,recordedNpcSpeechFrame,createNpcSpeechFace} from '../son-cikis/npc-speech-face.mjs';
import {configureNpcDialogue,currentNpcSpeechFace,playNpcDialogue,resetNpcDialogue,selectNpcClip,setNpcVoiceEnabled,stopNpcTimeline,syncNpcTimeline} from '../son-cikis/assets/station-scenery/npc-dialogue.mjs';
const makeBuffer=(length=6,volume=.14)=>{
  const sampleRate=24000, data=Float32Array.from({length:sampleRate*length},(_,i)=>Math.sin(i*.17)*volume);
  return {sampleRate,numberOfChannels:1,duration:length,getChannelData(){return data;}};
};
const flush=()=>new Promise(r=>setImmediate(r));
test('use decoded syllables, true source start and clip-relative seek, not a running timer alone',()=>{
  const buffer=makeBuffer();
  buffer.getChannelData(0).fill(0,0,24000);
  assert.equal(npcPcmLevel(buffer,.48),0);
  assert(npcPcmLevel(buffer,1.41)>.45);
  const ctx={state:'running',currentTime:48};
  const timing={ctx,buffer,start:49,clipAt:1,duration:2,offset:.4,text:'Sekiz litre.'};
  assert.equal(recordedNpcSpeechFrame(timing),null);
  ctx.currentTime=49.31;
  const frame=recordedNpcSpeechFrame(timing);
  assert(Math.abs(frame.lineElapsed-.71)<.001);
  assert(frame.speechLevel>.45);
  ctx.state='suspended';assert.equal(recordedNpcSpeechFrame(timing),null);
  ctx.state='running';ctx.currentTime=50.61;assert.equal(recordedNpcSpeechFrame(timing),null);
});
test('switch speakers and clear previous face once; support seated custom speakers',()=>{
  const scene=[],neutral=[];
  const renderer=createNpcSpeechFace(null,{apply:(a,f)=>scene.push([a.id,f]),dispose:a=>neutral.push(a.id)});
  const a={id:'a',visible:true,parent:{}},b={id:'b',visible:true,parent:{}};
  const driver=f=>scene.push(['driver',f]);
  renderer.pose({actor:a,frame:1},100);
  renderer.pose({actor:a,frame:1},112);
  renderer.pose({actor:b,frame:2},114);
  renderer.pose({actor:driver,frame:3},117);
  renderer.pose(null,119);renderer.pose(null,121);
  assert.deepEqual(scene,[['a',1],['b',2],['driver',3],['driver',null]]);
  assert.deepEqual(neutral,['a','b']);
});
test('real dialogue paths bind cast after audio starts, use late seek and reset on mute/end',async()=>{
  const original=globalThis.fetch, sources=[],buffer=makeBuffer(60);
  const ctx={state:'running',currentTime:1,destination:{},
    createBufferSource(){
      const player={connect(){},disconnect(){},start(...args){this.args=args;},stop(){this.onended?.();}};
      sources.push(player);return player;
    },
    createGain:()=>({gain:{},connect(){},disconnect(){}}),
    decodeAudioData:async()=>buffer};
  globalThis.fetch=async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(16)});
  try{
    configureNpcDialogue({getAudio:()=>ctx,isPlaying:()=>true});
    const cashier={id:'cashier'},shopper={id:'shopper'};
    const a={key:'cashier_greet',voice:'f',speaker:()=>cashier,at:.2};
    const b={key:'shopper_greet',voice:'m',speaker:()=>shopper,at:3.5};
    const selected=selectNpcClip(a,'timeline');
    assert(selected);
    function event(elapsed){return {id:'timeline',elapsed,lines:[a,b],x:1,z:2,listener:{x:1,z:2}};}
    syncNpcTimeline(event(.55));await flush();
    const first=currentNpcSpeechFace();
    assert.equal(first.actor,cashier);
    assert(Math.abs(first.frame.lineElapsed-.35)<.08);
    assert(Math.abs(sources[0].args[1]-(selected.at+.35))<.08);
    syncNpcTimeline(event(3.76));await flush();
    assert.equal(currentNpcSpeechFace()?.actor,shopper);
    setNpcVoiceEnabled(false);assert.equal(currentNpcSpeechFace(),null);
    setNpcVoiceEnabled(true);stopNpcTimeline();
    const direct={id:'direct',lines:[{...a,mood:'angry'}],x:1,z:2,listener:{x:1,z:2}};
    assert(playNpcDialogue(direct));await flush();
    ctx.currentTime+=.16;
    assert.equal(currentNpcSpeechFace()?.frame.anger,.72);
    assert.equal(currentNpcSpeechFace()?.actor,cashier);
    sources.at(-1).onended();
    assert.equal(currentNpcSpeechFace(),null);
    resetNpcDialogue();
  }finally{globalThis.fetch=original;}
});
