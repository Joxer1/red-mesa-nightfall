import {createCampFacialActing} from './camp-facial-acting.mjs?v=room-face3';
import {readCameraExpression} from './camera-face-control.mjs?v=4';
import {ROOM_AVATAR_FACE_PROFILES} from './room-avatar-face-profiles.mjs?v=1';

const MAX_PEERS=3;
const STEP_MS=1000/24, FFT_SIZE=1024;
const clamp=(n,min=0,max=1)=>Math.min(max,Math.max(min,n));
const validId=id=>typeof id==='string'&&id.length>0&&id.length<=128;

// Short-lived visual envelope only. The block is reused every sample; no
// waveform is stored or sent, and no capture/storage/RTC path is added.
export function roomVoiceRms(samples){
  if(!samples?.length)return 0;
  let mean=0,power=0;
  for(const sample of samples){
    const v=Number.isFinite(sample)?sample:0;
    mean+=v;power+=v*v;
  }
  const n=samples.length;
  return Math.sqrt(Math.max(0,power/n-(mean/n)**2));
}
export function stepRoomVoiceEnvelope(state,rms,seconds){
  const dt=clamp(Number.isFinite(seconds)?seconds:0,.002,.13);
  const r=clamp(Number.isFinite(rms)?rms:0);
  // Only adapt the small quiet floor. Don't train it upward on a speaker.
  const before=Number.isFinite(state.floor)?state.floor:.0028;
  const floor=r<.009?before+(r-before)*(1-Math.exp(-dt*3)):before;
  const gate=clamp(floor*2.25+.0042,.0065,.023);
  const threshold=state.active?gate*.72:gate;
  const wanted=Math.pow(clamp((r-threshold)/.114),.58);
  let level=clamp(state.level||0);
  level+=(wanted-level)*(1-Math.exp(-dt*(wanted>level?24:13)));
  if(wanted===0&&level<.024)level=0;
  return {floor,level,active:level>(state.active?.058:.079)};
}
const canHear=stream=>(stream?.getAudioTracks?.()||[]).some(t=>t.enabled!==false&&t.readyState!=='ended'&&!t.muted);
const detachNode=node=>{try{node?.disconnect();}catch{}};
function detach(entry){
  detachNode(entry.source);detachNode(entry.analyser);detachNode(entry.zero);
  entry.source=entry.analyser=entry.zero=entry.context=null;
  entry.wave?.fill(0);entry.wave=null;entry.state={};entry.next=0;entry.last=0;
}
export function createRoomVoiceMeters(getAudio=()=>null){
  const players=new Map();
  let muted=false;
  function voiceStream(id,stream,{local=false}={}){
    if(!validId(id))return false;
    const previous=players.get(id);
    if(stream&&previous?.stream===stream)return true;
    if(previous){detach(previous);players.delete(id);}
    if(!stream)return true;
    const count=[...players.values()].filter(entry=>entry.local===Boolean(local)).length;
    if(count>=(local?1:MAX_PEERS)||!stream.getAudioTracks?.().length)return false;
    players.set(id,{stream,local:Boolean(local),context:null,next:0,last:0,retry:0,state:{}});
    return true;
  }
  function setMuted(on){
    const value=Boolean(on);
    if(muted===value)return;
    muted=value;
    if(muted)for(const entry of players.values())if(!entry.local)detach(entry);
  }
  function read(id,now){
    const entry=players.get(id);
    if(!entry||(muted&&!entry.local)||!Number.isFinite(now))return 0;
    const context=getAudio?.();
    if(!context||context.state!=='running'||!canHear(entry.stream)){
      entry.state={};entry.next=0;entry.last=0;return 0;
    }
    if(entry.context===context&&!entry.analyser&&now<entry.retry)return 0;
    if(entry.context!==context||!entry.analyser){
      detach(entry);
      try{
        entry.context=context;
        entry.source=context.createMediaStreamSource(entry.stream);
        entry.analyser=context.createAnalyser();
        entry.zero=context.createGain();
        entry.zero.gain.value=0;
        entry.analyser.fftSize=FFT_SIZE;
        entry.wave=new Float32Array(entry.analyser.fftSize);
        // The browser's original audio element still handles playback.
        // A silent pull makes the analyser work across real browsers
        // without echoing a second copy of any participant's voice.
        entry.source.connect(entry.analyser);
        entry.analyser.connect(entry.zero);
        entry.zero.connect(context.destination);
      }catch{
        detach(entry);entry.retry=now+1000;entry.context=context;return 0;
      }
    }
    if(now<entry.next)return entry.state.active?entry.state.level:0;
    const dt=entry.last?(now-entry.last)/1000:STEP_MS/1000;
    entry.next=now+STEP_MS;entry.last=now;
    try{
      entry.analyser.getFloatTimeDomainData(entry.wave);
      entry.state=stepRoomVoiceEnvelope(entry.state,roomVoiceRms(entry.wave),dt);
    }catch{entry.state={};}
    finally{entry.wave.fill(0);}
    return entry.state.active?entry.state.level:0;
  }
  function reset(){for(const entry of players.values())detach(entry);players.clear();muted=false;}
  return {voiceStream,setMuted,read,reset};
}
// Apply a visual-only head/neck pose after the normal animation mixer.
 // The caller restores the sampled mixer pose before each frame.
 // Cached target quaternions/Euler avoid adding per-frame allocations.
