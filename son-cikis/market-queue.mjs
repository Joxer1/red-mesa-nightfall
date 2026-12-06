import {MARKET_QUEUE_CLIPS} from './market-queue-clips.mjs?v=1';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const validPos=p=>p&&[p.x,p.z].every(v=>Number.isFinite(v)&&Math.abs(v)<3000);
const mod=(x,n)=>(x%n+n)%n;
export const MARKET_QUEUE_MAX=2;
export const MARKET_QUEUE_CAST=Object.freeze([
  ['office-worker','m'],['gas-attendant-f','f'],['yard-worker','m'],['student','m'],['barista','f'],['receptionist','f'],['mechanic-f','f'],['camper-f','f'],['camper','m'],['trucker','m'],
]);
const genders=new Map(MARKET_QUEUE_CAST);
const states=new Set(['enter','queue','complain','leave']);
export const marketQueueVoice=id=>genders.get(id)==='f'?'f':'m';
export const marketQueueTiming=day=>mod(Math.max(1,Math.floor(Number(day)||1))-1,7)<5
  ?{first:13,between:15,variation:12,front:42,patience:31,max:2}
  :{first:25,between:27,variation:15,front:54,patience:39,max:1};
export const newMarketQueue=()=>({clock:0,serial:0,rows:[],nextAt:0,frontId:'',frontProgress:'',frontSince:0,frontCue:null,busyUntil:0,voiceSerial:0});
export function marketWaitAdvance(s,dt){
  s.clock+=clamp(dt||0,0,.23);
}
export function marketCanAdmit(s,{enabled,active,day,max=MARKET_QUEUE_MAX}){
  const cfg=marketQueueTiming(day);
  if(!enabled||!active){s.nextAt=0;return false;}
  if(!s.nextAt){s.nextAt=s.clock+cfg.first;return false;}
  return s.rows.length<Math.min(max,cfg.max)&&s.clock>=s.nextAt;
}
export function marketScheduleAdmission(s,day,random=Math.random){
  const cfg=marketQueueTiming(day);
  s.nextAt=s.clock+cfg.between+clamp(random(),0,1)*cfg.variation;
}
export function marketQueueDue(s,row,day){
  const cfg=marketQueueTiming(day);
  return row.state==='queue'&&s.clock>=s.busyUntil&&s.clock-row.since>=cfg.patience+mod(row.id*7,17);
}
export function marketFrontDue(s,id,waiting,day,progress=''){
  if(!id||!waiting){s.frontId='';return false;}
  if(s.frontId!==id||s.frontProgress!==progress){s.frontId=id;s.frontProgress=progress;s.frontSince=s.clock;return false;}
  const hash=Array.from(id).reduce((h,c)=>(h*33+c.charCodeAt(0))>>>0,17);
  return s.clock>=s.busyUntil&&s.clock>=s.frontSince+marketQueueTiming(day).front+hash%19;
}
export function marketCreateCue(s,customer,rowId,front=false){
  const voice=marketQueueVoice(customer);
  const key='market_queue_depart_'+mod(s.voiceSerial++,6);
  const duration=MARKET_QUEUE_CLIPS[key][voice][0].duration;
  const cue={id:++s.serial,rowId,front,voice,key,at:s.clock,duration:endOf(duration)};
  s.busyUntil=s.clock+cue.duration+3.6;
  return cue;
}
const endOf=duration=>.34+duration+.52;
export function marketQueueCueWire(cue,now){return cue?{id:cue.id,rowId:cue.rowId,front:cue.front,voice:cue.voice,key:cue.key,age:clamp(now-cue.at,0,14)}:null;}
export function readMarketQueueCue(cue,clock){
  if(!cue||!Number.isSafeInteger(cue.id)||cue.id<1||!Number.isSafeInteger(cue.rowId)||cue.rowId<0||
     !['f','m'].includes(cue.voice)||!Object.hasOwn(MARKET_QUEUE_CLIPS,cue.key)||
     !Number.isFinite(cue.age)||cue.age<0||cue.age>14)return null;
  const clip=MARKET_QUEUE_CLIPS[cue.key][cue.voice][0];
  return {id:cue.id,rowId:cue.rowId,front:cue.front===true,voice:cue.voice,key:cue.key,at:clock-cue.age,duration:endOf(clip.duration)};
}
export function marketQueuePacket(s){
  return {rows:s.rows.slice(0,MARKET_QUEUE_MAX).map(row=>({
    id:row.id,model:row.model,state:row.state,x:row.x,z:row.z,yaw:row.yaw,moving:row.moving===true,wait:row.state==='queue'?clamp(s.clock-row.since,0,90):0,cue:marketQueueCueWire(row.cue,s.clock)
  })),front:marketQueueCueWire(s.frontCue,s.clock)};
}
export function readMarketQueuePacket(packet,clock){
  const seen=new Set(),rows=[];
  for(const raw of (Array.isArray(packet?.rows)?packet.rows.slice(0,MARKET_QUEUE_MAX):[])){
    if(!Number.isSafeInteger(raw?.id)||raw.id<1||seen.has(raw.id)||!genders.has(raw.model)||!states.has(raw.state)||
       !validPos(raw)||!Number.isFinite(raw.yaw)||Math.abs(raw.yaw)>7)continue;
    seen.add(raw.id);
    const cue=readMarketQueueCue(raw.cue,clock);
    rows.push({id:raw.id,model:raw.model,state:raw.state,x:raw.x,z:raw.z,yaw:raw.yaw,moving:raw.moving===true,
      since:clock-clamp(Number.isFinite(raw.wait)?raw.wait:0,0,90),
      cue:cue?.rowId===raw.id&&!cue.front?cue:null});
  }
  const front=readMarketQueueCue(packet?.front,clock);
  return {rows,front:front?.front&&front.rowId===0?front:null};
}
// Two spots lie along one clear checkout lane on the shopper side. Vary
// heading only if a movable shelf box occupies the authored default lane.
export function planMarketQueue(counter,aisle,clear){
  if(!validPos(counter)||!validPos(aisle))return [];
  const yaw=Math.atan2(aisle.x-counter.x,aisle.z-counter.z);
  for(const turn of [-.58,-.30,0,.27,.57,1.10,-1.10]){
    const heading=yaw+turn,make=r=>({x:counter.x+Math.sin(heading)*r,z:counter.z+Math.cos(heading)*r});
    const a=make(1.15),b=make(2.30);
    if(clear(aisle,b)&&clear(b,a)&&clear(a,counter))return [a,b];
  }
  return [];
}
export function marketStep(row,target,dt,speed){
  const range=dist(row,target);
  if(range<.065){row.x=target.x;row.z=target.z;row.moving=false;return true;}
  const k=Math.min(1,speed*dt/range);
  const x=target.x-row.x,z=target.z-row.z;
  row.x+=x*k;row.z+=z*k;row.moving=k>0;
  const goal=Math.atan2(x,z),d=goal-row.yaw;
  row.yaw+=Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,dt*9);
  row.yaw=mod(row.yaw+Math.PI,2*Math.PI)-Math.PI;
  if(k===1){row.moving=false;return true;}
  return false;
}
export function marketComplaintPose(elapsed,duration){
  const ramp=(a,b)=>clamp((elapsed-a)/(b-a),0,1);
  const blend=t=>t*t*(3-2*t);
  const stance=blend(ramp(.02,.55))*(1-blend(ramp(duration-.43,duration)));
  const wave=(Math.sin(elapsed*7.1)+.4*Math.sin(elapsed*13.6))*stance;
  return {stance,wave,nod:Math.sin(elapsed*10.4)*stance,emphasis:blend(ramp(.57,.95))*(1-blend(ramp(duration-.76,duration-.41)))};
}
