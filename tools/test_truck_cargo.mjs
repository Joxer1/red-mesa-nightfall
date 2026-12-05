import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {truckBedCanUnload,truckCargoSlot,truckRearCanReach,removeTruckBedId} from '../son-cikis/truck-cargo.mjs';
const html=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
function fn(name){
  const f=html.match(new RegExp('^function '+name+'\\([\\s\\S]*?^}', 'm'));
  assert.ok(f,name);return f[0];
}
test('only a parked truck with an open tailgate offers cargo; the cab cannot claim',()=>{
  for(const mode of ['truck_arriving','truck_departing','idle'])assert.ok(!truckBedCanUnload(mode,1));
  for(const mode of ['garage_opening','courier_loading','courier_to_bay','courier_placing','courier_returning'])
    assert.ok(truckBedCanUnload(mode,.8));
  assert.ok(!truckBedCanUnload('garage_opening',.2));
  assert.ok(truckRearCanReach({x:0,z:-3.4}));
  assert.ok(!truckRearCanReach({x:0,z:1.3}));
  assert.ok(!truckRearCanReach({x:0,z:-8}));
});
test('taking one id leaves other visual bed slots and cannot claim the same id twice',()=>{
  const cargo=Array.from({length:4},(_,i)=>({id:'delivery-'+i,slot:truckCargoSlot(i)}));
  const kept=cargo[2];
  assert.equal(removeTruckBedId(cargo,'delivery-1',x=>x.id).id,'delivery-1');
  assert.equal(removeTruckBedId(cargo,'delivery-1',x=>x.id),null);
  assert.equal(cargo[1],kept);
  assert.notEqual(truckCargoSlot(0).y,truckCargoSlot(9).y);
});
test('taking the courier reaching target immediately queues the next carton',()=>{
  const a={id:'a',parent:{remove(){}}},b={id:'b',parent:{remove(){}}};
  const state={truckCargoItems:[a,b],loadingParcel:a,loadingGrabbed:false,
    phase:'courier_loading',assisted:0,delivered:0};
  let next=0,leave=0;
  const claim=runInNewContext('('+fn('claimTruckCargo')+')',{
    staffDeliveryState:state, nearestTruckCargo:(_,id)=>state.truckCargoItems.find(x=>x.id===id),
    truckCargoData:p=>({id:p.id}),removeTruckBedId, truckCargoId:p=>p.id,
    updateTruckUnloadingDebug(){},beginStaffCourierTrip(){next++;},finishStaffDeliveryDeparture(){leave++;}
  });
  assert.equal(claim('a',{}).id,'a');
  assert.equal(claim('a',{}),null);
  assert.equal(state.loadingParcel,null);
  assert.equal(state.delivered,1);
  assert.equal(state.assisted,1);
  assert.equal(state.truckCargoItems[0],b);
  assert.equal(next,1);
  assert.equal(leave,0);
});
test('courier finalization converts actual drop props, not the full paid order',()=>{
  const final=fn('finalizeStaffStockProducts');
  assert.match(final,/state\.dropProps\.map/);
  assert.match(final,/state\.stockFinalized=true/);
  assert.doesNotMatch(final,/staffStockPendingKinds\.slice|createStockSupply/);
  assert.match(html,/bedIds:courier\.truckCargoItems\.map\(truckCargoId\)/);
});
