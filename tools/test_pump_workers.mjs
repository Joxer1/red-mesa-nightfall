import {test} from 'node:test';
import assert from 'node:assert/strict';
import {customerFuelSale,customerFuelAction,tickCustomerFuel} from '../son-cikis/fuel-service.mjs';
import {PUMP_WORKER_SLOTS,pumpWorkerActor,isPumpWorker,tickPumpWorker} from '../son-cikis/pump-workers.mjs';
const customersAt=(id='pump-b1')=>{
  const s=customerFuelSale();
  tickCustomerFuel(s,3,()=>.5,()=>id);tickCustomerFuel(s,8);
  return s;
};
function tick(sale,workers,seconds){
  const moves=[],payments=[];
  for(let t=0;t<seconds*20;t++){
    const action=tickPumpWorker(sale,workers);
    if(action)moves.push(action);
    const event=tickCustomerFuel(sale,.05);
    if(event?.paid)payments.push(event.paid);
  }
  return {moves,payments};
}
test('four fixed pump slots have exactly their own independent worker price',()=>{
  assert.deepEqual(PUMP_WORKER_SLOTS.map(({id,price})=>[id,price]),[
    ['pump-b1',400],['pump-a1',1500],['pump-b2',4000],['pump-a2',5500],
  ]);
  for(const slot of PUMP_WORKER_SLOTS)assert.ok(isPumpWorker(pumpWorkerActor(slot.id)));
  assert.equal(isPumpWorker('@pump-worker:guest'),false);
  assert.equal(isPumpWorker('other-player'),false);
});
test('a hired attendant serves exactly the requested litres, returns the nozzle, and credits once',()=>{
  for(const {id} of PUMP_WORKER_SLOTS){
    const sale=customersAt(id);
    const result=tick(sale,{[id]:true},19);
    assert.deepEqual(result.moves,['take','attach','start','detach','return']);
    assert.deepEqual(result.payments,[sale.request*6]);
    assert.equal(sale.litres,sale.request);
    assert.equal(sale.phase,'idle');
    assert.equal(sale.operator,null);
    assert.equal(sale.nozzle,'rack');
  }
});
test('another pump stays manual; staff cannot steal a player-held sale or one just discussed',()=>{
  const sale=customersAt('pump-b2');
  assert.deepEqual(tick(sale,{'pump-a1':true},4),{moves:[],payments:[]});
  assert.equal(sale.phase,'waiting');
  const act=(action,location)=>customerFuelAction(sale,{id:sale.id,actor:'player',action,location});
  assert.equal(act('talk','window'),'ok');
  const hired={'pump-b2':true};
  assert.deepEqual(tick(sale,hired,2),{moves:[],payments:[]});
  assert.equal(act('take','rack'),'ok');
  assert.deepEqual(tick(sale,hired,12),{moves:[],payments:[]});
  assert.equal(sale.operator,'player');
});
test('dismissal returns an unpaid nozzle or lets a committed fill settle once',()=>{
  const hired={'pump-b1':true};
  const before=customersAt();
  assert.deepEqual(tick(before,hired,2).moves,['take']);
  assert.deepEqual(tick(before,{},2).payments,[]);
  assert.equal(before.operator,null);
  assert.equal(before.nozzle,'rack');
  const after=customersAt();
  assert.deepEqual(tick(after,hired,4).moves,['take','attach','start']);
  assert.equal(after.phase,'filling');
  const result=tick(after,{},10);
  assert.deepEqual(result.moves,['detach','return']);
  assert.deepEqual(result.payments,[after.request*6]);
});
