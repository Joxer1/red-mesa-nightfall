import {gameAudioDestination} from './game-master-audio.mjs?v=1';
// Local MP3 sprites made from the game's own SFX. Each marker names the
// original recording and gives its start and duration in seconds.
export const actions={
  "checkout_scanner.wav":[0.06, 0.08],
  "metal_button_01.ogg":[0.2, 0.40281],
  "metal_button_02.ogg":[0.66281, 0.23709],
  "paper_01.ogg":[0.95991, 0.42097],
  "paper_02.ogg":[1.44087, 0.54781],
  "paper_03.ogg":[2.04869, 0.54181],
  "run_gravel_01.wav":[2.6505, 0.42697],
  "run_gravel_02.wav":[3.13747, 0.42647],
  "run_gravel_03.wav":[3.62394, 0.42556],
  "run_gravel_04.wav":[4.1095, 0.40337],
  "run_gravel_05.wav":[4.57287, 0.42312],
  "run_gravel_06.wav":[5.056, 0.35119],
  "run_gravel_07.wav":[5.46719, 0.38612],
  "run_gravel_08.wav":[5.91331, 0.40397],
  "run_gravel_09.wav":[6.37728, 0.41513],
  "run_gravel_10.wav":[6.85241, 0.40878],
  "slide_start_01.ogg":[7.32119, 1.55688],
  "slide_start_02.ogg":[8.93806, 1.55688],
  "slide_stop.ogg":[10.55494, 0.94831],
  "switch_01.ogg":[11.56325, 0.13037],
  "switch_02.ogg":[11.75362, 0.23184],
  "ui_click_01.ogg":[12.04547, 0.08263],
  "ui_click_02.ogg":[12.18809, 0.05281],
  "ui_click_03.ogg":[12.30091, 0.08325],
  "walk_concrete_01.ogg":[12.44416, 0.10303],
  "walk_concrete_02.ogg":[12.60719, 0.10475],
  "walk_concrete_03.ogg":[12.77194, 0.10991],
  "walk_concrete_04.ogg":[12.94184, 0.10762],
  "walk_concrete_05.ogg":[13.10947, 0.11147],
  "bookOpen.ogg":[13.28094, 0.15106],
  "bookPlace1.ogg":[13.492, 0.23753],
  "bookPlace2.ogg":[13.78953, 0.26744],
  "cloth1.ogg":[14.11697, 0.57459],
  "doorClose_1.ogg":[14.75156, 0.46819],
  "doorClose_2.ogg":[15.27975, 0.5575],
  "doorOpen_1.ogg":[15.89725, 0.91259],
  "doorOpen_2.ogg":[16.86984, 1.37959],
  "handleCoins.ogg":[18.30944, 0.742],
  "handleCoins2.ogg":[19.11144, 0.33059],
  "metalLatch.ogg":[19.50203, 0.20894]
};
export const incidents={
  "emergency-driver-f.ogg":[0.06, 1.80097],
  "emergency-driver-m.ogg":[1.92097, 1.73078],
  "emergency-medic.ogg":[3.71175, 2.93575],
  "emergency-pop.ogg":[6.7075, 0.17478],
  "emergency-siren.ogg":[6.94228, 4.8],
  "road-driver-rant.ogg":[11.80228, 1.55309],
  "roadside-comic-burst.ogg":[13.41537, 0.84556],
  "roadside-comic-pop.ogg":[14.32094, 0.21878],
  "roadside-comic-swish.ogg":[14.59972, 0.39934],
  "yapma-feneri-indir.ogg":[15.05906, 1.71509],
  "escape-f.ogg":[16.83416, 3.27562],
  "escape-m.ogg":[20.16978, 2.98494],
  "impact.ogg":[23.21472, 0.52475],
  "rage-f.ogg":[23.79947, 3.11875],
  "rage-m.ogg":[26.97822, 3.02488],
  "skid.ogg":[30.06309, 1.6]
};

