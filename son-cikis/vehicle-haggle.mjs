import {GARAGE_CATALOG} from './vehicle-garage.mjs';

export const VEHICLE_HAGGLE=Object.freeze({
  maxAttempts:5,maxDiscountBasisPoints:700,offerCooldownMs:750,
  angerLimit:3,angerCooldownMs:8_000,sessionMs:60_000,
});
const modest=[290,170,85,40,15],firm=[340,200,100,50,10];
const catalog=new Map(GARAGE_CATALOG.filter(item=>Number.isSafeInteger(item.price)&&item.price>0)
  .map(item=>[item.id,item.price]));
const isIdentifier=value=>typeof value==='string'&&value.length>0&&value.length<=160;
const isTime=value=>Number.isFinite(value)&&value>=0;
export function normalizeVehicleHaggleStyle(value){
  if(typeof value!=='string'||value.length>16)return null;
  const style=value.trim().toLowerCase();
  return style==='modest'||style==='firm'||style==='absurd'?style:null;
}
export function makeVehicleHaggleSessions(){return new Map();}
function publicQuote(row,now){
  return {
    vehicleId:row.vehicleId,session:row.session,revision:row.revision,
    listPrice:row.listPrice,price:row.price,floor:row.floor,
    attempts:row.attempts,remaining:Math.max(0,VEHICLE_HAGGLE.maxAttempts-row.attempts),
    anger:row.anger,walked:row.walked,
    retryInMs:Math.max(0,row.nextAt-now),expiresInMs:Math.max(0,row.expiresAt-now),
  };
}
export function beginVehicleHaggle(sessions,{actor,vehicleId,session,now}={}){
  const listPrice=catalog.get(vehicleId);
  if(!listPrice||!isIdentifier(actor)||!isIdentifier(session)||!isTime(now))return null;
  const previous=sessions.get(actor);
  if(previous&&now<previous.beganAt)return null;
  // Reopening the same listing never rerolls a live bargain. Changing cars
  // cannot escape the brief walkout lock. Session tokens come from the host.
  if(previous?.vehicleId===vehicleId&&now<previous.expiresAt)return publicQuote(previous,now);
  if(previous&&(session===previous.session||now<previous.blockedUntil))return null;
  const row={
    actor,vehicleId,session,listPrice,price:listPrice,
    floor:Math.ceil(listPrice*(10_000-VEHICLE_HAGGLE.maxDiscountBasisPoints)/10_000),
    discount:0,attempts:0,anger:0,walked:false,revision:0,seq:0,
    beganAt:now,nextAt:now,expiresAt:now+VEHICLE_HAGGLE.sessionMs,blockedUntil:now,
  };
  sessions.set(actor,row);
  return publicQuote(row,now);
}
function liveRow(sessions,{actor,vehicleId,session,now}){
  const row=sessions.get(actor);
  return row&&row.session===session&&row.vehicleId===vehicleId&&
    isTime(now)&&now>=row.beganAt&&now<row.expiresAt?row:null;
}
export function offerVehicleHaggle(sessions,input={}){
  const row=liveRow(sessions,input);
  if(!row)return {status:'stale',quote:null};
  const {seq,now}=input;
  const style=normalizeVehicleHaggleStyle(input.style);
  const result=status=>({status,quote:publicQuote(row,now)});
  if(!style||!Number.isSafeInteger(seq)||seq<=0)return result('invalid');
  if(seq===row.seq)return result('duplicate');
  if(seq<row.seq)return result('stale');
  // Consume a valid packet's sequence even on cooldown. A delayed duplicate
  // must not become a real offer when it reappears after nextAt.
  row.seq=seq;
  if(row.walked)return result('walkout');
  if(row.attempts>=VEHICLE_HAGGLE.maxAttempts)return result('limit');
  if(now<row.nextAt)return result('cooldown');
  row.attempts++;
  row.revision++;
  row.nextAt=now+VEHICLE_HAGGLE.offerCooldownMs;
  if(style==='absurd'){
    row.anger++;
    if(row.anger<VEHICLE_HAGGLE.angerLimit)return result('lowball');
    row.walked=true;
    row.discount=0;
    row.price=row.listPrice;
    row.blockedUntil=now+VEHICLE_HAGGLE.angerCooldownMs;
    row.nextAt=row.blockedUntil;
    // The reaction is a presentation cue, not an automatic purchase.
    return result('exploded');
  }
  row.anger=Math.max(0,row.anger-1);
  row.discount=Math.min(VEHICLE_HAGGLE.maxDiscountBasisPoints,
    row.discount+(style==='firm'?firm:modest)[row.attempts-1]);
  row.price=Math.max(row.floor,Math.ceil(row.listPrice*(10_000-row.discount)/10_000));
  return result('discount');
}
export function vehicleHagglePurchasePrice(sessions,input={}){
  const row=liveRow(sessions,input);
  if(!row||row.revision!==input.revision||input.now<row.blockedUntil)return null;
  return row.price;
}
export function clearVehicleHaggle(sessions,actor,session){
  const current=sessions.get(actor);
  return Boolean(current&&(session===undefined||current.session===session)&&sessions.delete(actor));
}
