import {gameAudioDestination} from '../../game-master-audio.mjs?v=1';
import {surfaceBuffer,tireContactMix,tireSurfaceLevels} from '../../surface-audio.mjs?v=masteraudio1';
const clamp=(v,lo=0,hi=1)=>Math.max(lo,Math.min(hi,v));
const num=v=>Number.isFinite(v)?v:0;
const smooth=v=>{const t=clamp(v);return t*t*(3-2*t);};
export const RED_CAR_SOUND_RANGE=42;
const soundProfiles=Object.freeze({
  'station-sedan':Object.freeze({idle:1,drive:1,ignition:1,rumble:1,roar:1,tone:22000}),
  'rally-hatch':Object.freeze({idle:1.31,drive:1.37,ignition:1.21,rumble:.80,roar:1.22,tone:7600}),
  'utility-pickup':Object.freeze({idle:.66,drive:.75,ignition:.77,rumble:1.34,roar:.84,tone:1650}),
  'desert-suv':Object.freeze({idle:.85,drive:.93,ignition:.90,rumble:1.08,roar:1.05,tone:3020}),
});
export function redCarAudioProfile(id){
  return typeof id==='string'&&Object.hasOwn(soundProfiles,id)?soundProfiles[id]:soundProfiles['station-sedan'];
}
export function redCarSoundFrame(state,source,listener,yaw=0){
  if(!source||!listener||![source.x,source.z,listener.x,listener.z].every(Number.isFinite))
    return {gain:0,pan:0,idle:0,drive:0,skid:0,idleRate:1,driveRate:1,tone:22000,ignitionRate:1};
  const dx=source.x-listener.x,dz=source.z-listener.z,d=Math.hypot(dx,dz),speed=Math.abs(num(state.speed));
  const character=redCarAudioProfile(state.vehicleId);
  const load=clamp(num(state.engineLoad)),brake=clamp(num(state.braking)),steer=clamp(Math.abs(num(state.steering)));
  const gear=/^D[1-4]$/.test(state.gear)?Number(state.gear[1]):1;
  const speedRev=clamp(speed/([0,8,13,18,24][gear]));
  const rev=clamp(speedRev*.76+load*.32);
  const mix=smooth(.08+rev*.80+load*.22);
  const shiftDip=state.shift&&state.shift.age>.17&&state.shift.age<.62?.77:1;
  const skid=Math.max(smooth((speed-4.5)/8)*smooth((brake-.48)/.48),.72*smooth((speed-8)/8)*smooth((steer-.43)/.51));
  return {
    gain:(1-smooth((d-3)/(RED_CAR_SOUND_RANGE-3)))/(1+d*.095),
    pan:clamp((dx*Math.cos(num(yaw))-dz*Math.sin(num(yaw)))/Math.max(4,d),-1,1)*.80,
    idle:state.engineOn?.24*(1-mix)*shiftDip*character.rumble:0,
    drive:state.engineOn?(.12+load*.19)*mix*shiftDip*character.roar:0,
    skid:.24*skid,
    idleRate:(.82+rev*.66)*character.idle,driveRate:(.71+rev*.72)*character.drive,
    tone:character.tone,ignitionRate:character.ignition
  };
}

