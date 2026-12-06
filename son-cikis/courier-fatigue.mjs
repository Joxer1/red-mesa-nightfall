import {COURIER_VOICE_CLIPS} from './courier-voice-clips.mjs?v=1';

export const COURIER_REST_SECONDS=3.60;
export const COURIER_HURRY_MS=8500;
export const COURIER_REQUEST_TEXT='Biraz daha hızlı olabilir misin?';
const REPLY_TOTAL=12, TALK_RANGE=11.4;
const cn=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const up=(t,start,full)=>{const v=cn((t-start)/(full-start));return v*v*(3-2*v);};
const between=(t,start,full,hold,end)=>up(t,start,full)*(1-up(t,hold,end));
const validPoint=p=>[p?.x,p?.y,p?.z].every(n=>Number.isFinite(n)&&Math.abs(n)<800);
const key=(kind,i)=>'courier_'+kind+'_'+i;
const getDuration=(k,v)=>COURIER_VOICE_CLIPS[k]?.[v]?.[0]?.duration??0;
const newPoint=p=>({x:p.x,y:p.y,z:p.z});
function offsetFor(value,max){
  let hash=0;
  for(const character of String(value??''))hash=Math.imul(hash^character.codePointAt(0),16777619);
  return (hash>>>0)%max;
}
export function createCourierPerformance(shipment){
  return {shipment:String(shipment||'').slice(0,32),tired:false,rested:false,scene:null,pending:null,
    sequence:0,responses:0,nextHurryAt:-Infinity};
}
export function markCourierActualDrop(state,count){
  if(!state||count!==3||state.tired)return false;
  state.tired=true;return true;
}
export function courierGaitScale(state){return state?.tired ? .75 : 1;}
function sceneLines(scene){
  if(scene.kind==='worn')return [{key:key('worn',scene.which),voice:'m',name:'Kargocu',at:.17}];
  const requestDuration=getDuration('courier_request',scene.playerVoice);
  return [{key:'courier_request',voice:scene.playerVoice,name:scene.playerLabel,at:.22},
    {key:key('hurry',scene.which),voice:'m',name:'Kargocu',at:.64+requestDuration}];
}
function sceneEnd(scene){
  if(!scene)return 0;
  const item=sceneLines(scene).at(-1);
  return (item.at+getDuration(item.key,item.voice)+.16)*1000;
}
const live=(scene,now)=>scene&&now>=scene.at&&now-scene.at<sceneEnd(scene);
function addScene(state,data,now){
  state.scene={...data,serial:++state.sequence,at:now};
}
export function startCourierRest(state,now){
  if(!state?.tired||state.rested||!Number.isFinite(now))return false;
  state.rested=true;
  // An explicit exchange is never interrupted to play incidental voice.
  if(!live(state.scene,now))addScene(state,{kind:'worn',which:offsetFor(state.shipment,3)},now);
  return true;
}
export function tickCourierPerformance(state,now){
  if(!state)return;
  if(live(state.scene,now))return;
  if(state.scene)state.scene=null;
  if(state.pending){const next=state.pending;state.pending=null;addScene(state,next,now);}
}
export function requestCourierHurry(state,{position,name,voice='m'}={},now){
  if(!state?.shipment||!Number.isFinite(now)||!validPoint(position)||now<state.nextHurryAt||
     !(voice==='f'||voice==='m'))return false;
  tickCourierPerformance(state,now);
  if(state.pending||state.scene?.kind==='hurry')return false;
  const turn=state.responses++;
  // First answer signals annoyance distinctly; subsequent replies rotate.
  const which=turn===0?0:1+(offsetFor(state.shipment,REPLY_TOTAL-1)+turn-1)%(REPLY_TOTAL-1);
  const data={kind:'hurry',which,playerVoice:voice,playerLabel:String(name||'Oyuncu').slice(0,24),
    playerPosition:newPoint(position)};
  state.nextHurryAt=now+COURIER_HURRY_MS;
  if(state.scene)state.pending=data;
  else addScene(state,data,now);
  return true;
}
export function courierPerformancePacket(state,now){
  if(!state?.shipment)return null;
  const a=state.scene;
  return {tired:state.tired,scene:live(a,now)?{kind:a.kind,which:a.which,serial:a.serial,ageMs:now-a.at,
    ...(a.kind==='hurry'?{voice:a.playerVoice,label:a.playerLabel,position:a.playerPosition}:null)}:null};
}
export function mirrorCourierPerformance(raw,shipment,now,old=null){
  const state=createCourierPerformance(shipment);
  if(!state.shipment||!Number.isFinite(now))return state;
  state.tired=raw?.tired===true;
  const a=raw?.scene;
  if(!a||!Number.isFinite(a.ageMs)||a.ageMs<0||!Number.isSafeInteger(a.serial)||a.serial<1||a.serial>100000||
    !Number.isInteger(a.which)||a.which<0||!((a.kind==='worn'&&a.which<3)||(a.kind==='hurry'&&a.which<REPLY_TOTAL)))return state;
  if(a.kind==='hurry'&&(!validPoint(a.position)||!['f','m'].includes(a.voice)))return state;
  const scene={kind:a.kind,which:a.which,serial:a.serial,at:now-a.ageMs,
    ...(a.kind==='hurry'?{playerVoice:a.voice,playerLabel:String(a.label||'Oyuncu').slice(0,24),playerPosition:newPoint(a.position)}:null)};
  if(a.ageMs>=sceneEnd(scene))return state;
  const previous=old?.shipment===state.shipment?old.scene:null;
  if(previous?.serial===scene.serial&&Math.abs(previous.at-scene.at)<380)scene.at=previous.at;
  state.scene=previous&&previous.serial>scene.serial&&live(previous,now)?previous:scene;
  return state;
}
export function courierVoicePreview(){
  return [{key:key('worn',0),voice:'m'}];
}
export function courierTimeline(state,now,npcPosition,listener,anchor){
  const scene=state?.scene;
  if(!live(scene,now)||!validPoint(npcPosition)||!validPoint(listener))return null;
  const elapsed=(now-scene.at)/1000;
  const lines=sceneLines(scene);
  const cue=lines.find(l=>elapsed>=l.at&&elapsed<l.at+getDuration(l.key,l.voice));
  const source=cue?.key==='courier_request'?scene.playerPosition:npcPosition;
  if(Math.hypot(source.x-listener.x,source.z-listener.z)>=TALK_RANGE)return null;
  const playerAnchor=scene.playerPosition?{...scene.playerPosition,y:scene.playerPosition.y+1.68}:null;
  return {id:'courier-'+state.shipment+'-'+scene.serial,elapsed,x:source.x,z:source.z,range:TALK_RANGE,listener,
    lines:lines.map(l=>({...l,anchor:l.key==='courier_request'?()=>playerAnchor:anchor}))};
}
export function courierAngerFrame(state,now){
  const scene=state?.scene;
  if(!scene||scene.kind!=='hurry'||!live(scene,now))return 0;
  const line=sceneLines(scene).at(-1),elapsed=(now-scene.at)/1000-line.at;
  const duration=getDuration(line.key,line.voice);
  return elapsed>=0?between(elapsed,0,.24,Math.max(.27,duration-.45),duration):0;
}
export function courierRecoveryFrame(seconds,recovering,tired){
  const t=Number.isFinite(seconds)?seconds:0;
  if(!recovering)return {breath:0,wipe:0,sweep:0,back:0,lean:tired?.34:0};
  return {
    breath:between(t,.02,.24,.40,.88),
    wipe:between(t,.57,1.04,1.63,1.97),
    sweep:up(t,1.00,1.61),
    back:between(t,1.67,2.25,2.94,3.53),
    lean:between(t,.04,.38,2.66,COURIER_REST_SECONDS)
  };
}
