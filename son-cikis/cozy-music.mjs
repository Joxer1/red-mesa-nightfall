import {gameAudioDestination} from './game-master-audio.mjs?v=1';
// Original acoustic-style score mixed independently from gameplay and voice.
const PREF='son-cikis.music-level.v1';
const DEFAULT_LEVEL=28;
const URL_SCORE=new URL('./assets/station-scenery/cozy-score.mp3?v=aksamustu1',import.meta.url);
const clampLevel=value=>Number.isFinite(value)?Math.max(0,Math.min(100,Math.round(value))):DEFAULT_LEVEL;
export function gameMusicGain(level,dialogue=false){
  return .48*(clampLevel(level)/100)**1.2*(dialogue ? .13 : 1);
}

export function createGameMusic({getAudio,storage,load=async ctx=>{
  const response=await fetch(URL_SCORE,{signal:AbortSignal.timeout(15000)});
  if(!response.ok)throw Error('Music unavailable');
  return ctx.decodeAudioData(await response.arrayBuffer());
}}={}){
  let pref=DEFAULT_LEVEL,buffer=null,loading=false,failedUntil=0,nextTick=0;
  let voice=null,offset=0;
  try{
    const raw=storage?.getItem(PREF);
    if(raw!==null&&raw!==undefined&&String(raw).trim()!=='')pref=clampLevel(Number(raw));
  }catch{}
  function stop(){
    if(!voice)return;
    const {source,gain,ctx,started}=voice;
    voice=null;offset=(offset+Math.max(0,ctx.currentTime-started))%buffer.duration;
    try{source.stop();source.disconnect();gain.disconnect();}catch{}
  }
  function setLevel(raw){
    pref=clampLevel(raw);nextTick=0;
    try{storage?.setItem(PREF,String(pref));}catch{}
    return pref;
  }
  function tick(now,{playing=false,dialogue=false,hidden=false}={}){
    // Background tabs must release the audio immediately, even when their
    // animation frame loop stops. Muting remains smooth in the active tab.
    if(hidden){stop();nextTick=0;return;}
    if(now<nextTick)return;
    nextTick=now+100;
    const target=playing?gameMusicGain(pref,dialogue):0;
    if(!voice&&!target)return;
    const ctx=getAudio?.();
    if(ctx?.state!=='running'){stop();return;}
    if(!buffer){
      if(!loading&&now>=failedUntil){
        loading=true;
        Promise.resolve().then(()=>load(ctx)).then(result=>{
          if(!Number.isFinite(result?.duration)||result.duration<=0)throw Error('Empty music');
          buffer=result;nextTick=0;
        }).catch(()=>{failedUntil=now+45000;}).finally(()=>{loading=false;});
      }
      return;
    }
    if(voice&&ctx!==voice.ctx)stop();
    if(!voice&&target){
      try{
        const source=ctx.createBufferSource(),gain=ctx.createGain();
        source.buffer=buffer;source.loop=true;
        gain.gain.value=0;source.connect(gain);gain.connect(gameAudioDestination(ctx));
        source.start(0,offset);
        voice={source,gain,ctx,started:ctx.currentTime,target:-1,silentAt:null};
      }catch{return;}
    }
    if(!voice)return;
    if(target!==voice.target){
      const param=voice.gain.gain,t=ctx.currentTime;
      const timeConstant=target < voice.target ? .12 : .47;
      if(param.cancelAndHoldAtTime)param.cancelAndHoldAtTime(t);
      else {
        const current=param.value;
        param.cancelScheduledValues(t);param.setValueAtTime(current,t);
      }
      param.setTargetAtTime(target,t,timeConstant);
      voice.target=target;voice.silentAt=target===0?now:null;
    }
    if(voice.silentAt!==null&&now-voice.silentAt>950)stop();
  }
  return {tick,setLevel,level:()=>pref,stop};
}
