const clamp=x=>Math.max(0,Math.min(1,x));
const beat=(t,a,b)=>{const n=clamp((t-a)/(b-a));return n*n*(3-2*n);};
export const RED_CAR_HORN_CONTACT=118,RED_CAR_HORN_RELEASE=465,RED_CAR_HORN_END=630;
export function redCarHornFrame(age){
  if(!Number.isFinite(age)||age<0||age>=RED_CAR_HORN_END)return {reach:0,press:0,gain:0};
  const reach=beat(age,0,RED_CAR_HORN_CONTACT)*(1-beat(age,RED_CAR_HORN_RELEASE,RED_CAR_HORN_END));
  const press=beat(age,RED_CAR_HORN_CONTACT-16,RED_CAR_HORN_CONTACT+15)*(1-beat(age,RED_CAR_HORN_RELEASE-24,RED_CAR_HORN_RELEASE+8));
  return {reach,press,gain:age>=RED_CAR_HORN_CONTACT&&age<RED_CAR_HORN_RELEASE?1:0};
}
export function createRedCarHornCue(){
  let id=0,started=-Infinity,played=false;
  return (event,now,driver)=>{
    if(event?.id>id){
      id=event.id;started=now-(Number.isFinite(event.age)?Math.min(550,Math.max(0,event.age)):0);played=false;
    }
    const age=now-started,frame=redCarHornFrame(age);
    const sound=!played&&driver&&frame.gain>0;
    if(sound||age>=RED_CAR_HORN_RELEASE)played=true;
    return {...frame,sound,age};
  };
}
// The same host-clock boarding fraction drives the leaf and its sounds.
// Never replay cues from stale/repeated snapshots or for late observers.
export function createRedCarDoorCues(){
  const slots=Array(4).fill(null);
  return (frames,emit)=>{
    for(let i=0;i<4;i++){
      const f=frames[i];
      if(!f?.cueActor)continue;
      let old=slots[i];
      if(old&&f.cueId<old.id)continue;
      if(old?.actor!==f.cueActor||old.id!==f.cueId||old.exit!==Boolean(f.exit))
        old=slots[i]={actor:f.cueActor,id:f.cueId,exit:Boolean(f.exit),flags:0};
      const marks=f.exit?[.106,.866]:[.162,.930];
      for(let j=0;j<2;j++){
        const bit=1<<j,mark=marks[j];
        if(f.t<mark||(old.flags&bit))continue;
        old.flags|=bit;
        if(f.t<mark+.105)emit(i,j?'close':'open');
      }
    }
  };
}
export function redCarDoorSoundFrame(source,listener,yaw=0){
  if(!source||!listener)return {gain:0,pan:0};
  const dx=source.x-listener.x,dz=source.z-listener.z,d=Math.hypot(dx,dz);
  if(!Number.isFinite(d)||d>=28)return {gain:0,pan:0};
  return {gain:.47*(1-(d/28)**2)/(1+(d/5.5)**1.6),
    pan:Math.max(-1,Math.min(1,(dx*Math.cos(yaw)-dz*Math.sin(yaw))/Math.max(2,d)))};
}
const samples=new WeakMap();
export function createRedCarDoorAudio(getContext,getListener,getYaw){
  function warm(){
    const ac=getContext();
    if(!ac||samples.has(ac))return;
    const buffers={};samples.set(ac,buffers);
    for(const [kind,url] of [['open',new URL('../sfx/kenney-rpg-audio/doorOpen_2.ogg',import.meta.url)],
      ['close',new URL('../sfx/kenney-rpg-audio/doorClose_2.ogg',import.meta.url)]]){
      fetch(url).then(r=>{if(!r.ok)throw Error(r.status);return r.arrayBuffer();})
        .then(raw=>ac.decodeAudioData(raw)).then(buf=>{buffers[kind]=buf;}).catch(()=>{});
    }
  }
  function play(kind,point){
    const ac=getContext();
    if(!ac||ac.state!=='running')return;
    const {gain,pan}=redCarDoorSoundFrame(point,getListener(),getYaw());
    if(gain<=.001)return;
    warm();
    const now=ac.currentTime,volume=ac.createGain(),stereo=ac.createStereoPanner?.();
    const clip=samples.get(ac)?.[kind];
    volume.connect(stereo||ac.destination);
    if(stereo){stereo.pan.value=pan;stereo.connect(ac.destination);}
    const disconnect=source=>{source.disconnect();volume.disconnect();stereo?.disconnect();};
    if(clip){
      const source=ac.createBufferSource();
      source.buffer=clip;source.playbackRate.value=kind==='close'?.85:.91;
      volume.gain.value=gain;source.connect(volume);
      source.onended=()=>disconnect(source);source.start();return;
    }
    // A short mechanical click keeps the first interaction audible even
    // before decoding (or on a build missing optional downloaded assets).
    const close=kind==='close',osc=ac.createOscillator();
    osc.type='triangle';
    osc.frequency.setValueAtTime(close?165:425,now);
    osc.frequency.exponentialRampToValueAtTime(close?71:151,now+.070);
    volume.gain.setValueAtTime(gain*(close?.83:.56),now);
    volume.gain.exponentialRampToValueAtTime(.0001,now+.085);
    osc.connect(volume);osc.onended=()=>disconnect(osc);osc.start();osc.stop(now+.092);
  }
  return {play,warm};
}
