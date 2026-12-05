import {NPC_CLIP_BANK} from './voices/clip-bank.mjs?v=scripted1';
const MAX_RANGE=13, MAX_QUEUE=3, MAX_SEEN=240;
let config={getAudio:()=>null,isPlaying:()=>true},running=false,active=null,caption=null,generation=0;
let voiceEnabled=true, captionPoint=null, captionFrame=0;
const PREF='red-mesa.npc-dialogue-audio.v1';
try{voiceEnabled=globalThis.localStorage?.getItem(PREF)!=='off';}catch{}
export function npcVoiceEnabled(){return voiceEnabled;}
export function setNpcVoiceEnabled(value){
  voiceEnabled=Boolean(value);
  try{globalThis.localStorage?.setItem(PREF,voiceEnabled?'on':'off');}catch{}
  if(!voiceEnabled&&active){try{active.stop();}catch{}active=null;}
  return voiceEnabled;
}
const waiting=[],seen=new Set(),buffers=new Map();
const root=new URL('./voices/',import.meta.url);
const clean=name=>typeof name==='string'?name.replace(/[\x00-\x1f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g,'').slice(0,35):'';
function hash(value){
  let result=2166136261;
  for(let i=0;i<value.length;i++)result=Math.imul(result^value.charCodeAt(i),16777619);
  return result>>>0;
}
const aliases=Object.freeze({npc_thanks:'npc_happy',npc_pleasant:'npc_happy',npc_rude:'npc_annoyed'});
export function selectNpcClip(line,seed=''){
  const requested=line?.key;
  const key=Object.hasOwn(aliases,requested)?aliases[requested]:requested,voice=line?.voice;
  if((voice!=='m'&&voice!=='f')||typeof key!=='string'||!Object.hasOwn(NPC_CLIP_BANK,key))return null;
  const bank=NPC_CLIP_BANK[key][voice];
  if(key==='fuel_request'){
    if(!Number.isInteger(line.litres)||line.litres<8||line.litres>16)return null;
    return bank[line.litres]||null;
  }
  if(!Array.isArray(bank)||!bank.length)return null;
  return bank[hash(seed+key)%bank.length];
}
export function npcDialogueVolume(distance){
  if(!Number.isFinite(distance)||distance>=MAX_RANGE)return 0;
  const t=Math.max(0,distance-1)/12;
  return .82*(1-t*t)*(1-t*.7);
}
const volumeFor=event=>npcDialogueVolume(Math.hypot(event.x-event.listener.x,event.z-event.listener.z));
export function configureNpcDialogue(opts){config={...config,...opts};}
function relocateCaption(){
  captionFrame=0;
  if(!caption||caption.hidden||!captionPoint)return;
  const {line,event}=captionPoint;
  if(!config.isPlaying()){caption.style.visibility='hidden';}
  else{
    caption.style.visibility='visible';
    let anchor=null;
    try{anchor=typeof line.anchor==='function'?line.anchor():line.anchor;}catch{}
    const point=config.project?.(anchor??{x:event.x,y:1.75,z:event.z});
    if(point){
      caption.style.left=point[0]+'px';caption.style.top=point[1]+'px';caption.style.bottom='auto';
      caption.style.transform='translate(-50%, -105%)';
    }else{
      caption.style.left='50%';caption.style.top='auto';caption.style.bottom='max(16%,58px)';
      caption.style.transform='translateX(-50%)';
    }
  }
  captionFrame=requestAnimationFrame(relocateCaption);
}
function show(text,line=null,event=null){
  if(typeof document==='undefined')return;
  if(!caption&&text){
    caption=document.createElement('div');caption.id='npc-dialogue-caption';
    caption.hidden=true;caption.setAttribute('role','status');caption.setAttribute('aria-live','polite');
    Object.assign(caption.style,{
      position:'fixed',left:'50%',bottom:'max(16%,58px)',transform:'translateX(-50%)',
      padding:'.45rem .68rem',borderRadius:'.35rem',textAlign:'center',maxWidth:'min(64vw,580px)',
      background:'rgba(22,16,10,.88)',border:'1px solid rgba(220,167,105,.65)',
      color:'#f7e5ca',font:'600 clamp(11px, 1.8vw, 16px)/1.34 system-ui',zIndex:'10',
      boxShadow:'0 3px 11px rgba(0,0,0,.28)',pointerEvents:'none'
    });
    document.body.append(caption);
  }
  if(caption){caption.hidden=!text;caption.textContent=text;}
  captionPoint=text&&event?{line,event}:null;
  if(captionFrame){cancelAnimationFrame(captionFrame);captionFrame=0;}
  if(captionPoint)relocateCaption();
}
async function preload(bank,ctx){
  if(ctx?.state!=='running'||typeof fetch!=='function')return null;
  if(!buffers.has(bank)){
    const promise=fetch(new URL(bank+'.mp3?v=1',root),{signal:AbortSignal.timeout(6500)})
      .then(r=>{if(!r.ok)throw new Error('voice asset unavailable');return r.arrayBuffer();})
      .then(data=>ctx.decodeAudioData(data))
      .catch(()=>{buffers.delete(bank);return null;});
    buffers.set(bank,promise);
  }
  return buffers.get(bank);
}
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
function audioLine(ctx,buffer,clip,volume,event){
  if(!ctx||ctx.state!=='running'||!buffer||clip.at+clip.duration>buffer.duration+.08)return null;
  try{
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    gain.gain.value=volume;source.buffer=buffer;
    const panner=ctx.createStereoPanner?.();
    if(panner){
      const yaw=config.getYaw?.()||0;
      const rel=(event.x-event.listener.x)*Math.cos(yaw)-(event.z-event.listener.z)*Math.sin(yaw);
      panner.pan.value=Math.max(-.6,Math.min(.6,rel/8));source.connect(gain);gain.connect(panner);panner.connect(ctx.destination);
    }else{source.connect(gain);gain.connect(ctx.destination);}
    active=source;source.onended=()=>{
      source.disconnect();gain.disconnect();panner?.disconnect();if(active===source)active=null;
    };
    source.start(ctx.currentTime+.016,clip.at,clip.duration);
    return source;
  }catch{return null;}
}
async function drain(g){
  if(running)return;running=true;
  try{
    while(waiting.length&&g===generation){
      const event=waiting.shift();
      if(performance.now()-event.queued>5200||!config.isPlaying()||!volumeFor(event))continue;
      const ctx=voiceEnabled?config.getAudio():null;
      // Warm only the banks used by the near conversation, in parallel.
      for(const line of event.lines)void preload(line.clip.bank,ctx);
      for(const line of event.lines){
        const volume=volumeFor(event);
        if(g!==generation||!config.isPlaying()||!volume)break;
        const buffer=voiceEnabled&&ctx?await Promise.race([preload(line.clip.bank,ctx),sleep(1050).then(()=>null)]):null;
        if(g!==generation||!config.isPlaying()||!volumeFor(event))break;
        show((line.name?line.name+': ':'')+line.clip.text,line,event);
        if(voiceEnabled)audioLine(ctx,buffer,line.clip,volumeFor(event),event);
        await sleep(Math.max(750,line.clip.duration*1000+165));
      }
      if(g===generation)show('');
    }
  }finally{
    running=false;
    if(waiting.length)void drain(generation);
  }
}
export function playNpcDialogue({id,lines,x,z,listener}={}){
  if(typeof id!=='string'||!id||id.length>160||seen.has(id)||
     !Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(listener?.x)||!Number.isFinite(listener?.z)||
     !Array.isArray(lines)||!config.isPlaying())return false;
  const valid=lines.slice(0,4).map(l=>({clip:selectNpcClip(l,id),name:clean(l?.name),anchor:l?.anchor})).filter(l=>l.clip);
  if(!valid.length)return false;
  seen.add(id);if(seen.size>MAX_SEEN)seen.delete(seen.values().next().value);
  const event={lines:valid,x,z,listener,queued:performance.now()};
  if(!volumeFor(event))return false;
  if(waiting.length>=MAX_QUEUE)waiting.shift();
  waiting.push(event);void drain(generation);
  return true;
}
export function resetNpcDialogue(){
  generation++;waiting.length=0;seen.clear();show('');
  if(active){try{active.stop();}catch{}active=null;}
}
