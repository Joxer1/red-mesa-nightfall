import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../son-cikis/forecourt.js',import.meta.url),'utf8');
const start=source.indexOf('const RADIO_NOTES'),end=source.indexOf('\nfunction mobileIntroRadio(',start);
assert.ok(start>=0&&end>start);
const radioSource=source.slice(start,end);
const settle=()=>new Promise(resolve=>setImmediate(resolve));
function rig({webkit=false,running=false}={}) {
  let insideGesture=false,contexts=0,audioContext;
  const audible=[],resumeAttempts=[];
  function gain(){
    return {gain:{value:1,setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){},disconnect(){}};
  }
  class FakeContext {
    constructor(){contexts++;audioContext=this;this.state=running?'running':'suspended';}
    destination={};
    currentTime=0;
    createGain=gain;
    createOscillator(){return {frequency:{value:0},type:'',connect(){},disconnect(){},start(){audible.push(this.frequency.value);},stop(){}};}
    resume() {
      resumeAttempts.push(insideGesture);
      if(!insideGesture)return Promise.reject(new Error('gesture required'));
      return Promise.resolve().then(()=>{if(this.state!=='closed')this.state='running';});
    }
    close(){this.state='closed';return Promise.resolve();}
  }
  const window=webkit?{webkitAudioContext:FakeContext}:{AudioContext:FakeContext};
  const radio=runInNewContext(radioSource+'\nradio();',{window});
  return {
    radio,audible,resumeAttempts,get contexts(){return contexts;},
    gesture(fn){insideGesture=true;try{fn();}finally{insideGesture=false;}},
    interrupt(){audioContext.state='interrupted';}
  };
}

test('WebKit resume is initiated inside Play and pending intro melody is emitted after unlock',async()=>{
  const h=rig({webkit:true});
  h.gesture(()=>h.radio.start());
  h.radio.note(0,0);
  await settle();
  assert.deepEqual(h.resumeAttempts,[true]);
  assert.deepEqual(h.audible,[196]);
  assert.equal(h.contexts,1);
});

test('a trusted tune or orientation tap retries an interrupted context without creating another',async()=>{
  const h=rig({webkit:true});
  h.gesture(()=>h.radio.start());
  await settle();
  h.interrupt();
  h.radio.note(1,1);
  h.radio.resume();
  await settle();
  assert.deepEqual(h.audible,[]);
  h.gesture(()=>h.radio.resume());
  await settle();
  assert.deepEqual(h.resumeAttempts,[true,false,true]);
  assert.deepEqual(h.audible,[330]);
  assert.equal(h.contexts,1);
});

test('running desktop radio plays immediately; skipping cannot play an old queued beat',async()=>{
  const h=rig({running:true});
  h.radio.start();
  h.radio.note(0,1);
  assert.deepEqual(h.audible,[247]);
  h.interrupt();
  h.radio.note(0,3);
  h.gesture(()=>h.radio.resume());
  h.radio.stop();
  await settle();
  assert.deepEqual(h.audible,[247]);
});

function mediaRig() {
  let userGesture=false;
  const calls=[],notices=[],activeNotes=[];
  const session={type:'ambient'};
  const listener=new Map();
  const media={
    readyState:0,paused:true,currentTime:0,error:null,
    addEventListener(name,fn){listener.set(name,fn);},
    play(){
      calls.push([userGesture,session.type]);
      if(!userGesture)return Promise.reject(Object.assign(Error('gesture required'),{name:'NotAllowedError'}));
      this.paused=false;return Promise.resolve();
    },
    pause(){this.paused=true;listener.get('pause')?.();}
  };
  const fallback={
    start(){calls.push('fallback-start');},
    note(channel,beat){activeNotes.push([channel,beat]);},
    stop(){calls.push('fallback-stop');}
  };
  const a=source.indexOf('function mobileIntroRadio('),b=source.indexOf('function createMobileRadioMedia(',a);
  const fn=runInNewContext(`(${source.slice(a,b).trim()})`,{MOBILE_RADIO_SEGMENT_SECONDS:32.4});
  const player=fn(media,fallback,session,notice=>notices.push(notice));
  return {media,player,session,calls,notices,activeNotes,emit:name=>listener.get(name)?.(),
    gesture(fn){userGesture=true;try{fn();}finally{userGesture=false;}}};
}
test('mobile Play starts the original radio recording in the same trusted gesture',async()=>{
  const h=mediaRig();
  h.gesture(h.player.start);
  assert.deepEqual(h.calls,[[true,'playback']]);
  await settle();
  h.player.note(1,0);
  assert.equal(h.media.currentTime,0);
  h.media.readyState=1;
  h.emit('loadedmetadata');
  assert.equal(h.media.currentTime,32.4);
  h.player.note(2,0);
  assert.equal(h.media.currentTime,64.8);
  assert.deepEqual(h.activeNotes,[]);
  assert.equal(h.calls.length,1,'Changing stations reuses the unlocked media element');
  h.player.stop();
  assert.equal(h.media.paused,true);
  assert.equal(h.session.type,'ambient');
  assert.equal(h.media.currentTime,0);
});
test('rejected autoplay exposes a retry, without starting the synth at the same time',async()=>{
  const h=mediaRig();h.player.start();
  await settle();
  assert.equal(h.player.waitingForGesture,true);
  assert.deepEqual(h.notices,[true]);
  h.gesture(h.player.resume);
  await settle();
  assert.equal(h.player.waitingForGesture,false);
  assert.deepEqual(h.calls,[[false,'playback'],[true,'playback']]);
});
test('unavailable audio file falls back and skipping stops any remaining audio',async()=>{
  const h=mediaRig();h.gesture(h.player.start);
  h.player.note(1,2);
  h.media.error={code:4};
  h.emit('error');
  await settle();
  assert.equal(h.media.paused,true);
  assert.deepEqual(h.activeNotes,[[1,2]]);
  assert.deepEqual(h.calls,[[true,'playback'],'fallback-start']);
  h.player.stop();assert.equal(h.calls.at(-1),'fallback-stop');
  assert.equal(h.session.type,'ambient');
});
