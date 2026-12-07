import {isStoreProduct} from './store-economy.mjs?v=typed1';
import {MARKET_QUEUE_CLIPS} from './market-queue-clips.mjs?v=comedy1';

const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
const dist=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const validPos=p=>p&&[p.x,p.z].every(v=>Number.isFinite(v)&&Math.abs(v)<3000);
const mod=(x,n)=>(x%n+n)%n;
export const MARKET_QUEUE_MAX=2;
export const MARKET_QUEUE_CAST=Object.freeze([
  ['office-worker','m'],['gas-attendant-f','f'],['yard-worker','m'],['student','m'],['barista','f'],['receptionist','f'],['mechanic-f','f'],['camper-f','f'],['camper','m'],['trucker','m'],
]);
const genders=new Map(MARKET_QUEUE_CAST);
const states=new Set(['enter','to-shelf','taking','to-line','queue','browse-retry','stockout','complain','leave']);
const collectModes=new Set(['to-shelf','taking','to-line','carrying']);
export const marketQueueStaging=row=>['enter','to-shelf','taking','to-line','browse-retry'].includes(row?.state);
export const marketCountsForLane=row=>marketQueueStaging(row)||row?.state==='queue';
export const marketWaitAngry=(row)=>row?.quiet!==true;
// Separate count from cue IDs and aborted approaches. Three per ten people
// that actually reach the line, not three per ten complaints or spawns.
export function marketNextQuiet(s){
  const i=mod(s.shopperSerial++,10);
  return i===1||i===4||i===7;
}
export function marketCanQueue(row){
  return row?.shopping?.taken===1&&row.shopping.mode==='carrying'&&!row.shopping.settled;
}
function readPick(p){
  return p&&typeof p.shelfId==='string'&&p.shelfId.length>0&&p.shelfId.length<=100&&
    Number.isInteger(p.slot)&&p.slot>=0&&p.slot<40&&isStoreProduct(p.kind)
    ?{shelfId:p.shelfId,slot:p.slot,kind:p.kind}:null;
}
function readTarget(p){
  return validPos(p)&&Number.isFinite(p.y)&&p.y>=-1&&p.y<8?{x:p.x,y:p.y,z:p.z}:null;
}
function writeShopping(shop){
  if(!shop||!collectModes.has(shop.mode)||!readPick(shop.picks?.[0]))return null;
  return {pick:shop.picks[0],taken:shop.taken===1?1:0,mode:shop.mode,
    target:readTarget(shop.target),actAge:clamp(performance.now()-(shop.actAt||performance.now()),0,1400),
    transferred:shop.transferred===true,settled:shop.settled===true};
}
function readShopping(payload){
  const pick=readPick(payload?.pick);
  if(!pick||!collectModes.has(payload.mode)||![0,1].includes(payload.taken)||
    !Number.isFinite(payload.actAge)||payload.actAge<0||payload.actAge>1400)return null;
  return {picks:[pick],taken:payload.taken,placed:0,mode:payload.mode,target:readTarget(payload.target),
    actAt:performance.now()-payload.actAge,transferred:payload.transferred===true,settled:payload.settled===true};
}

export const marketQueueVoice=id=>genders.get(id)==='f'?'f':'m';
export const marketQueueTiming=day=>mod(Math.max(1,Math.floor(Number(day)||1))-1,7)<5
  ?{first:13,between:15,variation:12,front:42,patience:31,max:2}
  :{first:25,between:27,variation:15,front:54,patience:39,max:1};
