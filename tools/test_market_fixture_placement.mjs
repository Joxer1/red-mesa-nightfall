import test from 'node:test';
import assert from 'node:assert/strict';
import {SHOP_SHELF_BUY,SHOP_SHELF_SELL} from '../son-cikis/shop-shelves.mjs';
import {marketFixtureAim,marketFixtureAction,marketPlacementValid,normalizeMarketFixtureLayout,palletBoxPose,nextPalletBoxSlot,palletBoxCanTake} from '../son-cikis/market-fixture-placement.mjs';
const base={size:{halfX:.75,halfZ:.38},regions:[{minX:-4,maxX:4,minZ:-4,maxZ:4}],
  blockers:[{minX:2.5,maxX:2.8,minZ:-1,maxZ:1}],
  corridors:[{minX:-4,maxX:4,minZ:2.3,maxZ:3.2}],
  idPool:['shelf-1','shelf-2','shelf-3','shelf-4','shelf-5'],
  legacyPoses:{'shelf-old':{x:-3,z:-3,turn:0}}};
const actor={x:0,z:1.3};
const act=(input,a,g=base)=>marketFixtureAction(input,{cash:200,canEdit:true,actor,...a},g);
test('migrates original IDs and positions; one shelf count includes depot and installed units',()=>{
  const old=normalizeMarketFixtureLayout({installed:['shelf-old','shelf-old','Bogus'],available:10},base);
  assert.deepEqual(old,{installed:['shelf-old'],poses:{'shelf-old':{x:-3,z:-3,turn:0}},available:4});
  assert.equal(act(old,{action:'buy'}).code,'limit');
  const bought=act({installed:[],available:0},{action:'buy'});
  assert.equal(bought.cash,200-SHOP_SHELF_BUY);
  assert.equal(bought.layout.available,1);
  assert.equal(act(bought.layout,{action:'sell',cash:bought.cash}).cash,200-SHOP_SHELF_BUY+SHOP_SHELF_SELL);
});
test('inventory identity survives move; host rejects unauthorized, unreachable, busy, and corrupt actions without side effects',()=>{
  const result=act({available:1},{action:'install',pose:{x:.21,z:0,turn:2}});
  assert.equal(result.code,'install');assert.equal(result.id,'shelf-1');assert.equal(result.layout.poses['shelf-1'].x,.2);
  const moving=act(result.layout,{action:'move',id:'shelf-1',pose:{x:1,z:0,turn:1}});
  assert.equal(moving.code,'move');
  assert.equal(moving.id,result.id);
  assert.equal(moving.layout.available,0);
  for(const [over,code] of [[{canEdit:false},'invalid'],[{actor:{x:-100,z:0}},'distance'],[{isBusy:()=>true},'in-use'],[{pose:{x:NaN,z:0,turn:0}},'invalid'],[{pose:{x:0,z:0,turn:4}},'invalid']]){
    const r=act(result.layout,{action:'move',id:'shelf-1',pose:{x:1,z:0,turn:1},...over});
    assert.equal(r.code,code);
    assert.deepEqual(r.layout,result.layout);
    assert.equal(r.cash,200);
  }
});
test('position, rotation and collisions honor fixed fixtures, patrons, floor and corridor',()=>{
  const check=(x,z,turn=0,geom=base)=>marketPlacementValid({x,z,turn},geom).code;
  assert.equal(check(0,0),'ok');
  assert.equal(check(3.7,0),'outside');
  assert.equal(check(3.5,0,1),'ok');
  assert.equal(check(2.5,0),'blocked');
  assert.equal(check(0,2.5),'blocked');
  assert.equal(check(0,0,0,{...base,actors:[{x:0,z:.4}]}),'occupied');
  assert.equal(check(0,0,0,{...base,fixtures:[{x:0,z:0,halfX:.3,halfZ:.3}]}),'blocked');
});
test('narrow path is retained and a static path seal is rejected',()=>{
  const g={size:{halfX:.75,halfZ:.38},regions:[{minX:-3,maxX:3,minZ:-1,maxZ:1}],route:{
    area:{minX:-3,maxX:3,minZ:-.8,maxZ:.8},links:[{from:{x:-2,z:0},to:{x:2,z:0}}],step:.2,radius:.32}};
  assert.equal(marketPlacementValid({x:0,z:0,turn:1},g).code,'path');
  assert.equal(marketPlacementValid({x:0,z:.5,turn:0},g).code,'ok');
});
test('ten pallet poses are each supported or on deck; no eleventh carton',()=>{
  const ten=Array.from({length:10},(_,i)=>palletBoxPose(i));
  assert.equal(new Set(ten.map(p=>[p.x,p.y,p.z].join(','))).size,10);
  assert.equal(palletBoxPose(10),null);
  for(const box of ten.slice(6)){
    const below=ten[box.support];assert.equal(below.x,box.x);assert.equal(below.z,box.z);assert.ok(box.y>below.y);
  }
});

