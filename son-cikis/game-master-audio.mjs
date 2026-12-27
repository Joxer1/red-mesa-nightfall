// Local master mixer: only game outputs registered here are attenuated.
// Peer voice media and the microphone stream are intentionally separate.
export const MASTER_VOLUME_KEY='son-cikis.master-volume.v1';
const levelOf=value=>Number.isFinite(Number(value))?Math.round(Math.max(0,Math.min(100,Number(value)))):100;
const clamp=value=>Math.max(0,Math.min(1,Number(value)||0));

export function createGameMasterMixer({storage=null}={}){
  let level=100;
  try{
    const saved=storage?.getItem(MASTER_VOLUME_KEY);
    if(saved!==null&&saved!==undefined&&String(saved).trim()!=='')level=levelOf(saved);
  }catch{}
  const contextBuses=new WeakMap(),buses=new Set(),mediaRecords=new WeakMap(),media=new Set(),listeners=new Set();
  const ref=value=>typeof WeakRef==='function'?new WeakRef(value):{deref:()=>value};
  function updateBus(bus){
    // One master gain after all per-category, distance and effects gains.
    const param=bus.gain,time=bus.context?.currentTime;
    if(Number.isFinite(time)&&typeof param.cancelScheduledValues==='function'&&typeof param.setTargetAtTime==='function'){
      param.cancelScheduledValues(time);
      // 0 must be silent immediately; other moves smooth in a few ms.
      if(level===0&&typeof param.setValueAtTime==='function')param.setValueAtTime(0,time);
      else param.setTargetAtTime(level/100,time,.015);
    }else param.value=level/100;
  }
  function register(context){
    if(!context)return null;
    const existing=contextBuses.get(context);
    if(existing)return existing;
    try{
      const bus=context.createGain();
      bus.gain.value=level/100;
      bus.connect(context.destination);
      contextBuses.set(context,bus);
      const entry=ref(bus);buses.add(entry);
      const refresh=()=>{
        if(context.state==='closed'){buses.delete(entry);return;}
        if(context.state==='running')for(const item of media){
          const element=item.deref(),record=element&&mediaRecords.get(element);
          if(!record)media.delete(item);else applyMedia(element,record);
        }
      };
      context.addEventListener?.('statechange',refresh);refresh();
      return bus;
    }catch{return context.destination;}
  }
  function destination(context){return contextBuses.get(context)||context?.destination;}
  function mediaGraph(element,record){
    // Some mobile engines lock the native HTMLMediaElement volume. Only
    // then, if an already-unlocked game context exists, route this element
    // through the same master bus. Do not rewire functioning native players
    // or unrelated chat/microphone elements.
    for(const entry of buses){
      const bus=entry.deref(),context=bus?.context;
      if(context?.state!=='running'||typeof context.createMediaElementSource!=='function')continue;
      try{
        const source=context.createMediaElementSource(element),gain=context.createGain();
        gain.gain.value=record.base;source.connect(gain);gain.connect(bus);
        record.graph={source,gain,context};return true;
      }catch{}
    }
    return false;
  }
  function applyMedia(element,record){
    const target=record.base*level/100;
    try{
      if(!record.graph){
        element.volume=target;
        if(level>0&&Math.abs(element.volume-target)>.005)mediaGraph(element,record);
      }
      if(record.graph){
        // Native element is full-scale; only its per-source gain and the
        // shared terminal bus attenuate. This avoids applying volume twice.
        element.volume=1;record.graph.gain.gain.value=record.base;
      }
      if('muted' in element)element.muted=record.initialMuted||level===0;
    }catch{}
  }
  function mediaVolume(element,base){
    if(!element)return;
    let record=mediaRecords.get(element);
    if(!record){
      record={base:0,initialMuted:Boolean(element.muted),entry:ref(element)};
      mediaRecords.set(element,record);
      // Entries are weak on supported browsers. Older engines clean up
      // stopped elements and re-register reused clips when they play.
      if(typeof WeakRef!=='function'){
        const remove=()=>media.delete(record.entry);
        element.addEventListener?.('ended',remove);
        element.addEventListener?.('pause',remove);
        element.addEventListener?.('play',()=>{media.add(record.entry);applyMedia(element,record);});
      }
    }
    record.base=clamp(base);
    media.add(record.entry);
    applyMedia(element,record);
  }
  function setLevel(value){
    const next=levelOf(value);
    try{storage?.setItem(MASTER_VOLUME_KEY,String(next));}catch{}
    if(next===level)return level;
    level=next;
    for(const entry of buses){
      const bus=entry.deref();
      if(!bus||bus.context?.state==='closed')buses.delete(entry);else updateBus(bus);
    }
    for(const entry of media){
      const element=entry.deref(),record=element&&mediaRecords.get(element);
      if(!record)media.delete(entry);else applyMedia(element,record);
    }
    for(const listener of listeners)try{listener(level);}catch{}
    return level;
  }
  return {level:()=>level,setLevel,register,destination,mediaVolume,scaled:value=>clamp(value)*level/100,
    subscribe(listener){listeners.add(listener);return ()=>listeners.delete(listener);}};
}

const localStorageSafe=()=>{try{return globalThis.localStorage;}catch{return null;}};
export const gameMasterAudio=createGameMasterMixer({storage:localStorageSafe()});
export const registerGameAudioContext=context=>gameMasterAudio.register(context);
export const gameAudioDestination=context=>gameMasterAudio.destination(context);
export const setGameMediaVolume=(media,base)=>gameMasterAudio.mediaVolume(media,base);
