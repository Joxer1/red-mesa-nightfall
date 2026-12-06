import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {customerFuelSale,customerFuelAction,tickCustomerFuel,releaseCustomerPump,nextCustomerPump,nextFuelDriverIndex,CUSTOMER_FUEL_PRICE} from '../son-cikis/fuel-service.mjs';
function waiting(){
  const s=customerFuelSale();
  tickCustomerFuel(s,3,()=>.5);
  assert.equal(s.phase,'arriving');
  assert.deepEqual(tickCustomerFuel(s,8),{arrived:true});
  return s;
}
const cmd=(s,action,location,actor='a',litres=s.request,id=s.id)=>customerFuelAction(s,{id,actor,action,location,litres});
test('a customer cannot be filled before using the nozzle and visiting the screen',()=>{
  const s=waiting();
  assert.equal(cmd(s,'start','screen'),'ask');
  assert.equal(cmd(s,'talk','rack'),'sequence');
  assert.equal(cmd(s,'talk','window'),'ok');
  assert.equal(cmd(s,'start','screen'),'sequence');
  assert.equal(cmd(s,'take','rack','a',s.request,s.id+1),'stale');
  assert.equal(cmd(s,'take','rack'),'ok');
  assert.equal(cmd(s,'attach','tank','b'),'busy');
  assert.equal(cmd(s,'attach','tank'),'ok');
  assert.equal(cmd(s,'start','screen','a',s.request+1),'amount');
  assert.equal(cmd(s,'start','screen','a','12'),'amount');
  assert.equal(s.litres,0);
  assert.equal(cmd(s,'start','screen'),'ok');
  assert.equal(s.phase,'filling');
});
test('meter stops exactly at requested litres, credits once, and waits for nozzle return',()=>{
  const s=waiting();
  cmd(s,'talk','window');
  for(const [action,point] of [['take','rack'],['attach','tank'],['start','screen']])cmd(s,action,point);
  assert.equal(tickCustomerFuel(s,.7),null);assert.ok(s.litres>0&&s.litres<s.request);
  assert.deepEqual(tickCustomerFuel(s,12),{paid:s.request*CUSTOMER_FUEL_PRICE,litres:s.request});
  assert.equal(s.phase,'filled');assert.equal(tickCustomerFuel(s,2),null);
  assert.equal(cmd(s,'return','rack'),'sequence');
  assert.equal(cmd(s,'detach','tank'),'ok');
  assert.equal(cmd(s,'return','rack'),'ok');assert.equal(s.phase,'leaving');
  tickCustomerFuel(s,9);assert.equal(s.phase,'idle');
});
test('leaving or abandoning a nozzle does not lock a customer in the room',()=>{
  const s=waiting();
  cmd(s,'talk','window');cmd(s,'take','rack');releaseCustomerPump(s,'a');
  assert.equal(s.nozzle,'rack');assert.equal(s.operator,null);
  cmd(s,'take','rack','b');cmd(s,'attach','tank','b');cmd(s,'start','screen','b');releaseCustomerPump(s,'b');
  assert.equal(tickCustomerFuel(s,12).paid,s.request*CUSTOMER_FUEL_PRICE);
  assert.equal(cmd(s,'detach','tank','c'),'ok');
  tickCustomerFuel(s,31);assert.equal(s.phase,'leaving');
});
test('game uses the same manual pump operation for desktop, touch and a validated room guest',()=>{
  const page=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(page,/tryPlayerCarFuel\(\)\|\|useCustomerFuel\(/);
  assert.match(page,/input\.inputMode='numeric'/);
  assert.match(page,/case 'fuel-service':[\s\S]{0,350}remote\.carryingCrate\|\|remote\.carryingProduct/);
  assert.match(page,/sendSharedAction\('fuel-service',\{id,action,litres\}\)/);
  assert.doesNotMatch(page,/case 'fuel-start'/);
});

test('each mapped pump gets a turn, parked players reserve their bay, and no free bay means waiting',()=>{
  const ids=['pump-b1','pump-a1','pump-b2','pump-a2'];
  const state=customerFuelSale(), seen=[];
  for(let i=0;i<4;i++){
    tickCustomerFuel(state,12,()=>.5,last=>nextCustomerPump(ids,last,()=>true));
    seen.push(state.pumpId);assert.equal(state.orderKnown,false);assert.equal(state.litres,0);
    state.phase='idle';state.time=0;
  }
  assert.deepEqual(seen,ids);
  assert.equal(nextCustomerPump(ids,'pump-b1',id=>id!=='pump-a1'),'pump-b2');
  tickCustomerFuel(state,12,()=>.5,last=>nextCustomerPump(ids,last,()=>false));
  assert.equal(state.phase,'idle');
});

test('random driver selection is stored with the sale and avoids immediate repeats',()=>{
  assert.equal(nextFuelDriverIndex(-1,()=>0),0);
  assert.equal(nextFuelDriverIndex(-1,()=>.999),3);
  for(let current=0;current<4;current++){
    const next=[0,.4,.95].map(r=>nextFuelDriverIndex(current,()=>r));
    assert.equal(new Set(next).size,3);
    assert.ok(next.every(i=>i>=0&&i<4&&i!==current));
  }
  const sale=customerFuelSale();tickCustomerFuel(sale,3,()=>.5);
  const snap=JSON.parse(JSON.stringify(sale));
  assert.equal(snap.driverIndex,2);
  sale.phase='idle';tickCustomerFuel(sale,12,()=>.5);
  assert.notEqual(sale.driverIndex,snap.driverIndex);
});


test('replicated fuel dialogue gives real litres and does not replay after an old snapshot',async()=>{
  const {startFuelConversation,freshFuelConversation,fuelConversationLines}=await import('../son-cikis/fuel-service.mjs');
  const s=customerFuelSale(); s.id=5;s.phase='waiting';s.request=13;
  assert.equal(startFuelConversation(s,'order','home1'),true);
  const seq=s.dialogue.id;
  assert.equal(startFuelConversation(s,'order','home1'),false);
  assert.deepEqual(fuelConversationLines(s.dialogue.kind,s.request,'f','m'),[
    {key:'fuel_hello',voice:'f',name:'Pompacı'},
    {key:'fuel_request',voice:'m',name:'Sürücü',litres:13},
    {key:'fuel_confirm',voice:'f',name:'Pompacı'}
  ]);
  assert.equal(freshFuelConversation(JSON.parse(JSON.stringify(s.dialogue))),true);
  for(let frame=0;frame<20;frame++)tickCustomerFuel(s,.05);
  assert.equal(freshFuelConversation(s.dialogue),false);
  assert.equal(startFuelConversation(s,'order','home1'),false);
  assert.equal(s.dialogue.id,seq);
  assert.equal(startFuelConversation(s,'thanks','home1'),true);
  assert.notEqual(s.dialogue.id,seq);
  assert.deepEqual(fuelConversationLines('thanks',13,'m','f').map(({key,voice})=>[key,voice]),[
    ['fuel_done','m'],['fuel_thanks','f']
  ]);
  for(let n=8;n<=16;n++)
    assert.deepEqual(fuelConversationLines('manual-order',n,'m','f'),[
      {key:'fuel_request',voice:'f',name:'Sürücü',litres:n}
    ]);
  assert.deepEqual(fuelConversationLines('manual-order',7,'m','f'),[]);
  assert.equal(freshFuelConversation({kind:'thanks',id:'untrusted-id',elapsed:0}),false);
});
