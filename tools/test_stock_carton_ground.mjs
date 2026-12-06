import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {stockCartonFloorY,STOCK_CARTON_FLOOR_GAP} from '../son-cikis/stock-carton-ground.mjs';
const src=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const near=(a,b)=>Math.abs(a-b)<1e-7;

test('flat and raised surfaces place the bottom flush, with a small anti-flicker gap',()=>{
  for(const floor of [0,.162,.205,1.2,-.12])
    assert.ok(near(stockCartonFloorY(5,-7,0,()=>floor),floor+STOCK_CARTON_FLOOR_GAP));
});
test('evaluate the placed yaw-rotated footprint before crossing a floor edge or ridge',()=>{
  const lip=(x,z)=>x>.4?.162:0;
  assert.ok(near(stockCartonFloorY(0,0,0,lip),.165));
  assert.ok(near(stockCartonFloorY(0,0,Math.PI/2,lip),.003));
  const rise=(x,z)=>x*.22-z*.13;
  assert.ok(near(stockCartonFloorY(0,0,0,rise),.46*.22+.36*.13+.003));
  const midpoint=(x,z)=>Math.abs(x)<.06&&z>.28?.16:0;
  assert.ok(near(stockCartonFloorY(0,0,0,midpoint),.163));
});

test('normalization corrects old packets/saves but keeps real pallet slots, not the floor below them',()=>{
  const body=src.match(/^function groundedStockCrateData\([\s\S]*?^}/m)[0];
  class Vec {
    constructor(x,y,z){Object.assign(this,{x,y,z});}
  }
  const worldMapRoot={localToWorld(p){p.x+=8;p.z-=3;p.y+=1;return p;},
    worldToLocal(p){p.x-=8;p.z+=3;p.y-=1;return p;}};
  // The normal market detector uses a full xyz radius, not just xz.
  const fn=runInNewContext('('+body+')',{THREE:{Vector3:Vec},worldMapRoot,staffRoomPosition:{},
    marketPalletIndex:p=>Math.hypot(p.x-9,p.y-1.33,p.z+2)<.135?0:-1,
    setStockCartonOnGround:p=>{p.y=1.165;return p;}});
  const pallet={position:{x:1,y:.33,z:1},yaw:Math.PI};
  assert.equal(fn(pallet),pallet);
  for(const y of [.01,-.3,.16]){
    const loose={position:{x:1,y,z:1},yaw:Math.PI,items:[]};
    const safe=fn(loose);
    assert.ok(near(safe.position.y,.165));
    assert.equal(safe.position.x,loose.position.x);
    assert.equal(safe.items,loose.items);
  }
  assert.equal(fn({position:{x:NaN,y:0,z:0}}),null);
});

test('both first-person set-down and room restores use one floor rule',()=>{
  assert.match(src,/function dropStockCrate\([\s\S]*?setStockCartonOnGround\(dropWorld,getViewYaw\(\)\)/);
  assert.match(src,/function createSharedStockCrateFromData\([\s\S]*?data=groundedStockCrateData\(data\)/);
  assert.match(src,/syncSharedStockCrates\(recoveredCrates\)/);
  assert.match(src,/syncSharedStockCrates\(world.stockCrates\)/);
});
