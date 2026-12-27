import {gameAudioDestination} from '../../game-master-audio.mjs?v=1';
import {NPC_CLIP_BANK} from './voices/clip-bank.mjs?v=zebra1';
import {recordedNpcSpeechFrame} from '../../npc-speech-face.mjs?v=1';
const MAX_RANGE=13, MAX_QUEUE=3, MAX_SEEN=240;
let config={getAudio:()=>null,isPlaying:()=>true},running=false,active=null,caption=null,generation=0;
let voiceEnabled=true, captionPoint=null, captionFrame=0,timedScene=null;
const PREF='red-mesa.npc-dialogue-audio.v1';
try{voiceEnabled=globalThis.localStorage?.getItem(PREF)!=='off';}catch{}
export function npcVoiceEnabled(){return voiceEnabled;}
export function setNpcVoiceEnabled(value){
  voiceEnabled=Boolean(value);
  try{globalThis.localStorage?.setItem(PREF,voiceEnabled?'on':'off');}catch{}
  if(!voiceEnabled)stopActiveVoice();
  if(timedScene){timedScene.request=null;timedScene.started=false;timedScene.retryAt=0;}
  return voiceEnabled;
}
const waiting=[],seen=new Set(),buffers=new Map(),voiceFailures=new Map(),voiceNodes=new WeakMap();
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
  if(line.variant!==undefined)
    return Number.isInteger(line.variant)&&line.variant>=0&&line.variant<bank.length?bank[line.variant]:null;
  return bank[hash(seed+key)%bank.length];
}
export function npcDialogueVolume(distance){
  if(!Number.isFinite(distance)||distance>=MAX_RANGE)return 0;
  const t=Math.max(0,distance-1)/12;
  return .82*(1-t*t)*(1-t*.7);
}
// Camp conversations use a close, local voice rather than the general NPC floor.
export const CAMP_DIALOGUE_RANGE=7;
export function campDialogueVolume(distance){
  if(!Number.isFinite(distance)||distance>=CAMP_DIALOGUE_RANGE)return 0;
  const remaining=1-Math.max(0,distance-1.4)/(CAMP_DIALOGUE_RANGE-1.4);
  return .72*remaining**3;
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
    const point=line.fixed?null:config.project?.(anchor??{x:event.x,y:1.75,z:event.z});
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
function show(text,line=null,event=null,mode='normal'){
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
  if(caption){
    caption.hidden=!text;caption.textContent=text;
    caption.dataset.npcAudio=mode;
    caption.title=mode==='unavailable'?'Ses oynatılamadı; altyazılar açık.':
      mode==='blocked'?'Tarayıcı sesi duraklattı. Oyuna dokunduğunda ses yeniden açılır.':'';
  }
  captionPoint=text&&event?{line,event}:null;
  if(captionFrame){cancelAnimationFrame(captionFrame);captionFrame=0;}
  if(captionPoint)relocateCaption();
}
let cachedSeconds=0;
const BANK_LIMIT=8, MAX_BUFFER_SECONDS=160;
function trimVoiceCache(protect){
  for(const [key,value] of buffers){
    if(buffers.size<=BANK_LIMIT&&cachedSeconds<=MAX_BUFFER_SECONDS)return;
    if(key!==protect&&value.buffer){buffers.delete(key);cachedSeconds-=value.buffer.duration;}
  }
}
function preload(bank,ctx){
  if(!ctx||ctx.state==='closed'||typeof fetch!=='function'||!/^[-a-z0-9_]+$/i.test(bank))return Promise.resolve(null);
  if(performance.now()<(voiceFailures.get(bank)??0))return Promise.resolve(null);
  const existing=buffers.get(bank);
  if(existing){buffers.delete(bank);buffers.set(bank,existing);return existing.promise;}
  const entry={buffer:null,promise:null};
  const signal=globalThis.AbortSignal?.timeout?.(5800);
  entry.promise=Promise.resolve().then(()=>fetch(new URL(bank+'.mp3?v=1',root),{signal}))
    .then(r=>{if(!r.ok)throw new Error('voice asset unavailable');return r.arrayBuffer();})
    .then(data=>ctx.decodeAudioData(data))
    .then(buffer=>{
      entry.buffer=buffer;cachedSeconds+=buffer.duration;voiceFailures.delete(bank);
      trimVoiceCache(bank);return buffer;
    })
    .catch(()=>{buffers.delete(bank);voiceFailures.set(bank,performance.now()+700);return null;});
  buffers.set(bank,entry);
  trimVoiceCache(bank);
  return entry.promise;
}
export function warmNpcTimeline(lines){
  if(!voiceEnabled||!Array.isArray(lines))return;
  const ctx=config.getAudio();
  if(!ctx||ctx.state==='closed')return;
  const banks=new Set(lines.slice(0,12).map(line=>selectNpcClip(line)?.bank).filter(Boolean));
  for(const bank of banks)void preload(bank,ctx);
}
export function npcDialogueSpeaking(){return Boolean(active&&config.getAudio()?.state==='running');}
export function currentNpcSpeechFace(){
  if(!voiceEnabled||!config.isPlaying())return null;
  const node=active&&voiceNodes.get(active);
  if(!node||typeof node.line.speaker!=='function')return null;
  const event=timedScene?.event??node.event;
  const range=timedScene?Math.min(19,Math.max(8,Number(event.range)||13)):MAX_RANGE;
  if(Math.hypot(event.x-event.listener.x,event.z-event.listener.z)>=range)return null;
  const {line}=node;
  let actor;
  try{actor=line.speaker();}catch{return null;}
  if(!actor)return null;
  const anger=line.mood==='angry'?.72:line.mood==='tense'?.35:0;
  const frame=recordedNpcSpeechFrame({...node,clipAt:line.clip.at,duration:line.clip.duration,text:line.clip.text,anger});
  return frame?{actor,frame}:null;
}
const sleep=(ms)=>new Promise(r=>setTimeout(r,ms));
function audioLine(ctx,buffer,line,volume,event,offset=0,immediate=false){
  const clip=line.clip;
  if(!ctx||ctx.state!=='running'||!buffer||clip.at+clip.duration>buffer.duration+.08||offset<0||offset>=clip.duration)return null;
  try{
    const source=ctx.createBufferSource(),gain=ctx.createGain();
    gain.gain.value=volume;source.buffer=buffer;
    const panner=ctx.createStereoPanner?.();
    if(panner){
      panner.pan.value=spatialPan(event);source.connect(gain);gain.connect(panner);panner.connect(gameAudioDestination(ctx));
    }else{source.connect(gain);gain.connect(gameAudioDestination(ctx));}
    const start=ctx.currentTime+(immediate?0:.016);
    try{source.start(start,clip.at+offset,Math.min(clip.duration-offset,buffer.duration-clip.at-offset));}
    catch{source.disconnect();gain.disconnect();panner?.disconnect();return null;}
    active=source;
    voiceNodes.set(source,{gain,panner,ctx,start,offset,buffer,line,event});
    source.onended=()=>{
      source.disconnect();gain.disconnect();panner?.disconnect();if(active===source)active=null;
    };
    return source;
  }catch{return null;}
}
async function drain(g){
  if(running||timedScene)return;running=true;
  try{
    while(waiting.length&&g===generation){
      const event=waiting.shift();
      if(performance.now()-event.queued>5200||!config.isPlaying()||!volumeFor(event))continue;
      const ctx=voiceEnabled?config.getAudio():null;
      // Warm only the banks used by the near conversation, in parallel.
      for(const line of event.lines)void preload(line.clip.bank,ctx);
      if(event.preface){
        const {name,text}=event.preface;
        show((name?name+': ':'')+text,{fixed:true},event,'preset');
        await sleep(Math.min(1100,560+text.length*8));
      }
      for(const line of event.lines){
        const volume=volumeFor(event);
        if(g!==generation||!config.isPlaying()||!volume)break;
        const buffer=voiceEnabled&&ctx?await Promise.race([preload(line.clip.bank,ctx),sleep(1050).then(()=>null)]):null;
        if(g!==generation||!config.isPlaying()||!volumeFor(event))break;
        const source=voiceEnabled?audioLine(ctx,buffer,line,volumeFor(event),event,0,true):null;
        show((line.name?line.name+': ':'')+line.clip.text,line,event,
          !voiceEnabled?'muted':source?'playing':ctx?.state==='running'?'unavailable':'blocked');
        await sleep(Math.max(750,line.clip.duration*1000+165));
      }
      if(g===generation)show('');
    }
  }finally{
    running=false;
    if(waiting.length&&!timedScene)void drain(generation);
  }
}
export function playNpcDialogue({id,lines,x,z,listener,preface}={}){
  if(timedScene||typeof id!=='string'||!id||id.length>160||seen.has(id)||
     !Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(listener?.x)||!Number.isFinite(listener?.z)||
     !Array.isArray(lines)||!config.isPlaying())return false;
  const valid=lines.slice(0,4).map(l=>({clip:selectNpcClip(l,id),name:clean(l?.name),anchor:l?.anchor,speaker:l?.speaker,mood:l?.mood})).filter(l=>l.clip);
  if(!valid.length)return false;
  seen.add(id);if(seen.size>MAX_SEEN)seen.delete(seen.values().next().value);
  const intro=typeof preface?.text==='string'?preface.text.trim().slice(0,96):'';
  const event={lines:valid,x,z,listener,queued:performance.now(),preface:intro?{name:clean(preface.name),text:intro}:null};
  if(!volumeFor(event))return false;
  if(waiting.length>=MAX_QUEUE)waiting.shift();
  waiting.push(event);void drain(generation);
  return true;
}
export function timedDialogueBeat(lines,elapsed){
  if(!Array.isArray(lines)||!Number.isFinite(elapsed)||elapsed<0)return null;
  for(let i=lines.length-1;i>=0;i--){
    const line=lines[i],offset=elapsed-line.at;
    if(offset>=0&&offset<line.clip.duration)return {line,index:i,offset};
    if(offset>=0)break;
  }
  return null;
}
function stopActiveVoice(){
  if(active){try{active.stop();}catch{}active=null;}
}
export function stopNpcTimeline(){
  if(!timedScene)return;
  timedScene=null;stopActiveVoice();show('');
}
// Timed speech follows the host clock. Captions reveal only when their
// matching source starts, except for intentionally muted and explicit
// browser/asset fallback states. A late client seeks within the same clip.
function timedText(scene,cue,mode){
  if(scene.captionMode===mode)return;
  scene.captionMode=mode;
  show((cue.line.name?cue.line.name+': ':'')+cue.line.clip.text,cue.line,scene.event,mode);
}
const timedVolume=(distance,range)=>distance<range?Math.max(.048,npcDialogueVolume(distance*13/range)):0;
function spatialPan(event){
  const yaw=config.getYaw?.()||0;
  const x=event.x-event.listener.x,z=event.z-event.listener.z;
  const side=x*Math.cos(yaw)-z*Math.sin(yaw);
  return event.worldVoice==='camp'?.72*side/Math.max(1.5,Math.hypot(x,z)):Math.max(-.6,Math.min(.6,side/8));
}
function timedVoiceSpace(event,line,range){
  if(event.worldVoice!=='camp'){
    const d=Math.hypot(event.x-event.listener.x,event.z-event.listener.z);
    return {event,volume:timedVolume(d,range)};
  }
  const point=typeof line.anchor==='function'?line.anchor():line.anchor;
  if(!point||![point.x,point.y,point.z,event.listener.y].every(Number.isFinite))return null;
  const {listener}=event;
  const distance=Math.hypot(point.x-listener.x,point.y-listener.y,point.z-listener.z);
  return {event:{...event,x:point.x,z:point.z},volume:campDialogueVolume(distance)};
}
function updateTimedSpatial(source,event,vol){
  const node=voiceNodes.get(source);if(!node)return;
  const t=node.ctx.currentTime;
  if(node.gain.gain.setTargetAtTime)node.gain.gain.setTargetAtTime(vol,t,.08);
  else node.gain.gain.value=vol;
  if(node.panner){
    const pan=spatialPan(event);
    if(node.panner.pan.setTargetAtTime)node.panner.pan.setTargetAtTime(pan,t,.08);
    else node.panner.pan.value=pan;
  }
}
export function syncNpcTimeline(event){
  if(!event||!config.isPlaying()||typeof event.id!=='string'||event.id.length>160||
     !Array.isArray(event.lines)||![event.x,event.z,event.listener?.x,event.listener?.z,event.elapsed].every(Number.isFinite)){
    stopNpcTimeline();return;
  }
  const range=Math.min(19,Math.max(8,Number(event.range)||13));
  const distance=Math.hypot(event.x-event.listener.x,event.z-event.listener.z);
  if(event.worldVoice!=='camp'&&distance>=range){stopNpcTimeline();return;}
  if(timedScene?.id!==event.id){
    stopNpcTimeline();
    generation++;waiting.length=0;stopActiveVoice();
    const lines=event.lines.slice(0,12).flatMap(line=>{
      const clip=selectNpcClip(line,event.id);
      return clip&&Number.isFinite(line.at)&&line.at>=0&&line.at<120
        ?[{clip,at:line.at,name:clean(line.name),anchor:line.anchor,speaker:line.speaker,mood:line.mood}]:[];
    }).sort((a,b)=>a.at-b.at);
    if(!lines.length)return;
    timedScene={id:event.id,lines,index:-1,started:false,request:null,event:null};
    warmNpcTimeline(event.lines);
  }
  const scene=timedScene, now=performance.now(), beat=timedDialogueBeat(scene.lines,event.elapsed);
  scene.event=event;scene.seenAt=now;
  if(captionPoint)captionPoint.event=event;
  if((beat?.index??-1)!==scene.index){
    stopActiveVoice();scene.index=beat?.index??-1;scene.started=false;scene.request=null;
    scene.retryAt=0;scene.firstSeen=now;scene.captionMode=null;scene.lastSeek=0;show('');
  }
  if(!beat)return;
  const spatial=timedVoiceSpace(event,beat.line,range);
  if(!spatial?.volume){
    if(active)stopActiveVoice();
    scene.started=false;scene.request=null;scene.retryAt=0;
    if(scene.captionMode!==null){scene.captionMode=null;show('');}
    return;
  }
  const ctx=voiceEnabled?config.getAudio():null;
  if(!voiceEnabled){timedText(scene,beat,'muted');return;}
  if(!ctx||ctx.state!=='running'){
    if(scene.started){stopActiveVoice();scene.started=false;}
    if(now-scene.firstSeen>=500)timedText(scene,beat,'blocked');
    return;
  }
  if(scene.started&&active){
    updateTimedSpatial(active,spatial.event,spatial.volume);
    const node=voiceNodes.get(active);
    const renderedOffset=node&&node.ctx.currentTime-node.start+node.offset;
    if(Number.isFinite(renderedOffset)&&Math.abs(renderedOffset-beat.offset)>.49&&
       beat.line.clip.duration-beat.offset>.42&&now-scene.lastSeek>500){
      scene.lastSeek=now;stopActiveVoice();scene.started=false;scene.request=null;scene.retryAt=0;
      scene.captionMode=null;show('');
    }
  }
  if(scene.started||scene.request||now<scene.retryAt)return;
  if(beat.line.clip.duration-beat.offset<.11){timedText(scene,beat,'unavailable');return;}
  const request={index:beat.index};scene.request=request;
  void preload(beat.line.clip.bank,ctx).then(buffer=>{
    if(timedScene!==scene||scene.request!==request)return;
    scene.request=null;
    if(!voiceEnabled||ctx.state!=='running')return;
    const latest=scene.event,elapsed=latest.elapsed+Math.max(0,Math.min(150,performance.now()-scene.seenAt))/1000;
    const cue=timedDialogueBeat(scene.lines,elapsed);
    if(!cue||cue.index!==request.index)return;
    const placement=timedVoiceSpace(latest,cue.line,range);
    if(!placement?.volume)return;
    const started=buffer&&audioLine(ctx,buffer,cue.line,placement.volume,placement.event,cue.offset,true);
    if(started){scene.started=true;timedText(scene,cue,'playing');}
    else{
      scene.retryAt=performance.now()+650;
      timedText(scene,cue,'unavailable');
    }
  });
}
export function resetNpcDialogue(){
  stopNpcTimeline();generation++;waiting.length=0;seen.clear();show('');
  if(active){try{active.stop();}catch{}active=null;}
}
