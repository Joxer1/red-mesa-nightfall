import {SUPPLIER_SHIPPING} from '../son-cikis/store-economy.mjs';
import {marketFixtureAction} from '../son-cikis/market-fixture-placement.mjs';
import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {SHOP_SHELF_BUY,SHOP_SHELF_SELL,normalizeShelfLayout,shelfLayoutAction} from '../son-cikis/shop-shelves.mjs';
const html=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const slotIds=['shelf-1','shelf-2','shelf-3'];
const initial={available:0,installed:[]};
function perform(layout,action,opts={}){
  return shelfLayoutAction(layout,{action,cash:500,slotIds,inReach:true,...opts});
}
test('new shift has no racks, and a shelf and three replenishment cartons fit the ₺500 budget',()=>{
  assert.match(html,/let shopShelfLayout=\{installed:\[\],available:0,poses:\{\}\}/);
  const carton=Math.min(...[...html.matchAll(/kind:'product-(?:bottle|bag|box)',name:[^\n]+?price:(\d+)/g)].map(match=>+match[1]));
  assert.ok(SHOP_SHELF_BUY+3*carton+SUPPLIER_SHIPPING<=500);
  assert.deepEqual(perform(initial,'buy'),{code:'buy',layout:{available:1,installed:[]},cash:500-SHOP_SHELF_BUY});
});
test('racks can be removed, moved to a second stable slot, and resold without duplicating value',()=>{
  let balance=500,layout=initial;
  const apply=(action,id)=>{const result=perform(layout,action,{id,cash:balance});
    assert.equal(result.code,action);layout=result.layout;balance=result.cash;};
  apply('buy');apply('install','shelf-2');apply('remove','shelf-2');apply('install','shelf-1');
  assert.deepEqual(layout,{available:0,installed:['shelf-1']});
  apply('remove','shelf-1');apply('sell');
  assert.deepEqual(layout,initial);
  assert.equal(balance,500-SHOP_SHELF_BUY+SHOP_SHELF_SELL);
  assert.equal(perform(layout,'sell').code,'no-shelf');
});
test('denies remote/blocked installs, duplicate slots, over-cap buys, and occupied or reserved rack removals',()=>{
  assert.equal(perform(initial,'buy',{cash:0}).code,'funds');
  const layout={available:1,installed:['shelf-1']};
  for(const opts of [{id:'fake'},{id:'shelf-2',inReach:false}])
    assert.equal(perform(layout,'install',opts).code,'distance');
  assert.equal(perform(layout,'install',{id:'shelf-2',occupied:true}).code,'blocked');
  assert.equal(perform(layout,'install',{id:'shelf-1'}).code,'already-installed');
  assert.equal(perform(layout,'remove',{id:'shelf-1',inUse:true}).code,'in-use');
  assert.equal(perform({...layout,available:2},'buy').code,'limit');
  assert.deepEqual(normalizeShelfLayout({available:99,installed:['shelf-1','shelf-1','fake']},slotIds),
    {available:2,installed:['shelf-1']});
});
test('host uses depot lock and reachable world slot; rejects stuffed and reserved racks without destroying products',()=>{
  const pick=name=>html.match(new RegExp('^function '+name+'\\([\\s\\S]*?^}', 'm'))?.[0];
  const slot={shelf:{id:'shelf-1',generatedProducts:[{}]},x:0,z:0,halfX:.45,halfZ:1.2};
  const remote={activity:'standing',target:{x:0,z:1.3}};
  const context={
    shopShelfSlots:new Map([[slot.shelf.id,slot]]),
    shopShelfLayout:{available:0,installed:[slot.shelf.id],poses:{'shelf-1':{x:0,z:0,turn:1}}},
    marketFixtureAction,marketCleanupRemaining:()=>0,marketShelfGeometry:()=>({size:{halfX:.45,halfZ:.62},idPool:['shelf-1']}),
    staffRoomMonitor:{},staffFirstStockReserve:()=>85,forecourt:null,stolenItem:null,shiftState:{cash:500},customerShelfInUse:()=>true,
    online:{monitorLocks:{depot:null},remotePlayers:new Map([['guest',remote]])},
    syncShopShelfLayout(){throw new Error('denied action should not mutate layout')},
    updateShiftHud(){},updateStaffStockMonitor(){}
  };
  const execute=runInNewContext(pick('shopShelfUsageLocked')+pick('shopShelfDistance')+pick('shopShelfAction')+'\nshopShelfAction',context);
  assert.equal(execute('buy','','guest'),'monitor');
  remote.target.x=4;
  assert.equal(execute('remove','shelf-1','guest'),'distance');
  remote.target.x=0;
  assert.equal(execute('remove','shelf-1','guest'),'in-use');
  slot.shelf.generatedProducts=[];
  assert.equal(execute('remove','shelf-1','guest'),'in-use');
  context.customerShelfInUse=()=>false;
  context.stolenItem={shelfId:'shelf-1',phase:'dropped'};
  assert.equal(execute('remove','shelf-1','guest'),'in-use');
  const usage=runInNewContext('('+pick('shopShelfUsageLocked')+')',context);
  assert.equal(usage(slot.shelf),true);
  context.stolenItem.phase='lost';
  assert.equal(usage(slot.shelf),false);
  context.stolenItem.phase='returned';
  assert.equal(usage(slot.shelf),false);
});
test('guest mirrors layout before product state and mobile uses the same world interaction',()=>{
  assert.match(html,/if\(world\.shelfLayout\)syncShopShelfLayout\(world\.shelfLayout\);\s*syncSharedShelfProducts/);
  assert.match(html,/sendSharedAction\('shop-shelf',\{action,id,pose,\.\.\..*shelfType/);
  assert.match(html,/\[ KULLAN \].*\[ E \]/);
  assert.match(html,/function tryInteract\(\)\s*{\s*interactWithWorld\(\)/);
  assert.match(html,/if\(item\.part==='shelf-unit'\)\{\s*registerShopShelfSlot\(item,entry,gltf\)/);
});
