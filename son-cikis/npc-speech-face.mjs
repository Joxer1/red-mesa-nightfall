import {createCampFacialActing} from './camp-facial-acting.mjs?v=room-face1';
import {ROOM_AVATAR_FACE_PROFILES} from './room-avatar-face-profiles.mjs?v=1';

const clamp=n=>Math.max(0,Math.min(1,n));
export function npcPcmLevel(buffer,position){
  if(!buffer||!Number.isFinite(position)||position<0||position>=buffer.duration)return 0;
  const rate=buffer.sampleRate;
  if(!Number.isFinite(rate)||rate<=0)return 0;
  const stride=Math.max(1,Math.floor(rate/8000));
  const start=Math.max(0,Math.floor((position-.019)*rate));
  let power=0,count=0;
  // One 27ms window, sampled at no more than ~10 kHz, from the actual clip.
  for(let ch=0;ch<Math.min(2,buffer.numberOfChannels);ch++){
    const data=buffer.getChannelData(ch);
    const end=Math.min(data.length,Math.floor((position+.008)*rate));
    for(let i=start;i<end;i+=stride){power+=data[i]*data[i];count++;}
  }
  return count?Math.pow(clamp((Math.sqrt(power/count)-.012)/.145),.66):0;
}
export function recordedNpcSpeechFrame({buffer,ctx,start,offset=0,clipAt=0,duration=buffer?.duration??0,text='',anger=0,action='rest'}={}){
  if(ctx?.state!=='running'||!Number.isFinite(ctx.currentTime)||!Number.isFinite(start)||ctx.currentTime<start)return null;
  const at=ctx.currentTime-start+offset;
  if(at<0||at>=duration)return null;
  return {time:ctx.currentTime,lineElapsed:at,lineDuration:duration,lineText:text,speaking:true,strictSpeech:true,
    speechLevel:npcPcmLevel(buffer,clipAt+at),expressiveSpeech:true,anger,action};
}
export function createNpcSpeechFace(THREE,controller=createCampFacialActing(THREE,{profiles:ROOM_AVATAR_FACE_PROFILES})){
  let target=null,next=-Infinity;
  function reset(){
    if(target){if(typeof target==='function')target(null);else controller.dispose(target);}
    target=null;next=-Infinity;
  }
  function pose(sample,now){
    const actor=sample?.actor;
    const usable=actor&&(typeof actor==='function'||(actor.visible&&actor.parent));
    if(!usable){reset();return false;}
    if(actor!==target){reset();target=actor;}
    if(now<next)return false;
    next=now+1000/30;
    if(typeof actor==='function')return actor(sample.frame);
    return controller.apply(actor,sample.frame);
  }
  return {pose,reset};
}
