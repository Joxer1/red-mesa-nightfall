import test from 'node:test';
import assert from 'node:assert/strict';
import {displayPixels,displayUV,paintPhonePos} from '../son-cikis/mobile-monitor.mjs';
import {paintDepotMonitor,depotMonitorButtonAt} from '../son-cikis/depot-monitor-ui.mjs';

function context(){
  const noop=()=>{};
  return new Proxy({getTransform:()=>({a:1.6,d:1})},{get:(o,k)=>o[k]??noop});
}
test('operator display uses device pixels, independent of adaptive scene resolution',()=>{
  assert.deepEqual(displayPixels(836,384,2),[1672,768]);
  assert.deepEqual(displayPixels(659,314,3),[1977,942]);
  const [w,h]=displayPixels(2200,1200,3);
  assert.ok(w<=4096&&w*h<5005000);
  const r={left:44,top:5,width:748,height:360};
  assert.deepEqual(displayUV(r,418,185),{x:.5,y:.5});
  assert.equal(displayUV(r,42,110),null);
  assert.equal(displayUV(r,44,368),null);
});
test('mobile POS only offers payment after all scans and keeps skipped products reachable',()=>{
  const items=Array.from({length:8},(_,i)=>({label:'Ürün '+i,price:5,scanned:i!==0&&i!==7}));
  const order={scanItems:items,scanned:6,change:10,paid:50,total:40};
  const draw=()=>paintPhonePos(context(),{order,money:String,change:10});
  let controls=draw();
  assert.ok(!controls.some(b=>b.action==='pay'));
  assert.equal(controls.find(b=>b.action==='scan').index,0);
  items[0].scanned=true;order.scanned++;
  assert.equal(draw().find(b=>b.action==='scan').index,7);
  items[7].scanned=true;order.scanned++;
  controls=draw();
  assert.deepEqual(controls.filter(b=>b.action==='cash').map(b=>b.value),[1,5,10,20,50]);
  for(const action of ['pay','reset','zoomOut'])assert.equal(controls.filter(b=>b.action===action).length,1);
  for(const b of controls)assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=1080&&b.y+b.h<=520);
});
test('touch targets on full-width depot cards match the original stock actions',()=>{
  for(const count of [2,3,4]){
    const state={tab:'products',products:Array.from({length:count},(_,id)=>({id,name:'Koli',price:1})),
      cash:500,totals:{cartons:1,total:10},maxCartons:10,cart:{0:1}};
    const phone=paintDepotMonitor(context(),state,true),original=paintDepotMonitor(context(),state);
    const id=({action,id,delta})=>[action,id,delta];
    assert.deepEqual(phone.map(id),original.map(id));
    for(const b of phone){
      assert.ok(b.x>=0&&b.y>=0&&b.x+b.w<=1024&&b.y+b.h<=768);
      assert.equal(depotMonitorButtonAt(phone,b.x+b.w/2,b.y+b.h/2),b);
    }
  }
});
