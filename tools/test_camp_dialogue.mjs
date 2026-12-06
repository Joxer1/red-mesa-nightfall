import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import test from 'node:test';
import {campDialogueCapacity,campDialogueLines,campDialogueSpeechLevel} from '../son-cikis/camp-dialogue.mjs';
import {CAMP_DIALOGUE_CLIPS} from '../son-cikis/camp-dialogue-data.mjs';
import {CAMP_MOUTH_CURVES} from '../son-cikis/camp-dialogue-mouth.mjs';
import {campDialogueVolume,configureNpcDialogue,npcDialogueSpeaking,resetNpcDialogue,selectNpcClip,
  setNpcVoiceEnabled,syncNpcTimeline,warmNpcTimeline} from '../son-cikis/assets/station-scenery/npc-dialogue.mjs';

test('every contextual conversation is deterministic, no variant or wording repeats, and no exhaustion wrap',()=>{
  const contexts=Object.keys(campDialogueCapacity);
  assert.equal(contexts.length,24);
  const globallyUnique=new Set(),voiceKeys=new Set();
  for(const context of contexts){
    const n=campDialogueCapacity[context];
    assert.equal(n,4);
    const order=Array.from({length:n},(_,occurrence)=>campDialogueLines(context,{seed:23,occurrence,lead:1.1}));
    const order2=Array.from({length:n},(_,occurrence)=>campDialogueLines(context,{seed:23,occurrence,lead:1.1}));
    assert.deepEqual(order,order2);
    for(const script of order){
      assert.equal(script[0].at,1.1);
      for(const [i,line] of script.entries()){
        const clip=selectNpcClip(line,'a shared host clock');
        assert.equal(clip.text,line.text);
        assert.equal(clip.duration,line.duration);
        assert.equal(voiceKeys.has(line.key),false);voiceKeys.add(line.key);
        const lexical=line.text.normalize('NFC').toLocaleLowerCase('tr').replace(/[\p{P}\p{Z}]+/gu,' ').trim();
        assert.equal(globallyUnique.has(lexical),false,lexical);globallyUnique.add(lexical);
        assert.equal(line.who===0?'Selin':'Mert',line.name);
        if(i>0)assert.ok(line.at>script[i-1].at+script[i-1].duration+.3);
      }
    }
    assert.deepEqual(campDialogueLines(context,{seed:23,occurrence:n}),[]);
  }
  assert.equal(globallyUnique.size,Object.keys(CAMP_DIALOGUE_CLIPS).length);
  assert.deepEqual(campDialogueLines('__proto__',{}),[]);
});
test('genuine decoded-mouth envelopes cover every line and remain bounded and expressive',()=>{
  const seen=new Set();
  for(const [key,voices] of Object.entries(CAMP_DIALOGUE_CLIPS)){
    const clip=Object.values(voices)[0][0];
    const curve=CAMP_MOUTH_CURVES[key];
    assert.ok(curve.length>=Math.floor(clip.duration*40));
    const pose=Array.from({length:curve.length},(_,i)=>campDialogueSpeechLevel(key,i/40));
    assert.ok(pose.every(x=>x>=0&&x<=1));
    assert.ok(Math.max(...pose)>.32);
    assert.ok(Math.min(...pose)<.10);
    assert.equal(campDialogueSpeechLevel(key,clip.duration+1),0);
    if(!seen.has(clip.bank)){
      seen.add(clip.bank);
      const mp3=readFileSync(new URL('../son-cikis/assets/station-scenery/voices/'+clip.bank+'.mp3',import.meta.url));
      assert.ok(mp3[0]===255||mp3.subarray(0,3).toString()==='ID3');
      assert.ok(mp3.length>30000);
    }
  }
  assert.equal(seen.size,24);
});

