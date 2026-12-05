import {customerFuelAction,releaseCustomerPump} from './fuel-service.mjs';

export const PUMP_WORKER_SLOTS=Object.freeze([
  Object.freeze({id:'pump-b1',label:'B1',price:400}),
  Object.freeze({id:'pump-a1',label:'A1',price:1500}),
  Object.freeze({id:'pump-b2',label:'B2',price:4000}),
  Object.freeze({id:'pump-a2',label:'A2',price:5500}),
]);
const workerIds=new Set(PUMP_WORKER_SLOTS.map(slot=>slot.id));
export function pumpWorkerActor(pumpId){
  return workerIds.has(pumpId)?'@pump-worker:'+pumpId:null;
}
export function isPumpWorker(actor){
  return typeof actor==='string'&&actor.startsWith('@pump-worker:')&&workerIds.has(actor.slice(13));
}

// Invoke only on the room authority, before the fuel-state step. Use the
// same nozzle and payment state as a player, never grant a second credit.
export function tickPumpWorker(sale,workers){
  const actor=pumpWorkerActor(sale.pumpId);
  if(!actor||(sale.operator&&sale.operator!==actor))return null;
  const hired=workers?.[sale.pumpId]===true;
  const owned=sale.operator===actor;
  if(!hired){
    if(owned&&sale.phase==='waiting')releaseCustomerPump(sale,actor);
    if(!owned||sale.phase!=='filled')return null;
  }
  const act=(action,location,litres)=>customerFuelAction(sale,{id:sale.id,actor,action,location,litres})==='ok'?action:null;
  if(sale.phase==='waiting'){
    if(!owned){
      // A player who already took an order gets to finish it manually.
      if(sale.orderKnown||sale.nozzle!=='rack'||sale.time<1.35||sale.windowAge<.40)return null;
      act('talk','window');
      return act('take','rack');
    }
    if(sale.nozzle==='hand'&&sale.time>=1.65)return act('attach','tank');
    if(sale.nozzle==='tank'&&sale.time>=.85)return act('start','screen',sale.request);
  }
  if(sale.phase==='filled'&&owned){
    if(sale.nozzle==='tank'&&sale.time>=.85)return act('detach','tank');
    if(sale.nozzle==='hand'&&sale.time>=1.65)return act('return','rack');
  }
  return null;
}
