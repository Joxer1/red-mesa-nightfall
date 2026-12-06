import test from 'node:test';
import assert from 'node:assert/strict';
import {MARKET_COURIER_PRICE,newMarketDelivery,marketDeliveryAction,releaseMarketDelivery,tickMarketDelivery} from '../son-cikis/market-delivery.mjs';
const tick=(state,seconds,driver=null)=>tickMarketDelivery(state,seconds,{open:true,driver});
const act=(state,action,options)=>marketDeliveryAction(state,action,{actor:'host',...options});
function order(state){
  tick(state,20);
  assert.equal(state.phase,'ringing');
  assert.equal(act(state,'answer',{phone:true}),'answered');
  tick(state,4.5);
  assert.equal(state.phase,'ready');
}
test('manual delivery needs phone interaction, one carrier and a driven car',()=>{
  const state=newMarketDelivery();
  order(state);
  assert.equal(act(state,'take',{bag:false}),'invalid');
  assert.equal(act(state,'take',{bag:true}),'taken');
  assert.equal(act(state,'take',{bag:true,actor:'guest'}),'invalid');
  assert.equal(act(state,'deliver',{porch:true}),'invalid');
  tick(state,1,'guest');
  assert.equal(state.drove,false);
  tick(state,1,'host');
  assert.equal(act(state,'deliver',{porch:true,actor:'guest'}),'invalid');
  assert.equal(act(state,'deliver',{porch:true}),'delivered');
  assert.equal(act(state,'deliver',{porch:true}),'invalid');
});
test('hired courier takes only an unclaimed order and earns the fee once',()=>{
  const state=newMarketDelivery();
  assert.equal(act(state,'hire',{phone:true,cash:MARKET_COURIER_PRICE-1}),'funds');
  assert.equal(act(state,'hire',{phone:true,cash:MARKET_COURIER_PRICE}),'bought');
  assert.equal(act(state,'hire',{phone:true,cash:MARKET_COURIER_PRICE}),'invalid');
  order(state);
  assert.equal(act(state,'take',{bag:true,actor:'guest'}),'taken');
  tick(state,30);
  assert.equal(state.phase,'carried');
  releaseMarketDelivery(state,'guest');
  tick(state,10);tick(state,11);tick(state,21);
  assert.equal(state.phase,'dropoff');
  assert.equal(tick(state,9),true);
  assert.equal(tick(state,9),false);
  assert.equal(state.phase,'inbound');
});
