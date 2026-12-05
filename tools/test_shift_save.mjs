import assert from 'node:assert/strict';
import {test} from 'node:test';
import {shiftResumeMode,SHIFT_SAVE_KEY,SHIFT_SAVE_VERSION,cleanShiftSave,readShiftSave,writeShiftSave,shiftSaveBlocker} from '../son-cikis/shift-save.mjs';
const state=()=>({
  version:SHIFT_SAVE_VERSION,savedAt:1700000000000,
  player:{position:{x:1,y:0,z:2},yaw:.5,pitch:-.2,character:'office-worker',color:'#012AbC'},
  world:{cash:321.5,stock:2,served:7,shopOpened:true,generatorFound:false,
    shelfLayout:{installed:['a','b'],available:1},shelves:[
      {id:'a',products:[{slot:1,kind:'product-bag'}]},{id:'b',products:[]}],
    crates:[{id:'crate-a',kind:'product-box',position:{x:5,y:0,z:1},yaw:.8,items:['product-box','product-bottle']},
      {id:'empty',kind:'product-bag',position:{x:9,y:0,z:4},yaw:.8,items:[]}],
    supplier:{box:2,bag:1,bottle:0},redCar:{x:14,z:3,yaw:1,fuel:12.1},
    doors:{store:true,staff:false,garage:true}
  }
});
const storage=()=>{
  const values=new Map();
  return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v)};
};
test('save round trip preserves market, partial and empty cartons, character and parked car',()=>{
  const s=storage();assert.equal(readShiftSave(s).status,'empty');
  const draft=state();
  const write=writeShiftSave(s,draft,null);
  assert.equal(write.status,'ok');
  const loaded=readShiftSave(s);
  assert.equal(loaded.status,'ok');draft.player.color='#012abc';
  assert.deepEqual(loaded.data,draft);
});
test('another tab or a new shift cannot silently replace an earlier save',()=>{
  const s=storage();
  const first=writeShiftSave(s,state(),null);
  const second=state();second.world.cash=10;
  assert.equal(writeShiftSave(s,second,null).status,'conflict');
  assert.equal(writeShiftSave(s,second,'old').status,'conflict');
  assert.equal(readShiftSave(s).data.world.cash,321.5);
  assert.equal(writeShiftSave(s,second,first.raw).status,'ok');
});
test('malformed, duplicate or incompatible records fail without replacing good data',()=>{
  const s=storage();
  s.setItem(SHIFT_SAVE_KEY,'{bad');
  assert.equal(readShiftSave(s).status,'corrupt');
  const first=writeShiftSave(s,state(),'{bad');
  const bad=state();bad.world.crates[0].items.push('unknown');
  assert.equal(writeShiftSave(s,bad,first.raw).status,'invalid');
  assert.equal(readShiftSave(s).data.world.crates[0].items.length,2);
  const duplicate=state();
  duplicate.world.shelves[0].products.push({slot:1,kind:'product-box'});
  assert.equal(cleanShiftSave(duplicate),null);
  const old=state();old.version++;
  assert.equal(cleanShiftSave(old),null);
});
test('storage security or quota failures are safe and explicit',()=>{
  const s={getItem(){throw new Error('SecurityError');}};
  assert.equal(readShiftSave(s).status,'unavailable');
  assert.equal(writeShiftSave({getItem:()=>null,setItem(){throw new Error('QuotaExceededError');}},state(),null).status,'unavailable');
});
test('only parked host or solo sessions without transient interactions are safe',()=>{
  const ready={started:true,parked:true};
  assert.equal(shiftSaveBlocker(ready),'');
  assert.equal(shiftSaveBlocker({...ready,guest:true}),'guest');
  assert.equal(shiftSaveBlocker({...ready,parked:false}),'start');
  for(const [flag,reason] of [['delivery','delivery'],['theft','theft'],['checkout','customer'],['customer','customer'],
    ['carrying','holding'],['riding','car'],['fueling','car'],['panel','panel']]){
    assert.equal(shiftSaveBlocker({...ready,[flag]:true}),reason);
  }
});

test('a bought guard dog survives reload and legacy saves without a dog stay readable',()=>{
  const saved=state();
  assert.equal(Object.hasOwn(cleanShiftSave(saved).world,'guardDog'),false);
  saved.world.guardDog=true;
  const s=storage();
  assert.equal(writeShiftSave(s,saved,null).status,'ok');
  assert.equal(readShiftSave(s).data.world.guardDog,true);
  saved.world.guardDog='true';
  assert.equal(cleanShiftSave(saved),null);
});

test('old saves still open, while new host saves remember the room mode without an obsolete code',()=>{
  const legacy=state();
  assert.equal(shiftResumeMode(cleanShiftSave(legacy)),'solo');
  assert.equal(shiftResumeMode(cleanShiftSave(legacy),'host'),'host');
  const room=state();room.mode='host';room.roomCode='ABC123';
  const s=storage();assert.equal(writeShiftSave(s,room,null).status,'ok');
  const reopened=readShiftSave(s).data;
  assert.equal(shiftResumeMode(reopened),'host');
  assert.equal(shiftResumeMode(reopened,'solo'),'solo');
  assert.equal(Object.hasOwn(reopened,'roomCode'),false);
  room.mode='guest';assert.equal(cleanShiftSave(room),null);
});
