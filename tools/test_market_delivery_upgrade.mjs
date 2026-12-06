import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalizeStationProgression,restoreStationProgression,stationProgressionAction,MARKET_DELIVERY_UNLOCK_PRICE} from '../son-cikis/station-progression.mjs';
import {paintDepotMonitor} from '../son-cikis/depot-monitor-ui.mjs';

test('delivery is a one-time growth purchase and an existing hired courier unlocks a legacy save',()=>{
  const buy=(state,cash)=>stationProgressionAction(state,{action:'delivery-service',cash});
  const cash=MARKET_DELIVERY_UNLOCK_PRICE;
  assert.equal(buy({},cash).result,'closed');
  const market={shopOpened:true,pumps:[],neighborhood:false};
  assert.equal(buy(market,cash-1).result,'poor');
  const paid=buy(market,cash);
  assert.deepEqual(paid,{state:{...market,deliveryService:true},result:'bought',cash:0});
  assert.deepEqual(normalizeStationProgression(paid.state),paid.state);
  assert.deepEqual(restoreStationProgression({progression:paid.state}),paid.state);
  assert.deepEqual(buy(paid.state,cash),{state:paid.state,result:'already',cash});
  assert.equal(restoreStationProgression({progression:market,marketCourierHired:true}).deliveryService,true);
  assert.equal(restoreStationProgression({progression:market,marketCourierHired:false}).deliveryService,undefined);
});

test('Growth button requires money, open shop and owner, and disappears as a purchase when active',()=>{
  const ctx=new Proxy({},{get:()=>()=>{}});
  const draw=(other={})=>paintDepotMonitor(ctx,{cash:900,tab:'growth',marketDeliveryUnlockPrice:900,
    stationProgress:{shopOpened:true,pumps:[]},...other}).some(b=>b.action==='station-delivery-service');
  assert.equal(draw(),true);
  assert.equal(draw({guest:true}),false);
  assert.equal(draw({cash:899}),false);
  assert.equal(draw({stationProgress:{shopOpened:false}}),false);
  assert.equal(draw({stationProgress:{shopOpened:true,deliveryService:true}}),false);
});
