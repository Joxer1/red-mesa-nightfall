import {gameAudioDestination} from './game-master-audio.mjs?v=1';
import {CAMP_DOUSE_WATER_AT,CAMP_DOUSE_HISS_AT} from './camp-douse.mjs?v=1';
// Small original diegetic sounds. Units are seconds on the same room clock
// as the actor; each client plays at most once and applies its own distance.
export function campFoleyCues(phase,frame){
  // A distant observer may see only the scenery and the hare. The host
  // still advances the same phase, but no actor poses exist on that client.
  if(phase.activity!=='chase'&&!frame?.actors?.[0])return [];
  switch(phase.activity){
    case 'trip':return [{id:'shoe-rock',at:phase.duration*.39,actor:0},{id:'catch-step',at:phase.duration*.59,actor:0}];
    case 'gather':case 'search':return phase.found?[{id:'object-grip',at:1.34,actor:0}]:[];
    case 'bank-fire':return [{id:'water',at:CAMP_DOUSE_WATER_AT,actor:0},{id:'steam',at:CAMP_DOUSE_HISS_AT,actor:0}];
    case 'light':return [{id:'wood-down',at:2.46,actor:0},{id:'kindle',at:2.92,actor:0}];
    case 'chase':return [.47,.75,1.11,1.49,1.91,2.32].map((at,i)=>({id:'hare:'+i,at,hare:true}));
    case 'survey':return frame.actors[0].lamp?[{id:'click',at:.19,actor:0}]:[];
    default:return [];
  }
}
export function makeCampFoleySample(key,sampleRate){
  const id=key.split(':')[0];
  const d=({hare:.10,'shoe-rock':.17,'catch-step':.16,'object-grip':.12,'wood-down':.14,kindle:.33,click:.056,water:.95,steam:1.04})[id]??.1;
  const out=new Float32Array(Math.round(d*sampleRate));let seed=71994,lp=0;
  for(let i=0;i<out.length;i++){
    const t=i/sampleRate,u=t/d;
    seed=(Math.imul(seed,1664525)+1013904223)|0;
    const white=seed/2147483648;lp+=(white-lp)*.26;
    const grit=(white-lp*.78),env=Math.min(1,t/.006)*(1-u)**2.6;
    switch(id){
      case 'hare':out[i]=(.18*grit+.11*lp)*env;break;
      case 'click':out[i]=(.22*Math.sin(t*2*Math.PI*1180)+.32*grit)*env;break;
      case 'water':out[i]=(.3*lp+.09*grit)*Math.min(1,t/.055)*(1-u)**.48*(.58+.42*Math.sin(t*69.5+Math.sin(t*29))**2);break;
      case 'steam':out[i]=(.19*grit-.048*lp)*Math.min(1,t/.025)*(1-u)**1.5;break;
      case 'kindle':out[i]=(.35*grit*Math.pow(Math.max(0,Math.sin(30*t+4*Math.sin(44*t))),3)+.08*lp)*env;break;
      default:out[i]=(.23*lp+.16*grit+.23*Math.sin(t*2*Math.PI*(id==='wood-down'?103:68))*Math.exp(-25*t))*env;
    }
  }
  return out;
}
export function createCampFoley({getAudio,viewYaw}={}){
  let ctx=null;
  const buffers=new Map(),seen=new Set();
  return {
    cue(key,token,source,listener){
      if(!source||!listener||seen.has(token))return false;
      seen.add(token);if(seen.size>160)seen.delete(seen.values().next().value);
      const dx=source.x-listener.x,dz=source.z-listener.z,distance=Math.hypot(dx,dz);
      if(distance>=12)return false;
      const audio=getAudio?.();if(audio?.state!=='running')return false;
      try{
        if(ctx!==audio){ctx=audio;buffers.clear();}
        const type=key.split(':')[0];
        let clip=buffers.get(type);
        if(!clip){
          const samples=makeCampFoleySample(key,audio.sampleRate);
          clip=audio.createBuffer(1,samples.length,audio.sampleRate);clip.getChannelData(0).set(samples);buffers.set(type,clip);
        }
        const voice=audio.createBufferSource(),level=audio.createGain();voice.buffer=clip;
        level.gain.value=(type==='hare'?.12:.23)*(1-distance/12)**1.6;
        const pan=audio.createStereoPanner?.(),yaw=Number(viewYaw?.())||0;
        voice.connect(level);
        if(pan){pan.pan.value=Math.max(-.70,Math.min(.70,(Math.cos(yaw)*dx-Math.sin(yaw)*dz)/8));level.connect(pan);pan.connect(gameAudioDestination(audio));}
        else level.connect(gameAudioDestination(audio));
        voice.onended=()=>{voice.disconnect();level.disconnect();pan?.disconnect();};
        voice.start();return true;
      }catch{return false;}
    },
    reset(){seen.clear();}
  };
}