const fileNames=['idle','drive','skid','start','stop','gear'];
const samplesByContext=new WeakMap();
export function createRedCarSound({getContext,getListener,getYaw=()=>0,surfaceAt}){
  let context,master,pan,engineTone,buffers,loops={},shots=new Set(),lastCue=0,lastGear='N',lastShift=0,elapsed=0,ignitionUntil=0,pending=[];
  function quiet(){
    for(const entry of [...Object.values(loops),...shots]){
      try{entry.source.stop();}catch{}
      entry.source.disconnect();entry.volume.disconnect();
    }
    loops={};shots.clear();
  }
  function init(next){
    quiet();master?.disconnect();pan?.disconnect();engineTone?.disconnect();
    context=next;master=pan=buffers=engineTone=null;
    if(!context)return;
    master=context.createGain();master.gain.value=0;
    engineTone=context.createBiquadFilter?.();
    if(engineTone){engineTone.type='lowpass';engineTone.frequency.value=22000;engineTone.Q.value=.48;engineTone.connect(master);}
    pan=context.createStereoPanner?.();
    if(pan){master.connect(pan);pan.connect(gameAudioDestination(context));}
    else master.connect(gameAudioDestination(context));
  }
  function warm(){
    if(buffers)return;
    const cached=samplesByContext.get(context);
    if(cached){buffers=cached;return;}
    const requested=context,destination={};
    samplesByContext.set(context,destination);buffers=destination;
    for(const name of fileNames){
      fetch(new URL('./red-car-audio/'+name+'.mp3',import.meta.url))
        .then(r=>{if(!r.ok)throw Error(r.status);return r.arrayBuffer();})
        .then(raw=>requested.decodeAudioData(raw)).then(buffer=>{destination[name]=buffer;}).catch(()=>{});
    }
  }
  function create(name,gain,rate,repeat){
    const [mode,kind]=name.split(':');
    const authored=mode==='skid'&&kind==='asphalt'?buffers?.skid:buffers?.[name];
    const buffer=authored||(kind?surfaceBuffer(context,kind,mode):null);
    if(!buffer)return null;
    const source=context.createBufferSource(),volume=context.createGain();
    source.buffer=buffer;source.loop=repeat;
    volume.gain.value=repeat?0:gain;source.playbackRate.value=rate;
    source.connect(volume);volume.connect(kind||name==='gear'?master:engineTone??master);
    const entry={name,source,volume};
    source.onended=()=>{source.disconnect();volume.disconnect();shots.delete(entry);};
    source.start();
    return entry;
  }
  function loop(name,gain,rate,now){
    const entry=loops[name]||(gain>.007&&(loops[name]=create(name,gain,rate,true)));
    if(!entry)return;
    entry.volume.gain.setTargetAtTime(gain,now,gain?.09:.055);
    entry.source.playbackRate.setTargetAtTime(rate,now,.12);
    if(gain>.001){entry.deadline=0;return;}
    if(!entry.deadline)entry.deadline=elapsed+.24;
    if(elapsed>=entry.deadline){entry.source.stop();delete loops[name];}
  }
  return {update(dt,state,location,ready=true,occupied=false){
    elapsed+=clamp(num(dt),0,.15);
    const frame=redCarSoundFrame(state,location,getListener(),getYaw());
    const next=getContext();
    if(next!==context)init(next);
    const close=ready&&frame.gain>.0003&&!globalThis.document?.hidden;
    const cue=num(state.engineCue),shift=num(state.shiftSerial);
    if(cue!==lastCue){
      lastCue=cue;
      pending=pending.filter(event=>event.name==='gear');
      ignitionUntil=0;
      if(!state.engineOn&&context)for(const entry of shots){
        if(entry.name!=='start')continue;
        entry.volume.gain.setTargetAtTime(0,context.currentTime,.028);
        try{entry.source.stop(context.currentTime+.10);}catch{}
      }
      if(close&&cue>0&&state.engineCueLeft>0){
        const name=state.engineOn?'start':'stop';
        pending.push({name,id:cue,until:elapsed+.72});
        if(state.engineOn)ignitionUntil=elapsed+.87;
      }
    }
    if(state.gear!==lastGear){
      if(close&&state.engineOn&&state.gear!=='N'&&shift>lastShift)
        pending.push({name:'gear',id:shift,until:elapsed+.32});
      lastGear=state.gear;lastShift=shift;
    }
    pending=pending.filter(e=>e.until>=elapsed);
    if(!close){quiet();pending=[];return;}
    if(!context||context.state!=='running')return;
    const now=context.currentTime;
    master.gain.setTargetAtTime(frame.gain,now,.045);
    pan?.pan.setTargetAtTime(frame.pan,now,.06);
    engineTone?.frequency.setTargetAtTime(frame.tone,now,.11);
    if(occupied||state.engineOn||pending.length||frame.skid>.01)warm();
    pending=pending.filter(e=>{
      if(!buffers?.[e.name])return true;
      const level=e.name==='gear'?.30:e.name==='start'?.58:.52;
      const rate=(.96+(e.id%7)*.013)*(e.name==='gear'?1:frame.ignitionRate);
      const entry=create(e.name,level,rate,false);
      if(entry)shots.add(entry);
      return false;
    });
    const run=elapsed>=ignitionUntil?1:.27;
    loop('idle',frame.idle*run,frame.idleRate,now);
    loop('drive',frame.drive*run,frame.driveRate,now);
    // Use the interpolated vehicle origin, not the driver/listener position:
    // an outside spectator hears rolling and slides follow the moving car.
    const speed=Math.abs(num(state.speed)),disabled=Boolean(state.recoveryBusy||Math.abs(num(state.roll))>.16);
    const levels=tireSurfaceLevels({speed,skid:frame.skid,disabled},
      speed>.27&&!disabled?tireContactMix(location,surfaceAt):{});
    for(const [kind,mix] of Object.entries(levels)){
      loop('roll:'+kind,mix.roll,mix.rate,now);
      loop('skid:'+kind,mix.skid,mix.rate,now);
    }
    for(const key of Object.keys(loops)){
      const colon=key.indexOf(':');
      if(colon>=0&&!levels[key.slice(colon+1)])loop(key,0,1,now);
    }
  }};
}
