// Customer pump rules; the room host owns this state.
export const CUSTOMER_FUEL_PRICE=6;
const flow=3, targetHoldTime=30;
export const customerFuelSale=()=>({phase:'idle',id:0,time:0,litres:0,request:0,nozzle:'rack',operator:null,amount:0,complete:false});
export function customerFuelAction(s,{id,actor,action,location,litres}){
  if(!actor||id!==s.id||!['waiting','filled'].includes(s.phase))return 'stale';
  if(s.operator&&s.operator!==actor)return 'busy';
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
export function tickCustomerFuel(s,dt,random=Math.random){
  s.time+=Math.max(0,dt);
  if(s.phase==='idle'&&s.time>=(s.id?11:2)){
    Object.assign(s,customerFuelSale(),{phase:'arriving',id:s.id+1,request:8+Math.floor(random()*9)});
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
  }else if(s.phase==='leaving'&&s.time>=7){
    s.phase='idle';s.time=0;
  }
  return null;
}
