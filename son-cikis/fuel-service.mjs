// Customer pump rules; the room host owns this state.
export const CUSTOMER_FUEL_PRICE=6;
const flow=3, targetHoldTime=30;
export const customerFuelSale=()=>({phase:'idle',id:0,time:0,litres:0,request:0,nozzle:'rack',operator:null,amount:0,complete:false,pumpId:null,orderKnown:false,windowAge:0,speechLeft:0,driverIndex:-1,dialogue:null,dialogueSeq:0});
const FUEL_CONVERSATIONS=new Set(['order','manual-order','thanks']);
const FUEL_DIALOGUE_HORIZON=9;
export function startFuelConversation(s,kind,session){
  if(!FUEL_CONVERSATIONS.has(kind)||!Number.isInteger(s.id)||s.id<1||
    !Number.isInteger(s.request)||s.request<8||s.request>16)return false;
  // Pressing E again still reveals the amount but can't spam clips.
  if(s.dialogue?.kind===kind&&s.dialogue.elapsed<7)return false;
  const seq=(s.dialogueSeq||0)+1;
  s.dialogueSeq=seq;
  s.dialogue={kind,id:'fuel:'+session+':'+s.id+':'+seq,elapsed:0};
  return true;
}
export function fuelConversationLines(kind,litres,workerVoice,driverVoice){
  if(!FUEL_CONVERSATIONS.has(kind)||!Number.isInteger(litres)||litres<8||litres>16)return [];
  const worker=(key)=>({key,voice:workerVoice==='f'?'f':'m',name:'Pompacı'});
  const driver=(key,extra={})=>({key,voice:driverVoice==='f'?'f':'m',name:'Sürücü',...extra});
  if(kind==='order')return [worker('fuel_hello'),driver('fuel_request',{litres}),worker('fuel_confirm')];
  if(kind==='thanks')return [worker('fuel_done'),driver('fuel_thanks')];
  return [driver('fuel_request',{litres})];
}
export function freshFuelConversation(event){
  return Boolean(event&&FUEL_CONVERSATIONS.has(event.kind)&&typeof event.id==='string'&&
    /^fuel:[a-z0-9]{1,20}:\d{1,12}:\d{1,8}$/.test(event.id)&&
    Number.isFinite(event.elapsed)&&event.elapsed>=0&&event.elapsed<.70);
}
export function customerFuelAction(s,{id,actor,action,location,litres}){
  if(!actor||id!==s.id||!['waiting','filled'].includes(s.phase))return 'stale';
  if(action==='talk'&&location==='window'&&s.phase==='waiting'){s.orderKnown=true;s.speechLeft=2.5;s.time=0;return 'ok';}
  if(s.operator&&s.operator!==actor)return 'busy';
  if(['take','attach','start'].includes(action)&&!s.orderKnown)return 'ask';
  if(action==='take'&&location==='rack'&&s.nozzle==='rack'&&s.phase==='waiting'){
    s.nozzle='hand';s.operator=actor;s.time=0;return 'ok';
  }
  if(action==='attach'&&location==='tank'&&s.nozzle==='hand'&&s.phase==='waiting'){
    s.nozzle='tank';s.time=0;return 'ok';
  }
  if(action==='start'&&location==='screen'&&s.phase==='waiting'&&s.nozzle==='tank'){
    if(!Number.isInteger(litres)||litres!==s.request)return 'amount';
    s.operator=actor;s.amount=litres;s.time=0;s.phase='filling';return 'ok';
  }
  if(action==='detach'&&location==='tank'&&s.nozzle==='tank'&&s.phase==='filled'){
    s.operator=actor;s.nozzle='hand';s.time=0;return 'ok';
  }
  if(action==='return'&&location==='rack'&&s.nozzle==='hand'){
    s.operator=null;s.nozzle='rack';s.time=0;
    if(s.phase==='filled')s.phase='leaving';
    return 'ok';
  }
  return 'sequence';
}
export function releaseCustomerPump(s,actor){
  if(!actor||s.operator!==actor)return;
  s.operator=null;
  if(s.phase==='waiting'){s.nozzle='rack';s.time=0;}
  if(s.phase==='filled'&&s.nozzle==='hand'){s.nozzle='rack';s.phase='leaving';s.time=0;}
}
// Rotate all mapped bays and skip a pump occupied by another vehicle.
export function nextCustomerPump(ids,previous,isFree){
  if(!ids.length)return null;
  const start=ids.indexOf(previous);
  for(let i=1;i<=ids.length;i++){const id=ids[(start+i)%ids.length];if(isFree(id))return id;}
  return null;
}
export function nextFuelDriverIndex(previous,random=Math.random){
  const avoid=Number.isInteger(previous)&&previous>=0&&previous<4;
  const pick=Math.min(avoid?2:3,Math.max(0,Math.floor(random()*(avoid?3:4))));
  return avoid&&pick>=previous?pick+1:pick;
}
export function tickCustomerFuel(s,dt,random=Math.random,selectPump=()=> 'pump-b1'){
  const elapsed=Math.max(0,dt);s.time+=elapsed;
  if(s.dialogue){
    s.dialogue.elapsed+=elapsed;
    if(s.dialogue.elapsed>=FUEL_DIALOGUE_HORIZON)s.dialogue=null;
  }
  if(['waiting','filling','filled'].includes(s.phase))s.windowAge+=elapsed;
  s.speechLeft=Math.max(0,s.speechLeft-elapsed);
  if(s.phase==='idle'&&s.time>=(s.id?11:2)){
    const pumpId=selectPump(s.pumpId);if(!pumpId)return null;
    const request=8+Math.floor(random()*9),driverIndex=nextFuelDriverIndex(s.driverIndex,random);
    Object.assign(s,customerFuelSale(),{phase:'arriving',id:s.id+1,pumpId,request,driverIndex});
  }else if(s.phase==='arriving'&&s.time>=8){
    s.phase='waiting';s.time=0;return {arrived:true};
  }else if(s.phase==='filling'){
    s.litres=Math.min(s.amount,Math.floor(s.time*flow*10)/10);
    if(s.litres>=s.amount){
      s.phase='filled';s.complete=true;s.time=0;
      return {paid:s.amount*CUSTOMER_FUEL_PRICE,litres:s.amount};
    }
  }else if(s.phase==='filled'&&s.time>=targetHoldTime){
    s.nozzle='rack';s.operator=null;s.phase='leaving';s.time=0;
  }else if(s.phase==='waiting'&&s.operator&&s.time>=targetHoldTime){
    releaseCustomerPump(s,s.operator);
  }else if(s.phase==='waiting'&&!s.operator&&s.time>=90){
    s.phase='leaving';s.time=0;
    return {departed:true};
  }else if(s.phase==='leaving'&&s.time>=7){
    s.phase='idle';s.time=0;
  }
  return null;
}
