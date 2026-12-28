import {VACUUM_VOICE_CLIPS} from './vacuum-voice-clips.mjs?v=1';

const BANK=new URL('./assets/station-scenery/cartoon-vacuum/voice-bank.mp3',import.meta.url);
const PRIORITY={capture:1,fire:1,ready:2,final:3};
const MAX_AGE={capture:1800,fire:1800,ready:3000,final:5000};
const MOOD={capture:'excited',fire:'excited',ready:'excited',final:'angry'};
const clamp=(n,a=0,b=1)=>Math.max(a,Math.min(b,n));
const read=a=>({ready:a?.ready===true,captured:clamp(Number(a?.captured)||0,0,5),fired:clamp(Number(a?.fired)||0,0,5)});

// Speech is based on the local owner's authoritative state, not button
// presses or shared visual events. Duplicate snapshots cannot repeat a line.
export function vacuumVoiceEvent(previous,current){
  const b=read(current),a=read(previous);
  if(a.ready&&!b.ready)return 'final';
  if(!a.ready&&b.ready)return 'ready';
  if(!b.ready)return null;
  if(b.fired>a.fired)return 'fire';
  if(b.captured>a.captured)return 'capture';
  return null;
}
export function vacuumVoiceMouth(clip,elapsed){
  if(!clip||elapsed<0||elapsed>=clip.duration)return 0;
  const f=elapsed*25,i=Math.floor(f),a=clip.mouth[i]||0,b=clip.mouth[i+1]||0;
  return clamp((a+(b-a)*(f-i))/100);
}

async function loadBank(ctx){
  const response=await fetch(BANK);
  if(!response.ok)throw new Error('Vacuum voice bank unavailable');
  const bytes=await response.arrayBuffer();
  return new Promise((resolve,reject)=>{
    const promise=ctx.decodeAudioData(bytes,resolve,reject);
    promise?.then?.(resolve,reject);
  });
}

// One cached decoded bank per running game AudioContext. All clips use the
// existing master output, while NPC voice preference also gates this speaker.
// Only a single source and one pending reaction ever exist. When unavailable,
// voice events expire instead of stacking, or playing out of context later.
export function createVacuumVoice({context,destination,enabled=()=>true,visible=()=>true,load=loadBank}){
  const caches=new WeakMap(),variants={};
  let previous=null,pending=null,active=null,nextAt=-Infinity;
  function stop(){
    const p=active;active=null;
    if(!p)return;
    try{p.source.stop();}catch{}
    try{p.source.disconnect();p.gain.disconnect();}catch{}
  }
  function cache(ctx,now){
    let entry=caches.get(ctx);
    if(!entry||(!entry.buffer&&!entry.loading&&now>=entry.retryAt)){
      entry={buffer:null,loading:true,retryAt:Infinity};caches.set(ctx,entry);
      Promise.resolve().then(()=>load(ctx)).then(buffer=>{
        entry.loading=false;entry.buffer=buffer||null;entry.retryAt=now+30000;
      },()=>{entry.loading=false;entry.retryAt=now+30000;});
    }
    return entry.buffer;
  }
  function update(state,now){
    const event=vacuumVoiceEvent(previous,state);previous=read(state);
    if(!enabled()||!visible()){
      pending=null;stop();return;
    }
    if(event&&(!pending||PRIORITY[event]>=PRIORITY[pending.kind]))pending={kind:event,at:now};
    if(!pending)return;
    if(now-pending.at>MAX_AGE[pending.kind]){pending=null;return;}
    const ctx=context();
    if(!ctx||ctx.state!=='running')return;
    const buffer=cache(ctx,now);
    if(!buffer||active||now<nextAt)return;
    const kind=pending.kind;pending=null;
    const clips=VACUUM_VOICE_CLIPS[kind];
    const choice=variants[kind]||0;variants[kind]=(choice+1)%clips.length;
    const clip=clips[choice];
    if(clip.at+clip.duration>buffer.duration+.08)return;
    let source,gain,p;
    try{
      source=ctx.createBufferSource();gain=ctx.createGain();
      source.buffer=buffer;gain.gain.value=.55;
      source.connect(gain);gain.connect(destination(ctx));
      p={source,gain,ctx,clip,kind,began:ctx.currentTime};active=p;
      source.onended=()=>{if(active===p)active=null;try{source.disconnect();gain.disconnect();}catch{}};
      source.start(0,clip.at,clip.duration);
      // One sentence at a time plus a gap, even on repeated rapid actions.
      nextAt=now+clip.duration*1000+280;
    }catch{if(active===p)active=null;try{source?.disconnect();gain?.disconnect();}catch{}}
  }
  function mouth(){
    if(!active||active.ctx.state!=='running'||!enabled()||!visible())return 0;
    return vacuumVoiceMouth(active.clip,active.ctx.currentTime-active.began);
  }
  function mood(){
    if(!active||active.ctx.state!=='running'||!enabled()||!visible())return 'idle';
    return MOOD[active.kind]||'idle';
  }
  return {update,mouth,mood,clear(){previous=null;pending=null;nextAt=-Infinity;stop();}};
}
