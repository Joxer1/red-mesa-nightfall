import {STATION_SPEECH_HZ,STATION_SPEECH_CURVES} from './station-speech-curves.mjs?v=road3';

import {COMIC_DRIVER_CLIPS} from './comic-driver-clips.mjs?v=1';

function sampleLevel(curve,t){
  if(!curve||!Number.isFinite(t)||t<0||t>=curve[0])return 0;
  const p=t*STATION_SPEECH_HZ,i=Math.floor(p),w=p-i;
  const a=parseInt(curve[1][i]??'0',36),b=parseInt(curve[1][i+1]??'0',36);
  return (a+(b-a)*w)/35;
}

// Display clock and audio use the same selected clip, host-relative offset,
// and turn spacing. MP3 decoding/late joins do not re-start a spoken line.
export function compileFuelSpeech(lines,id,choose){
  let at=.12;
  return lines.flatMap(line=>{
    const clip=choose(line,id);
    if(!clip||!Number.isFinite(clip.duration)||clip.duration<=0)return [];
    const cue={...line,clip,at};
    at+=clip.duration+.19;
    return [cue];
  });
}
export function activeFuelSpeaker(lines,elapsed){
  const cue=lines.find(line=>elapsed>=line.at&&elapsed<line.at+line.clip.duration);
  if(!cue)return null;
  const lineElapsed=elapsed-cue.at;
  return {speaker:cue.name,time:elapsed,lineElapsed,speaking:true,lineDuration:cue.clip.duration,
    lineText:cue.clip.text,speechLevel:sampleLevel(STATION_SPEECH_CURVES[cue.clip.bank],cue.clip.at+lineElapsed),
    strictSpeech:true};
}
function driverCurve(key){
  const newClip=Object.hasOwn(COMIC_DRIVER_CLIPS,key)?COMIC_DRIVER_CLIPS[key]:null;
  return newClip?[newClip.duration,newClip.curve]:STATION_SPEECH_CURVES[key];
}
export function trafficSpeechDuration(key){return driverCurve(key)?.[0]??0;}
export function recordedDriverFace(key,text,elapsed,anger=.75){
  const clip=driverCurve(key);
  if(!text||!clip||!Number.isFinite(elapsed)||elapsed<0||elapsed>=clip[0])return null;
  return {time:elapsed,speaking:true,lineElapsed:elapsed,lineDuration:clip[0],lineText:text,
    speechLevel:sampleLevel(clip,elapsed),strictSpeech:true,anger};
}
