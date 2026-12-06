import assert from 'node:assert/strict';
import {test} from 'node:test';
import {shiftResumeMode,SHIFT_SAVE_KEY,SHIFT_SAVE_VERSION,cleanShiftSave,readShiftSave,writeShiftSave,shiftSaveBlocker,projectShiftInventory,listShiftSaves,createShiftSave,deleteShiftSave,isShiftSaveKey} from '../son-cikis/shift-save.mjs';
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
  return {get length(){return values.size;},key:i=>[...values.keys()][i]??null,
    getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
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
test('after intro, world events never prevent the host or solo player saving',()=>{
  const ready={started:true,parked:true};
  assert.equal(shiftSaveBlocker(ready),'');
  assert.equal(shiftSaveBlocker({...ready,guest:true}),'guest');
  assert.equal(shiftSaveBlocker({...ready,parked:false}),'start');
  assert.equal(shiftSaveBlocker({...ready,syncing:true}),'sync');
  for(const flag of ['delivery','theft','checkout','customer','carrying','riding','fueling','panel'])
    assert.equal(shiftSaveBlocker({...ready,[flag]:true}),'');
});
test('a checkpoint returns unpaid and stolen goods without touching live racks or duplicating cartons',()=>{
  const shelves=[{id:'rack',products:[{slot:0,kind:'product-bag'}]}];
  const stock=1, crates=[{id:'already'}];
  const returns=[{shelfId:'rack',slot:2,kind:'premium-box'},{shelfId:'rack',slot:0,kind:'premium-bag'}];
  const held=[{id:'already',kind:'product-box',items:[]},{id:'paid',kind:'premium-bottle',items:['premium-bottle']}];
  const projected=projectShiftInventory({shelves,crates,stock,returns,held,locate:i=>({position:{x:i,y:0,z:0},yaw:0})});
  assert.equal(projected.stock,2);
  assert.deepEqual(projected.shelves[0].products,[{slot:0,kind:'product-bag'},{slot:2,kind:'premium-box'}]);
  assert.equal(projected.crates.length,3);
  assert.deepEqual(projected.crates[2].items,['premium-bag']);
  assert.equal(shelves[0].products.length,1);
  assert.equal(crates.length,1);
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

test('saved world keeps unfinished cleaning, precise movable shelves and only individually purchased pumps',()=>{
  const draft=state();
  const id=draft.world.shelfLayout.installed[0];
  draft.world.shelfLayout.poses={[id]:{x:-2.8,z:-18.1,turn:1}};
  draft.world.progression={shopOpened:true,pumps:['bogus','pump-b1','pump-b1'],neighborhood:false};
  draft.world.cleanup={version:1,enabled:true,cleaned:['depot-box-1','depot-box-1','not a spot!']};
  let result=cleanShiftSave(draft);
  assert.deepEqual(result.world.cleanup,{version:1,enabled:true,cleaned:['depot-box-1']});
  assert.deepEqual(result.world.progression,{shopOpened:true,pumps:['pump-b1'],neighborhood:false});
  assert.deepEqual(result.world.shelfLayout.poses,draft.world.shelfLayout.poses);
});
test('garage ownership and independent fuel survive a shift without allowing unowned models',()=>{
  const initial=state();
  initial.world.vehicleGarage={owned:['rally-hatch','utility-pickup','unknown','rally-hatch']};
  Object.assign(initial.world.redCar,{vehicleId:'utility-pickup',fuel:78,fuelByVehicle:{'station-sedan':7,'rally-hatch':65,'utility-pickup':78,'desert-suv':98}});
  const normalized=cleanShiftSave(initial);
  assert.deepEqual(normalized.world.vehicleGarage.owned,['station-sedan','rally-hatch','utility-pickup']);
  assert.equal(normalized.world.redCar.fuel,78);
  assert.deepEqual(normalized.world.redCar.fuelByVehicle,{'station-sedan':7,'rally-hatch':65,'utility-pickup':78});
  initial.world.redCar.vehicleId='desert-suv';
  const rejected=cleanShiftSave(initial);
  assert.equal(rejected.world.redCar.vehicleId,'station-sedan');
  assert.equal(rejected.world.redCar.fuel,7);
});

test('several save slots coexist with the original local save and are selectable independently',()=>{
  const s=storage(),legacy=writeShiftSave(s,state(),null);
  const a=createShiftSave(s,{...state(),slotName:' İlk vardiya '},()=> '111111111111');
  const second=state();second.world.cash=777;second.savedAt+=500;
  const b=createShiftSave(s,{...second,slotName:'Arkadaşlarla'},()=> '222222222222');
  assert.equal(a.status,'ok');assert.equal(b.status,'ok');
  assert.equal(readShiftSave(s).raw,legacy.raw);
  assert.equal(readShiftSave(s,a.key).data.slotName,'İlk vardiya');
  assert.equal(readShiftSave(s,b.key).data.world.cash,777);
  assert.deepEqual(listShiftSaves(s).slots.map(x=>x.key).sort(),[SHIFT_SAVE_KEY,a.key,b.key].sort());
  const changed=writeShiftSave(s,{...second,slotName:'Güncellendi'},a.raw,a.key);
  assert.equal(changed.status,'ok');assert.equal(readShiftSave(s,b.key).raw,b.raw);
});
test('deletion checks exactly the selected save, and a stale update cannot recreate it',()=>{
  const s=storage(),legacy=writeShiftSave(s,state(),null);
  const a=createShiftSave(s,state(),()=> '111111111111');
  const changed=writeShiftSave(s,{...state(),slotName:'Changed'},a.raw,a.key);
  assert.equal(deleteShiftSave(s,a.key,a.raw).status,'conflict');
  assert.equal(deleteShiftSave(s,a.key,changed.raw).status,'ok');
  assert.equal(readShiftSave(s,a.key).status,'empty');
  assert.equal(writeShiftSave(s,state(),changed.raw,a.key).status,'conflict');
  assert.equal(readShiftSave(s).raw,legacy.raw);
  assert.equal(deleteShiftSave(s,'unrelated',legacy.raw).status,'invalid');
  assert.equal(isShiftSaveKey('red-mesa.friends'),false);
});
test('slot creation never overwrites after a key collision or storage failure',()=>{
  const s=storage(),a=createShiftSave(s,state(),()=> '111111111111');
  assert.equal(createShiftSave(s,{...state(),slotName:'Tries overwrite'},()=> '111111111111').status,'conflict');
  assert.equal(readShiftSave(s,a.key).raw,a.raw);
  s.setItem=()=>{throw new Error('storage full');};
  assert.equal(createShiftSave(s,state(),()=> '222222222222').status,'unavailable');
  assert.equal(listShiftSaves(s).slots.length,1);
  assert.equal(listShiftSaves({get length(){throw new Error('no access');}}).status,'unavailable');
  s.removeItem=()=>{throw new Error('no access');};
  assert.equal(deleteShiftSave(s,a.key,a.raw).status,'unavailable');
});

test('durability round trips for each owned car and older saves still load unchanged',()=>{
  const raw=state();
  assert.equal(cleanShiftSave(raw).world.redCar.durability,undefined);
  raw.world.vehicleGarage={owned:['rally-hatch']};
  raw.world.redCar={...raw.world.redCar,vehicleId:'rally-hatch',durability:0,
    durabilityByVehicle:{'station-sedan':61,'rally-hatch':0,'utility-pickup':98}};
  const saved=cleanShiftSave(raw).world.redCar;
  assert.equal(saved.durability,0);
  assert.deepEqual(saved.durabilityByVehicle,{'station-sedan':61,'rally-hatch':0});
});