test('late bank pauses subtitle until actual source starts, seeks to its live room cue, and supports mute fallback',async t=>{
  const saved={fetch:globalThis.fetch,requestAnimationFrame:globalThis.requestAnimationFrame,
    cancelAnimationFrame:globalThis.cancelAnimationFrame,document:globalThis.document};
  let element=null;
  globalThis.document={createElement(){
    return {dataset:{},style:{},setAttribute(){},hidden:true};
  },body:{append(el){element=el;}}};
  globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
  let release;
  globalThis.fetch=()=>new Promise(r=>{release=()=>r({ok:true,arrayBuffer:()=>new ArrayBuffer(1)});});
  const started=[];
  const audio={state:'running',currentTime:30,destination:{},
    decodeAudioData:async ()=>({duration:200}),
    createGain:()=>({gain:{value:0},connect(){},disconnect(){}}),
    createBufferSource:()=>({start(...parts){started.push(parts);},
      connect(){},disconnect(){},stop(){this.onended?.();}})};
  configureNpcDialogue({getAudio:()=>audio,isPlaying:()=>true,project:()=>null,getYaw:()=>0});
  t.after(()=>{
    resetNpcDialogue();configureNpcDialogue({getAudio:()=>null});setNpcVoiceEnabled(true);
    Object.assign(globalThis,saved);
  });
  const lines=campDialogueLines('dark_torch',{seed:45,occurrence:0,lead:.5});
  const line=lines[0],clip=selectNpcClip(line);
  const event={id:'same-room-5',x:0,z:0,listener:{x:2,z:0},elapsed:.62,lines};
  warmNpcTimeline(lines);
  syncNpcTimeline(event);
  assert.equal(npcDialogueSpeaking(),false);
  assert.equal(element,null);
  syncNpcTimeline({...event,elapsed:1.02});
  await Promise.resolve();
  release();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(started.length,1);
  const [start,offset,duration]=started[0];
  assert.equal(start,30);
  assert.ok(offset-clip.at>=1.02-line.at&&offset-clip.at<1.02-line.at+.15);
  assert.ok(Math.abs(clip.duration-(offset-clip.at)-duration)<.00001);
  assert.equal(element.dataset.npcAudio,'playing');
  assert.equal(element.textContent,line.name+': '+line.text);
  audio.currentTime+=.03;
  syncNpcTimeline({...event,elapsed:1.05});
  assert.equal(started.length,1);
  assert.equal(npcDialogueSpeaking(),true);
  setNpcVoiceEnabled(false);syncNpcTimeline({...event,elapsed:1.06});
  assert.equal(element.dataset.npcAudio,'muted');
  assert.equal(npcDialogueSpeaking(),false);
  assert.equal(element.textContent,line.name+': '+line.text);
  syncNpcTimeline({...event,elapsed:line.at+line.duration+.025});
  assert.equal(element.hidden,true);
});

test('camp speech comes from its current speaker and goes quiet with distance for each listener',async t=>{
  const {configureNpcDialogue,npcDialogueSpeaking,resetNpcDialogue,syncNpcTimeline}=await import('../son-cikis/assets/station-scenery/npc-dialogue.mjs?camp-listeners');
  resetNpcDialogue();
  const saved={fetch:globalThis.fetch,document:globalThis.document,requestAnimationFrame:globalThis.requestAnimationFrame,
    cancelAnimationFrame:globalThis.cancelAnimationFrame};
  let caption, currentGain, currentPan, plays=0, stops=0, yaw=0, release;
  globalThis.document={createElement:()=>({dataset:{},style:{},setAttribute(){},hidden:true}),
    body:{append(el){caption=el;}}};
  globalThis.requestAnimationFrame=()=>1;globalThis.cancelAnimationFrame=()=>{};
  globalThis.fetch=()=>new Promise(resolve=>{release=()=>resolve({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)});});
  const param=()=>({value:0,setTargetAtTime(v){this.value=v;}});
  const audio={state:'running',currentTime:20,destination:{},decodeAudioData:async()=>({duration:200}),
    createGain:()=>({gain:currentGain=param(),connect(){},disconnect(){}}),
    createStereoPanner:()=>({pan:currentPan=param(),connect(){},disconnect(){}}),
    createBufferSource:()=>({connect(){},disconnect(){},start(){plays++;},stop(){stops++;this.onended?.();}})};
  configureNpcDialogue({getAudio:()=>audio,isPlaying:()=>true,project:()=>null,getYaw:()=>yaw});
  t.after(()=>{resetNpcDialogue();configureNpcDialogue({getAudio:()=>null});Object.assign(globalThis,saved);});

  const first={x:2,y:1.65,z:0},other={x:-3,y:1.65,z:0};
  const lines=campDialogueLines('day_map',{seed:14,occurrence:0}).map((line,i)=>({...line,anchor:()=>i===0?first:other}));
  const event={id:'camp-audio-local',elapsed:lines[0].at+.5,x:-2,z:0,worldVoice:'camp',lines};
  const tick=(x,y=1.65,z=0,elapsed=event.elapsed)=>syncNpcTimeline({...event,elapsed,listener:{x,y,z}});
  const flush=()=>new Promise(resolve=>setImmediate(resolve));

  // The midpoint is closer, but the actual speaker is too far; no audible caption.
  tick(-5.5);
  await Promise.resolve();
  // Approach while the bank is loading, then leave before it is decoded.
  tick(0);tick(-35);
  release();await flush();
  assert.equal(plays,0);
  assert.equal(npcDialogueSpeaking(),false);

  tick(0);await flush();
  assert.equal(plays,1);
  assert.equal(caption.dataset.npcAudio,'playing');
  assert.equal(currentGain.value,campDialogueVolume(2));
  assert.ok(currentPan.value>.5,'voice should come from the speaker on the right, not the event centre');
  tick(-3);
  assert.ok(currentGain.value<.04);
  yaw=Math.PI;tick(0);
  assert.ok(currentPan.value<-.5);
  tick(2,9);
  assert.equal(stops,1);
  assert.equal(caption.hidden,true);

  // Second speaker, same elapsed room clock, near and far listening positions.
  yaw=0;
  tick(20,1.65,0,lines[1].at+.25);
  assert.equal(plays,1);
  tick(-2,1.65,0,lines[1].at+.25);await flush();
  assert.equal(plays,2);
  assert.ok(currentPan.value<0);
  assert.equal(caption.textContent,lines[1].name+': '+lines[1].text);
  assert.equal(campDialogueVolume(7),0);
});
