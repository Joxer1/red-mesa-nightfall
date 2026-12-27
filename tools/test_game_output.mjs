import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createGameAudioGate,warmEffects,queueEffect,actions,incidents} from '../son-cikis/effect-audio.mjs';
import {createGameScreen} from '../son-cikis/game-screen.mjs';
const page=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function audio(){
  const calls=[];
  const node={connect(){},disconnect(){}};
  return {state:'running',sampleRate:44100,calls,destination:{},createBuffer(){return {};},
    createBufferSource:()=>({...node,playbackRate:{},start(...args){calls.push(args);}}),
    createGain:()=>({...node,gain:{}}),resume(){calls.push('resume');this.state='running';return Promise.resolve();},
    decodeAudioData(raw,done){done({duration:40});}};
}
test('every game action, including doors, has a local MP3 cue with its own safe boundary',()=>{
  const block=page.split('const GAME_SOUND_FILES={')[1].split('};')[0];
  const files=[...block.matchAll(/'[^']+\/([^']+)'/g)].map(m=>m[1]);
  assert.equal(new Set(files).size,40);
  for(const file of files)assert.ok(Object.hasOwn(actions,file),file);
  for(const [bank,markers] of Object.entries({actions,incidents})){
    const bytes=readFileSync(new URL('../son-cikis/assets/station-scenery/'+bank+'-sfx.mp3',import.meta.url));
    assert.equal(bytes.toString('ascii',0,3),'ID3');
    let end=0;
    for(const [start,len] of Object.values(markers)){
      assert.ok(start-end>.05&&len>.01);end=start+len;
    }
    assert.ok(Math.abs(end-bytes.length*8/96000)<.25);
  }
});
test('iOS gesture unlock, interruption and microphone use keep a single output',()=>{
  const ac=audio(),session={type:'auto'};let ctx;
  const gate=createGameAudioGate({getContext:()=>ctx,createContext:()=>ctx=ac,mobile:true,session});
  ac.state='suspended';
  assert.equal(gate.wake(true),ac);assert.deepEqual(ac.calls,['resume',[0]]);
  gate.wake(true);assert.equal(ac.calls.length,2);
  ac.state='interrupted';gate.wake(true);
  assert.equal(ac.state,'running');assert.equal(session.type,'playback');
  gate.setMic(true);gate.wake(true);assert.equal(session.type,'auto');
  gate.setMic(false);assert.equal(session.type,'playback');
  gate.release();assert.equal(session.type,'auto');
});
test('concurrent calls share a decode, callback-only decoder plays each cue once and respects mute',async t=>{
  const ctx=audio();let requests=0;
  t.mock.method(globalThis,'fetch',async()=>{requests++;return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};});
  const file='doorOpen_2.ogg';
  queueEffect(ctx,file,.2);queueEffect(ctx,'slide_stop.ogg',.3);
  await warmEffects(ctx);await settle();
  assert.deepEqual(ctx.calls,[[0,...actions[file]],[0,...actions['slide_stop.ogg']]]);
  queueEffect(ctx,file,.2,{allowed:()=>false});assert.equal(ctx.calls.length,2);
  assert.equal(requests,1);
});
test('missing sprite triggers a single fallback instead of a rejected playback',async t=>{
  const ctx=audio();let played=0;
  t.mock.method(globalThis,'fetch',async()=>({ok:false}));
  queueEffect(ctx,'slide_stop.ogg',.2,{fallback:()=>played++});await settle();
  assert.equal(played,1);assert.equal(ctx.calls.length,0);
});
function display(deny=false){
  const doc=new EventTarget(),win=new EventTarget(),locked=[];
  doc.documentElement={async requestFullscreen(){doc.fullscreenElement=this;doc.dispatchEvent(new Event('fullscreenchange'));}};
  const keyboard={async lock(keys){if(deny)throw Error('denied');locked.push(keys);},unlock(){locked.push([]);}};
  const control=createGameScreen({doc,win,keyboard,mobile:false,playing:()=>true});
  const warning=()=>!win.dispatchEvent(new Event('beforeunload',{cancelable:true}));
  return {doc,control,locked,warning};
}
test('full screen captures movement with modifiers and releases it on exit, never traps Escape',async()=>{
  const {doc,control,locked,warning}=display();
  control.enter();await settle();
  assert.deepEqual(locked,[['KeyW','KeyA','KeyS','KeyD']]);
  assert.ok(control.locked);assert.ok(!warning());
  doc.fullscreenElement=null;doc.dispatchEvent(new Event('fullscreenchange'));
  assert.deepEqual(locked.at(-1),[]);assert.ok(!control.locked);assert.ok(warning());
  control.leave();assert.ok(!warning());
});
test('denied keyboard permission leaves exit confirmation active only while playing',async()=>{
  const {control,warning}=display(true);
  control.enter();await settle();assert.ok(!control.locked);assert.ok(warning());
  control.leave();assert.ok(!warning());
});