export const newMarketQueue=()=>({clock:0,serial:0,shopperSerial:0,rows:[],nextAt:0,frontId:'',frontProgress:'',frontSince:0,frontCue:null,busyUntil:0,voiceSerial:0});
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
  return row.state==='queue'&&(row.quiet||s.clock>=s.busyUntil)&&s.clock-row.since>=cfg.patience+mod(row.id*7,17)+(row.quiet?13:row.id%4===0?0:23);
}
export function marketFrontDue(s,id,waiting,day,progress='',quiet=false){
  if(!id||!waiting){s.frontId='';return false;}
  if(s.frontId!==id||s.frontProgress!==progress){s.frontId=id;s.frontProgress=progress;s.frontSince=s.clock;return false;}
  const hash=Array.from(id).reduce((h,c)=>(h*33+c.charCodeAt(0))>>>0,17);
  return (quiet||s.clock>=s.busyUntil)&&s.clock>=s.frontSince+marketQueueTiming(day).front+hash%19+(quiet?13:hash%4===0?0:18);
}
const complaintCount=Object.keys(MARKET_QUEUE_CLIPS).length;
export function marketCreateCue(s,customer,rowId,front=false){
  const voice=marketQueueVoice(customer);
  const key='market_queue_depart_'+mod(s.voiceSerial++,complaintCount);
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
    id:row.id,model:row.model,state:row.state,x:row.x,z:row.z,yaw:row.yaw,moving:row.moving===true,pace:marketQueueWirePace(row.pace),quiet:row.quiet===true,shopping:writeShopping(row.shopping),shortage:row.state==='stockout'&&isStoreProduct(row.shortage?.kind)?{kind:row.shortage.kind,age:clamp(s.clock-row.shortage.at,0,STOCKOUT_DWELL)}:null,wait:row.state==='queue'?clamp(s.clock-row.since,0,90):0,cue:marketQueueCueWire(row.cue,s.clock)
  })),front:marketQueueCueWire(s.frontCue,s.clock)};
}
export function readMarketQueuePacket(packet,clock){
  const seen=new Set(),rows=[];
  for(const raw of (Array.isArray(packet?.rows)?packet.rows.slice(0,MARKET_QUEUE_MAX):[])){
    if(!Number.isSafeInteger(raw?.id)||raw.id<1||seen.has(raw.id)||!genders.has(raw.model)||!states.has(raw.state)||
       !validPos(raw)||!Number.isFinite(raw.yaw)||Math.abs(raw.yaw)>7)continue;
    seen.add(raw.id);
    const cue=readMarketQueueCue(raw.cue,clock);
    rows.push({id:raw.id,model:raw.model,state:raw.state,x:raw.x,z:raw.z,yaw:raw.yaw,moving:raw.moving===true,pace:marketQueueWirePace(raw.pace),
      since:clock-clamp(Number.isFinite(raw.wait)?raw.wait:0,0,90),quiet:raw.quiet===true,shopping:readShopping(raw.shopping),
      shortage:raw.state==='stockout'&&isStoreProduct(raw.shortage?.kind)&&Number.isFinite(raw.shortage.age)?
        {kind:raw.shortage.kind,at:clock-clamp(raw.shortage.age,0,STOCKOUT_DWELL)}:null,
      cue:raw.quiet!==true&&cue?.rowId===raw.id&&!cue.front?cue:null});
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
// Nominal walking speed in the queue: brisk, not a run. The packet's
// bounded cadence matches the feet on host and remote clients.
export const MARKET_QUEUE_GAP=.76;
export const MARKET_QUEUE_SPEED=Object.freeze({arrive:1.72,advance:1.66,counter:1.73});
export const MARKET_QUEUE_READY_DELAY=180;
const marketQueueWirePace=value=>Number.isFinite(value)?clamp(value,.82,1.28):1;

// Clip a requested step to the first crossing of another shopper's personal
// space. Endpoint-only checks let a fast NPC tunnel through an occupied slot
// on a slow frame. A shopper already too close may step away without locking
// both customers in place.
export function marketQueueSafeTravel(from,target,travel,occupants=[]){
  if(!validPos(from)||!validPos(target)||!Number.isFinite(travel)||travel<=0)return 0;
  const range=dist(from,target);
  if(range<1e-6)return 0;
  const nx=(target.x-from.x)/range,nz=(target.z-from.z)/range;
  let permitted=Math.min(range,travel);
  for(const person of occupants){
    if(person===from||!validPos(person))continue;
    const dx=person.x-from.x,dz=person.z-from.z;
    const along=dx*nx+dz*nz;
    if(along<=0)continue;
    const side2=Math.max(0,dx*dx+dz*dz-along*along);
    if(side2>=MARKET_QUEUE_GAP**2)continue;
    const reach=Math.sqrt(MARKET_QUEUE_GAP**2-side2);
    const before=along-reach;
    permitted=Math.min(permitted,Math.max(0,before-.004));
  }
  return permitted;
}
export function marketQueueWalkPace(meters,dt){
  if(!Number.isFinite(meters)||!Number.isFinite(dt)||meters<=0||dt<=0)return 1;
  return marketQueueWirePace(meters/dt/1.38);
}
export function marketQueueAdvanceRow(row,target,delta,speed,occupants=[]){
  row.pace=1;
  if(!validPos(row)||!validPos(target)){row.moving=false;return false;}
  const range=dist(row,target);
  if(range<=.012){row.moving=false;return true;}
  const dt=clamp(Number.isFinite(delta)?delta:0,0,.15);
  const travel=marketQueueSafeTravel(row,target,speed*dt,occupants);
  if(travel<.001){row.moving=false;return false;}
  const vx=(target.x-row.x)/range,vz=(target.z-row.z)/range;
  row.x+=vx*travel;row.z+=vz*travel;
  const d=Math.atan2(vx,vz)-row.yaw;
  row.yaw=mod(row.yaw+Math.atan2(Math.sin(d),Math.cos(d))*Math.min(1,dt*13)+Math.PI,2*Math.PI)-Math.PI;
  const done=travel>=range-.001;
  row.moving=!done;
  if(!done)row.pace=marketQueueWalkPace(travel,dt);
  return done;
}
export function marketComplaintPose(elapsed,duration,key=''){
  const ramp=(a,b)=>clamp((elapsed-a)/(b-a),0,1);
  const blend=t=>t*t*(3-2*t);
  const stance=blend(ramp(.02,.55))*(1-blend(ramp(duration-.43,duration)));
  const wave=(Math.sin(elapsed*7.1)+.4*Math.sin(elapsed*13.6))*stance;
  const variant=Number(typeof key==='string'?key.slice(20):0)||0;
  const comic=variant>=6,style=variant%3;
  const accent=comic?blend(ramp(.58,.92))*(1-blend(ramp(duration-.76,duration-.41))):0;
  const pattern=style===1?.33:style===2?.6:1;
  return {stance,wave:wave*(comic?pattern:1),nod:Math.sin(elapsed*10.4)*stance,
    emphasis:blend(ramp(.57,.95))*(1-blend(ramp(duration-.76,duration-.41))),
    shrug:style===0?accent:0,watch:style===1?accent:0,lean:style===2?accent:0};
}

// Most shoppers choose a stocked item. A limited number arrives looking for a
// staple; only absent shelf inventory (not a teammate's reservation or a
// blocked aisle) can send that shopper into the stock-out reaction.
const stockedStaples=['product-bottle','product-bag','product-box','drink-soda','drink-milk','drink-energy'];
export const STOCKOUT_DWELL=2.85;
export function marketStockoutKind(stockKinds,visit,{empty=false}={}){
  if(!empty&&(!Number.isSafeInteger(visit)||visit<1||visit%8!==0))return null;
  const stocked=new Set(stockKinds);
  const pool=stockedStaples.filter(kind=>!stocked.has(kind));
  if(!pool.length)return null;
  return pool[Math.floor(Math.max(0,visit||0)/(empty?1:8))%pool.length];
}
export function marketRetryShelf(unclaimedKinds,shelfKinds,retries){
  return (unclaimedKinds.length>0||shelfKinds.length>0)&&retries<4;
}
export function marketStockoutPose(elapsed){
  const t=clamp(elapsed/STOCKOUT_DWELL,0,1),ease=value=>{value=clamp(value,0,1);return value*value*(3-2*value);};
  const notice=ease((t-.05)/.22),release=1-ease((t-.80)/.20);
  return {notice:notice*release,headDrop:ease((t-.23)/.31)*release,
    shrug:Math.sin(Math.PI*ease((t-.28)/.45))*release,
    look:(Math.sin(t*Math.PI*2.1)*.32)*notice*release};
}