export function applyAvatarHeadLook(THREE,rig,look,blend){
  if(!rig?.head)return false;
  const yaw=clamp(look?.yaw||0,-74*Math.PI/180,74*Math.PI/180),pitch=-clamp(look?.pitch||0,-54*Math.PI/180,54*Math.PI/180),roll=clamp(look?.roll||0,-.70,.70);
  const alpha=clamp(blend);
  rig.visualHeadEuler??=new THREE.Euler(0,0,0,'YXZ');
  rig.visualHeadTarget??=new THREE.Quaternion();
  function pose(bone,key,share){
    if(!bone)return;
    const offset=rig[key]??=new THREE.Quaternion();
    rig.visualHeadEuler.set(pitch*share,yaw*share,roll*share,'YXZ');
    rig.visualHeadTarget.setFromEuler(rig.visualHeadEuler);
    offset.slerp(rig.visualHeadTarget,alpha);
    bone.quaternion.multiply(offset);
  }
  pose(rig.neck,'neckLookOffset',.30);
  pose(rig.head,'headLookOffset',rig.neck?.parent ? .70 : 1);
  return true;
}
const speakerRole=id=>{let h=0;for(let i=0;i<id.length;i++)h=(31*h+id.charCodeAt(i))|0;return (h>>>0)%731;};
export function createRoomAvatarVoice({THREE,getAudio,getDistance,faceController}={}){
  const meters=createRoomVoiceMeters(getAudio);
  const renderer=faceController??createCampFacialActing(THREE,{profiles:ROOM_AVATAR_FACE_PROFILES});
  const visuals=new WeakMap();
  // cameraPacket is the optional bounded expression integers from the peer state.
  // All raw face/camera data stays in the participant's browser.
  function pose(id,avatar,now,cameraPacket=null){
    if(!avatar?.visible||!validId(id)||!Number.isFinite(now))return false;
    const distance=getDistance?.(avatar);
    const shouldRead=!Number.isFinite(distance)||distance<=26;
    const level=shouldRead?meters.read(id,now):0;
    const cameraFace=shouldRead?readCameraExpression(cameraPacket):null;
    let detail=visuals.get(avatar);
    if(!detail){
      // Unvoiced/uncaptured participants keep original meshes. A tracked
      // face allocates geometry on demand using the same voice renderer.
      if(level<=0&&!cameraFace)return false;
      detail={now:-Infinity,on:false,role:speakerRole(id),face:null,weight:0};visuals.set(avatar,detail);
    }
    if(!shouldRead){ // Do not continuously pose distant players.
      if(!detail.on&&detail.weight===0)return false;
      detail.on=false;detail.face=null;detail.weight=0;
      renderer.dispose(avatar);visuals.delete(avatar);return false;
    }
    if(level<=0&&!cameraFace&&!detail.on&&detail.weight===0)return false;
    const visualStep=cameraFace||detail.weight>0?1000/30:STEP_MS;
    if(now-detail.now<visualStep-.35&&(level>0||cameraFace||detail.weight>0))return false;
    const dt=Number.isFinite(detail.now)?clamp((now-detail.now)/1000,.002,.3):STEP_MS/1000;
    detail.now=now;detail.on=level>0;
    if(cameraFace){
      detail.face=cameraFace;
      detail.weight=1-(1-detail.weight)*Math.exp(-dt*17);
    }else{
      detail.weight*=Math.exp(-dt*10);
      if(detail.weight<.025){detail.weight=0;detail.face=null;}
    }
    const time=now/1000+detail.role*1.731;
    const applied=renderer.apply(avatar,{time,role:detail.role%2,liveSpeech:true,speaking:detail.on,speechLevel:level,
      ...(detail.face&&detail.weight>0?{cameraFace:{...detail.face,weight:detail.weight}}:{})});
    return applied;
  }
  function dispose(avatar){
    if(!avatar)return;
    if(visuals.has(avatar)){renderer.dispose(avatar);visuals.delete(avatar);}
  }
  return {pose,dispose,voiceStream:meters.voiceStream,setMuted:meters.setMuted,reset:meters.reset};
}
