import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';

const source=readFileSync(new URL('../son-cikis/forecourt.js',import.meta.url),'utf8');
const start=source.indexOf('function radio() {'),end=source.indexOf('\nexport function createForecourt(',start);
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
