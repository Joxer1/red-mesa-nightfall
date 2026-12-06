import test from 'node:test';
import assert from 'node:assert/strict';
import {acceptsShelfProduct,drinkShelfSupports,ownsShelfType,recoverMismatchedShelfStock,DRINK_SHELF_IDS,DRINK_SHELF_BUY} from '../son-cikis/market-shelf-types.mjs';
import {normalizeMarketFixtureLayout,marketFixtureAction} from '../son-cikis/market-fixture-placement.mjs';
import {supplierMayOrderStock} from '../son-cikis/store-economy.mjs';
const g={idPool:['shelf-0','shelf-1','shelf-2','shelf-3','shelf-4',...DRINK_SHELF_IDS],size:{halfX:.8,halfZ:.35},
  drinkSize:{halfX:1.55,halfZ:.44},sizeForId:id=>id.startsWith('drink')?g.drinkSize:g.size,
  regions:[{minX:-8,maxX:8,minZ:-8,maxZ:8}]};
test('two coolers own their inventory, price, placement size, removal and sale independent of food',()=>{
  const act=(layout,action,shelfType='drink',more={})=>marketFixtureAction(layout,{action,shelfType,canEdit:true,cash:500,actor:{x:0,z:1},...more},g);
  const a=act({available:1},'buy');assert.equal(a.cash,500-DRINK_SHELF_BUY);assert.equal(a.layout.drinkAvailable,1);
  assert.ok(supplierMayOrderStock({...a.layout,available:0}));
  assert.ok(ownsShelfType(a.layout,'drink'));
  const b=act(a.layout,'buy');assert.equal(b.layout.drinkAvailable,2);
  assert.equal(act(b.layout,'buy').code,'limit');assert.equal(b.layout.available,1);
  const wrong=act(b.layout,'install','drink',{pose:{x:7,z:1,turn:0},actor:{x:7,z:2}});
  assert.equal(wrong.code,'outside');
  const c=act(b.layout,'install','drink',{pose:{x:0,z:0,turn:0}});
  assert.equal(c.id,'drink-shelf-0');assert.equal(c.layout.available,1);assert.equal(c.layout.drinkAvailable,1);
  assert.equal(act(c.layout,'install','food',{pose:{x:1.7,z:0,turn:0}}).code,'blocked');
  const d=act(c.layout,'remove','food',{id:c.id});assert.equal(d.layout.drinkAvailable,2);assert.equal(d.layout.available,1);
  assert.equal(act(d.layout,'sell').layout.drinkAvailable,1);
  const pose={x:0,z:0,turn:0};
  const normalized=normalizeMarketFixtureLayout({available:12,drinkAvailable:12,installed:g.idPool,
    poses:Object.fromEntries(g.idPool.map(id=>[id,pose]))},g);
  assert.equal(normalized.installed.length,7);assert.equal(normalized.available,0);assert.equal(normalized.drinkAvailable,0);
});
test('every bottle type belongs in a cooler; migration boxes old goods without losing units',()=>{
  for(const kind of ['product-bottle','premium-bottle','drink-soda','drink-milk','drink-energy']){
    assert.equal(acceptsShelfProduct('drink',kind),true);
    assert.equal(acceptsShelfProduct('food',kind),false);
  }
  for(const kind of ['product-box','product-bag','premium-bag','premium-box']){
    assert.equal(acceptsShelfProduct('drink',kind),false);
    assert.equal(acceptsShelfProduct('food',kind),true);
  }
  const old=[{id:'shelf-0',products:[{slot:0,kind:'product-box'},{slot:2,kind:'premium-bottle'}]},
    {id:'shelf-1',products:[{slot:1,kind:'premium-bottle'}]}];
  const migrated=recoverMismatchedShelfStock(old);
  assert.equal(migrated.moved,2);assert.deepEqual(migrated.held,[{kind:'premium-bottle',items:['premium-bottle','premium-bottle']}]);
  assert.equal(old[0].products.length,2);assert.equal(migrated.shelves[0].products.length,1);
});
test('authored cooler supports preserve all six distinct points',()=>{
  const ids=[13,16,19,25,28,31],sockets=Object.fromEntries(ids.map(i=>['place_'+i,[i/10,1,0]]));
  assert.deepEqual(drinkShelfSupports(sockets).map(p=>p.x),ids.map(i=>i/10));
  assert.ok(drinkShelfSupports({}).every(p=>p===null));
});
