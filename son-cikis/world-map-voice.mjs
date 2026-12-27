import {setGameMediaVolume,gameMasterAudio} from './game-master-audio.mjs?v=1';
// Optional audio for the in-game map. Never sends a route, text, voice,
// or other player data to a service. Recorded phrases must be local assets;
// SpeechSynthesis is allowed only with an explicitly installed Turkish voice.
export const WORLD_MAP_VOICE_GAP_MS=1350;
const MAX_KEYS=64, MAX_TEXT=132, MAX_PLAY_MS=8500, MAX_WAIT_MS=6100;
const clean=value=>typeof value==='string'?value.replace(/[\x00-\x1F\x7F]/g,' ').replace(/\s+/g,' ').trim():'';
const get=(root,key)=>{try{return root?.[key];}catch{return undefined;}};
export function isLocalTurkishMapVoice(voice){
  return voice?.localService===true&&typeof voice.lang==='string'&&/^tr(?:[-_]|$)/i.test(voice.lang);
}
export function createWorldMapVoice({
  speechSynthesis=get(globalThis,'speechSynthesis'),
  SpeechSynthesisUtterance=get(globalThis,'SpeechSynthesisUtterance'),
  createAudio=typeof get(globalThis,'Audio')==='function'?()=>new globalThis.Audio():null,
  clips=null,
  baseUrl=get(get(globalThis,'location'),'href')??import.meta.url,
  onAvailability=()=>{},
  now=()=>Date.now(),
  setTimer=(fn,delay)=>setTimeout(fn,delay),
  clearTimer=id=>clearTimeout(id)
}={}){
  let enabled=true,disposed=false,active=null,pending=null,lastStart=-Infinity,queuedTimer=null,captionStatus=null;
  const seen=new Set(),badClips=new Set();
  const sourceMap=new Map();
  try{
    const base=new URL(baseUrl);
    for(const [cue,path] of Object.entries(clips??{})){
      if(typeof path!=='string'||!path||path.length>260||!/^[a-z0-9-]+$/.test(cue))continue;
      if(/^(?:[\s\\]|\/\/|[a-z][a-z\d+.-]*:)/i.test(path)||path.includes('\\'))continue;
      const url=new URL(path,base);
      if(url.origin===base.origin&&['https:','http:'].includes(url.protocol)&&!url.search&&!url.hash&&
         /\.(?:mp3|ogg|wav|m4a)$/i.test(url.pathname))sourceMap.set(cue,url.href);
    }
  }catch{}
  function voice(){
    if(typeof SpeechSynthesisUtterance!=='function'||typeof speechSynthesis?.speak!=='function')return null;
    try{
      const local=Array.from(speechSynthesis.getVoices()??[]).filter(isLocalTurkishMapVoice);
      return local.find(v=>/^tr[-_]tr$/i.test(v.lang)&&v.default)??local.find(v=>/^tr[-_]tr$/i.test(v.lang))??local[0]??null;
    }catch{return null;}
  }
  function availability(){
    if(disposed||!enabled)return 'muted';
    return ((typeof createAudio==='function'&&sourceMap.size>badClips.size)||voice())?'ready':'unavailable';
  }
  function updateAvailability(){
    const status=availability();
    if(captionStatus===status)return;
    captionStatus=status;
    try{onAvailability(status);}catch{}
  }
  function clearPendingTimer(){
    if(queuedTimer!=null){clearTimer(queuedTimer);queuedTimer=null;}
  }
  function release(job,cancel=false){
    if(job.timer!=null){clearTimer(job.timer);job.timer=null;}
    const a=job.audio;
    if(a){
      a.onended=null;a.onerror=null;
      try{a.pause();}catch{}
      job.audio=null;
    }
    if(job.utterance){
      job.utterance.onend=null;job.utterance.onerror=null;
      job.utterance=null;
      if(cancel)try{speechSynthesis.cancel();}catch{}
    }
  }
  function clearActive(cancel){
    const job=active;
    active=null;
    if(job)release(job,cancel);
  }
  function settle(job,{cancel=false}={}){
    if(active!==job)return;
    clearActive(cancel);pump();
  }
  function arm(job,fail){
    job.timer=setTimer(()=>{if(active===job)fail();},MAX_PLAY_MS);
  }
  const unsubscribeMaster=gameMasterAudio.subscribe(level=>{
    if(!active?.utterance)return;
    if(level===0)settle(active,{cancel:true});
    else try{active.utterance.volume=gameMasterAudio.scaled(.92);}catch{}
  });
  function speak(job){
    if(active!==job||disposed||!enabled)return;
    if(gameMasterAudio.level()===0){settle(job);return;}
    const installed=voice();
    if(!installed){settle(job);return;}
    try{
      const utterance=new SpeechSynthesisUtterance(job.text);
      // Never leave selection to the browser default; that may be remote.
      utterance.voice=installed;
      if(utterance.voice!==installed){settle(job);return;}
      utterance.lang=installed.lang;
      utterance.rate=.97;
      utterance.pitch=1;
      utterance.volume=gameMasterAudio.scaled(.92);
      job.utterance=utterance;
      utterance.onend=()=>settle(job);
      utterance.onerror=()=>settle(job);
      arm(job,()=>settle(job,{cancel:true}));
      speechSynthesis.speak(utterance);
    }catch{settle(job);}
  }
  function start(job){
    active=job;
    lastStart=now();
    const asset=sourceMap.get(job.cue);
    if(!asset||badClips.has(job.cue)||typeof createAudio!=='function'){speak(job);return;}
    function failed(error){
      if(active!==job||job.usedSpeech)return;
      // A missing/invalid recording does not have to be retried per turn.
      // Playback-policy errors (e.g. in a browser without a gesture yet)
      // are transient, so keep that cue available for the next route.
      if(error?.name!=='NotAllowedError'&&error?.name!=='AbortError'&&error?.name!=='TimeoutError')badClips.add(job.cue);
      release(job,true);job.usedSpeech=true;updateAvailability();speak(job);
    }
    try{
      const audio=createAudio();
      if(!audio?.play)throw new Error('Audio element unavailable');
      job.audio=audio;
      audio.preload='auto';
      setGameMediaVolume(audio,.80);
      audio.onended=()=>settle(job);
      audio.onerror=()=>failed();
      audio.src=asset;
      arm(job,()=>failed({name:'TimeoutError'}));
      const playback=audio.play();
      if(playback?.catch)playback.catch(failed);
    }catch(error){failed(error);}
  }
  function pump(){
    if(disposed||!enabled||active||!pending)return;
    const delay=lastStart+WORLD_MAP_VOICE_GAP_MS-now();
    if(delay>0){
      if(queuedTimer==null)queuedTimer=setTimer(()=>{queuedTimer=null;pump();},delay);
      return;
    }
    clearPendingTimer();
    const job=pending;
    pending=null;
    if(now()-job.enqueued<=MAX_WAIT_MS)start(job);
  }
  function notify(rawKey,rawText,{priority='normal',cue=rawKey}={}){
    const key=clean(rawKey),text=clean(rawText);
    if(disposed||!enabled||!key||key.length>128||!text||text.length>MAX_TEXT||seen.has(key))return false;
    const playable=(typeof createAudio==='function'&&sourceMap.has(cue)&&!badClips.has(cue))||voice();
    if(!playable){updateAvailability();return false;}
    seen.add(key);
    if(seen.size>MAX_KEYS)seen.delete(seen.values().next().value);
    const job={key,text,cue,enqueued:now(),usedSpeech:false,utterance:null,audio:null,timer:null};
    if(priority==='start'||priority==='arrival'||priority==='urgent'){
      pending=null;
      clearPendingTimer();
      clearActive(true);
      start(job);
    }else{
      // A fast series of GPS turns retains only the most recent direction.
      pending=job;
      pump();
    }
    return true;
  }
  function stop(){
    pending=null;lastStart=-Infinity;seen.clear();
    clearPendingTimer();clearActive(true);
  }
  function setEnabled(value){
    if(disposed)return false;
    const next=Boolean(value);
    if(next!==enabled){enabled=next;if(!enabled)stop();updateAvailability();}
    return enabled;
  }
  function dispose(){
    if(disposed)return;
    disposed=true;unsubscribeMaster();
    stop();
    try{speechSynthesis?.removeEventListener?.('voiceschanged',updateAvailability);}catch{}
    updateAvailability();
  }
  try{speechSynthesis?.addEventListener?.('voiceschanged',updateAvailability);}catch{}
  // availability() is safe to call synchronously; defer callback until the
  // caller has finished constructing any DOM controlled by this instance.
  Promise.resolve().then(()=>{if(!disposed)updateAvailability();});
  return {notify,stop,setEnabled,availability,dispose};
}
