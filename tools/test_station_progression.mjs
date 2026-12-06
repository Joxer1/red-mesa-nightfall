import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeStationProgression,restoreStationProgression,stationProgressionAction,STATION_PUMP_UPGRADES,STATION_NEIGHBORHOOD_PRICE} from '../son-cikis/station-progression.mjs';
const act=(state,action,opts)=>stationProgressionAction(state,{action,...opts});
test('a new store starts closed and needs cleanup and even a single stocked rack to open',()=>{
  const state=normalizeStationProgression();
  assert.deepEqual(state,{shopOpened:false,pumps:[],neighborhood:false});
  assert.equal(act(state,'open',{stockedShelf:true,cash:500}).result,'cleanup');
  assert.equal(act(state,'open',{cleanupComplete:true,cash:500}).result,'stock');
  assert.deepEqual(act(state,'open',{cleanupComplete:true,stockedShelf:true,cash:500}),
    {state:{...state,shopOpened:true},cash:500,result:'opened'});
  assert.equal(state.shopOpened,false);
});
test('each specific pump is bought separately for a fixed amount; no recharging or negative balance',()=>{
  let market={shopOpened:true,pumps:[],neighborhood:false},cash=10000;
  assert.equal(act(null,'pump',{id:'pump-b1',cash}).result,'closed');
  assert.equal(act(market,'pump',{id:'bogus',cash}).result,'invalid');
  for(const {id,price} of STATION_PUMP_UPGRADES){
    assert.equal(act(market,'pump',{id,cash:price-.01}).result,'poor');
    const paid=act(market,'pump',{id,cash});
    cash-=price;
    assert.equal(paid.cash,cash);
    market=paid.state;
    assert.equal(act(market,'pump',{id,cash}).cash,cash);
  }
  assert.deepEqual(market.pumps,STATION_PUMP_UPGRADES.map(x=>x.id));
});
test('neighborhood customers require an open shop and one pump; old saves keep what they had',()=>{
  const state={shopOpened:true,pumps:[],neighborhood:false},price=STATION_NEIGHBORHOOD_PRICE;
  assert.equal(act(state,'neighborhood',{cash:price}).result,'pump-required');
  const ready={...state,pumps:['pump-a1']};
  const paid=act(ready,'neighborhood',{cash:price});
  assert.equal(paid.state.neighborhood,true);assert.equal(paid.cash,0);
  assert.equal(act(paid.state,'neighborhood',{cash:price}).result,'already');
  assert.deepEqual(restoreStationProgression({shopOpened:true}),{shopOpened:true,pumps:STATION_PUMP_UPGRADES.map(p=>p.id),neighborhood:true});
  assert.deepEqual(restoreStationProgression({shopOpened:true,progression:{}}),normalizeStationProgression());
});