test('pallet refill uses a hole without moving IDs and keeps a stacked carton supported',()=>{
  assert.equal(nextPalletBoxSlot([0,1,3,4,5,6,8]),2);
  assert.equal(nextPalletBoxSlot(Array.from({length:10},(_,i)=>i)),-1);
  assert.equal(palletBoxCanTake(0,[0,1,6]),false);
  assert.equal(palletBoxCanTake(6,[0,1,6]),true);
  assert.equal(palletBoxCanTake(0,[0,1]),true);
  assert.equal(palletBoxCanTake(8,[0,1]),false);
});

test('floor aim follows real floor intersection and only clamps horizontal range',()=>{
  const eye={x:0,y:1.75,z:3};
  assert.deepEqual(marketFixtureAim(eye,{x:0,y:-.8,z:-.6},1),{x:0,z:1.8,turn:1});
  const far=marketFixtureAim(eye,{x:0,y:-.10,z:-.995},0);
  assert.ok(Math.abs(far.z+.6)<1e-9);
  assert.deepEqual(marketFixtureAim(eye,{x:0,y:.10,z:-.99},0),far);
  assert.equal(marketFixtureAim(eye,{x:0,y:NaN,z:-1},0),null);
});

test('routes let open floor be used while keeping the actual doorway and cashier connected',()=>{
  const area={minX:-6.68,maxX:6.68,minZ:-3.99,maxZ:4.15};
  const geometry={size:{halfX:1.2,halfZ:.45},regions:[area],
    corridors:[{minX:-1.04,maxX:1.04,minZ:2.74,maxZ:4.15}],
    blockers:[{x:3.8,z:-1.6,halfX:.30,halfZ:1.1},{x:-4.85,z:-3.8,halfX:1.55,halfZ:.44},
      {x:-1.4,z:3.6,halfX:.22,halfZ:.15}],
    route:{area,links:[{from:{x:0,z:3.55},to:{x:2.35,z:-1.6}}],
      radius:.32,step:.25}};
  const formerlyPaintedAisle={x:-3.7,z:1.25,turn:1};
  assert.equal(marketPlacementValid(formerlyPaintedAisle,geometry).code,'ok');
  assert.equal(marketPlacementValid({x:0,z:3.15,turn:0},geometry).code,'blocked');
  assert.equal(marketPlacementValid({x:3.80,z:-1.60,turn:0},geometry).code,'blocked');
  assert.equal(marketPlacementValid(formerlyPaintedAisle,{...geometry,actors:[{x:-3.7,z:1.25}]}).code,'occupied');
  // Front door's moving pane may be omitted from route geometry, but it is
  // still a real blocker for the destination itself.
  const frontBarrier={minX:-.70,maxX:.70,minZ:3.48,maxZ:3.59};
  assert.equal(marketPlacementValid(formerlyPaintedAisle,{...geometry,blockers:[...geometry.blockers,frontBarrier]}).code,'path');
  assert.equal(marketPlacementValid(formerlyPaintedAisle,{...geometry,blockers:[...geometry.blockers,frontBarrier],
    route:{...geometry.route,blockers:geometry.blockers}}).code,'ok');
});
