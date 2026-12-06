import {test} from 'node:test';
import assert from 'node:assert/strict';
import {parkingPlan,createParkingShoppers} from '../son-cikis/parking-shoppers.mjs';
import {stationProgressionAction,normalizeStationProgression,restoreStationProgression,STATION_PARKING_PRICE} from '../son-cikis/station-progression.mjs';
import {paintDepotMonitor,depotMonitorButtonAt} from '../son-cikis/depot-monitor-ui.mjs';
const road={near:16,far:20,approach:10};
const home={id:'home',x:-70,z:33,width:9,porch:{x:-70,z:30},threshold:{x:-70,z:33},inside:{x:-70,z:34}};
const plan=parkingPlan({x:-6,z:-16},road,[home]);
const make=()=>createParkingShoppers({plan,models:['office-worker'],market:{x:-6,z:-9.25}});
test('parking is a one-time purchase that survives save/load and never unlocks in old saves',()=>{
 const buy=(state,cash)=>stationProgressionAction(state,{action:'parking',cash});
 assert.equal(buy({},2000).result,'closed');assert.equal(buy({shopOpened:true},1399).result,'poor');
 const result=buy({shopOpened:true},STATION_PARKING_PRICE);assert.equal(result.cash,0);assert.equal(result.state.parking,true);
 assert.equal(buy(result.state,2000).cash,2000);assert.equal(buy(result.state,2000).result,'already');
 assert.equal(normalizeStationProgression(result.state).parking,true);assert.equal(restoreStationProgression({progression:result.state}).parking,true);
 assert.equal(restoreStationProgression({shopOpened:true}).parking,undefined);
});
test('locked lot stays empty; paid shopper parks, shops, loads trunk and reaches their home',()=>{
 const sim=make();for(let i=0;i<1000;i++)sim.tick(.1,{enabled:false,admit:true});assert.equal(sim.snapshot().length,0);
 const seen=new Set();let id,returned=false,finished=false;
 for(let i=0;i<8000;i++){
  const rows=sim.tick(.1,{enabled:!id,admit:true});const row=rows.find(r=>!id||r.id===id);if(row){id??=row.id;seen.add(row.phase);}
  const visitor=sim.peek();if(visitor&&!returned){assert.equal(sim.take(visitor.id),true);assert.equal(sim.take(visitor.id),false);assert.equal(sim.returnToCar(visitor.id,{x:-6,z:-9.25,yaw:0},true),true);returned=true;}
  if(id&&!rows.some(r=>r.id===id)){finished=true;break;}
 }
 assert.ok(finished);for(const phase of ['arriving','alighting','walking','ready','returning','loading','boarding','homebound','home'])assert.ok(seen.has(phase),phase);
});
test('a closed shop turns a waiting visitor back without free goods; guests never spawn or advance',()=>{
 const sim=make();let row;
 for(let i=0;i<4000;i++){sim.tick(.1,{enabled:true,admit:true});row=sim.peek();if(row)break;}
 assert.ok(row);const snap=sim.snapshot();const mirror=make();mirror.sync(snap);mirror.tick(10,{enabled:true,admit:true,guest:true});assert.deepEqual(mirror.snapshot(),snap);
 sim.tick(.1,{enabled:false,admit:false});assert.equal(sim.peek(),undefined);assert.equal(sim.snapshot().find(r=>r.id===row.id).paid,false);
 mirror.sync([{...snap[0],car:{x:NaN,z:0,yaw:0}}]);assert.equal(mirror.snapshot().length,0);
 sim.reset();assert.equal(sim.snapshot().length,0);
});
test('all seven upgrades stay reachable without overlapping notices or each other',()=>{
 const ctx=new Proxy({},{get:()=>()=>{}}),state={tab:'growth',cash:9999,parkingPrice:1400,marketDeliveryUnlockPrice:900,neighborhoodPrice:1800,
 stationProgress:{shopOpened:true,pumps:['owned']},pumpUpgrades:[1,2,3,4].map(i=>({id:'p'+i,label:i,price:100}))};
 const pages=[0,1].map(growthPage=>paintDepotMonitor(ctx,{...state,growthPage}));
 assert.ok(pages[0].some(b=>b.action==='station-parking'));assert.ok(pages[1].some(b=>b.action==='station-delivery-service'));
 for(const buttons of pages)for(const b of buttons){assert.ok(b.y+b.h<=633||b.y>=666);assert.equal(depotMonitorButtonAt(buttons,b.x+b.w/2,b.y+b.h/2),b);}
 for(const extra of [{cash:1399},{guest:true},{stationProgress:{shopOpened:false}},{stationProgress:{shopOpened:true,parking:true}}])
 assert.equal(paintDepotMonitor(ctx,{...state,...extra}).some(b=>b.action==='station-parking'),false);
});