const caches=new WeakMap();
const bankName=file=>Object.hasOwn(actions,file)?'actions':Object.hasOwn(incidents,file)?'incidents':null;
export function warmEffects(ctx,bank='actions'){
  if(!ctx||ctx.state==='closed'||typeof fetch!=='function'||!['actions','incidents'].includes(bank))return Promise.resolve(null);
  let cache=caches.get(ctx);
  if(!cache)caches.set(ctx,cache={});
  const old=cache[bank];
  if(old&&(!old.failed||Date.now()-old.failed<4000))return old.ready;
  const slot=cache[bank]={};
  slot.ready=Promise.resolve().then(async()=>{
    const path=new URL('./assets/station-scenery/'+bank+'-sfx.mp3?v=1',import.meta.url);
    const response=await fetch(path,{signal:globalThis.AbortSignal?.timeout?.(10000)});
    if(!response.ok)throw Error('sound bank unavailable');
    const bytes=await response.arrayBuffer();
    // Callback-only WebKit and promise-based decoders both settle once.
    const buffer=await new Promise((resolve,reject)=>{
      const task=ctx.decodeAudioData(bytes,resolve,reject);
      task?.then?.(resolve,reject);
    });
    slot.buffer=buffer;return buffer;
  }).catch(()=>{slot.failed=Date.now();return null;});
  return slot.ready;
}
export function playEffect(ctx,file,level,{rate=1,pan=0,active}={}){
  const bank=bankName(file),buffer=caches.get(ctx)?.[bank]?.buffer;
  if(!buffer||ctx.state!=='running'||globalThis.document?.hidden||!(level>0))return null;
  const [at,length]=(bank==='actions'?actions:incidents)[file];
  if(buffer.duration<at+length-.035)return null;
  let src,gain,stereo;
  const clean=()=>{active?.delete(src);src?.disconnect();gain?.disconnect();stereo?.disconnect();};
  try{
    src=ctx.createBufferSource();gain=ctx.createGain();
    src.buffer=buffer;src.playbackRate.value=rate;gain.gain.value=level;
    src.connect(gain);
    if(pan&&ctx.createStereoPanner){
      stereo=ctx.createStereoPanner();stereo.pan.value=pan;gain.connect(stereo);stereo.connect(gameAudioDestination(ctx));
    }else gain.connect(gameAudioDestination(ctx));
    src.onended=clean;active?.add(src);
    src.start(0,at,length);
    return src;
  }catch{clean();return null;}
}

// Do not replay delayed interactions in a burst after a slow download.
export function queueEffect(ctx,file,level,{maxWait=400,allowed=()=>true,fallback,...options}={}){
  const bank=bankName(file);
  if(!allowed()||globalThis.document?.hidden)return;
  if(!ctx||!bank||ctx.state==='closed'){fallback?.();return;}
  if(playEffect(ctx,file,level,options))return;
  const started=performance.now();
  void warmEffects(ctx,bank).then(()=>{
    if(performance.now()-started>maxWait||globalThis.document?.hidden||!allowed())return;
    if(!playEffect(ctx,file,level,options))fallback?.();
  });
}

// Mobile browsers may suspend the output after a call, a tab change or a
// switch from the intro's audio element. Re-enter on the gesture itself.
export function createGameAudioGate({getContext,createContext,mobile,session}){
  let saved=null,last=null,primed=false,mic=false;
  function wake(gesture=false){
    if(globalThis.document?.hidden)return null;
    if(mobile&&session&&!mic){
      try{
        if(session.type==='auto'||!session.type){saved=session.type||'auto';session.type='playback';}
      }catch{}
    }
    try{
      let ctx=getContext();
      if(!ctx||ctx.state==='closed')ctx=createContext();
      if(!ctx)return null;
      if(ctx!==last){last=ctx;primed=false;}
      const resume=ctx.state==='suspended'||ctx.state==='interrupted';
      if(resume)ctx.resume()?.catch?.(()=>{});
      if(gesture&&mobile&&(!primed||resume)){
        const source=ctx.createBufferSource();
        source.buffer=ctx.createBuffer(1,1,ctx.sampleRate);
        source.connect(gameAudioDestination(ctx));source.onended=()=>source.disconnect();
        source.start(0);primed=true;
      }
      return ctx;
    }catch{return null;}
  }
  function release(){
    if(saved!==null){
      try{if(session.type==='playback')session.type=saved;}catch{}
      saved=null;
    }
    primed=false;
  }
  function setMic(enabled){
    mic=enabled;
    if(enabled)release();
    else if(getContext())wake();
  }
  return {wake,release,setMic};
}
