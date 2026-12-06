import {acceptsShelfProduct} from '../son-cikis/market-shelf-types.mjs';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {test} from 'node:test';
import assert from 'node:assert/strict';
const source=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const game=name=>{
  const result=source.match(new RegExp('^function '+name+'\\([\\s\\S]*?^}', 'm'));
  assert.ok(result,name);
  return result[0];
};
function system(names,scope){
  runInNewContext(names.map(game).join('\n'),scope);
  return scope;
}
test('first valid thief punch releases exactly the stolen item; third collapses',()=>{
  const item={phase:'stolen',carrier:null},pos={x:1,z:2};
  const npc={instance:{getWorldPosition:()=>pos},phase:'escaping',hits:0};
  const t=system(['thiefDrop','thiefSetPhase','tryHitThief'],{
    marketThief:npc,stolenItem:item,THREE:{Vector3:class{}},inPunchArc:()=>true,
    punchLineBlocked:()=>false,collisionBoxes:[],thiefMode:()=>{},thiefNotice:()=>{},
    THEFT_HITS:3,THEFT_STUN_MS:1150
  });
  const player={x:1,z:3,yaw:0};
  assert.equal(t.tryHitThief(player,1000),true);
  assert.equal(item.phase,'dropped');assert.equal(item.x,1);
  assert.equal(t.tryHitThief(player,1005),false);
  item.phase='carried';item.carrier='guest';
  assert.equal(t.tryHitThief(player,1650),true);
  assert.equal(item.phase,'carried');assert.equal(item.carrier,'guest');
  assert.equal(t.tryHitThief(player,2300),true);
  assert.equal(npc.phase,'collapsed');
  assert.equal(npc.hits,3);
  assert.equal(t.tryHitThief(player,3000),false);
});
test('only one player can pick up, and only that player can restore the actual slot once',()=>{
  const item={serial:8,shelfId:'shelf',slot:1,kind:'product-box',phase:'dropped',x:0,z:0};
  const shelf={id:'shelf',x:3,z:0};
  const stock={stock:1};
  const placed=[];
  const t=system(['thiefDistance','stolenShelf','thiefReservedSlot','thiefCanInteract','thiefInteract'],{
    shelfInteractionPoints:[shelf],stolenItem:item,shiftState:stock,
    addSharedShelfProduct:(...args)=>{placed.push(args);return true;},
    syncShelfCompletion:()=>{},updateShiftHud:()=>{}
  });
  assert.ok(t.thiefReservedSlot(shelf,1));
  assert.equal(t.thiefInteract('pickup','a',{x:0,z:0},7),false);
  assert.equal(t.thiefInteract('pickup','a',{x:5,z:0},8),false);
  assert.ok(t.thiefInteract('pickup','a',{x:0,z:0},8));
  assert.equal(t.thiefInteract('pickup','b',{x:0,z:0},8),false);
  assert.equal(t.thiefInteract('return','b',{x:3,z:0},8),false);
  assert.ok(t.thiefInteract('return','a',{x:3,z:0},8));
  assert.equal(t.thiefInteract('return','a',{x:3,z:0},8),false);
  assert.deepEqual(placed,[['shelf','product-box',1]]);
  assert.equal(stock.stock,2);
  assert.equal(t.thiefReservedSlot(shelf,1),false);
});
test('guest shelf snapshot removes the stolen item instead of displaying a duplicate',()=>{
  const shelf={id:'shelf',type:'food',generatedProducts:[]};
  let detached=0;
  const product=slot=>({userData:{sharedShelfSlot:slot,sharedShelfKind:'product-box'},parent:{remove:()=>detached++}});
  shelf.generatedProducts=[product(0),product(1)];
  const scope=system(['syncSharedShelfProducts'],{shelfInteractionPoints:[shelf],acceptsShelfProduct,addSharedShelfProduct:()=>{}});
  scope.syncSharedShelfProducts([{id:'shelf',products:[{slot:1,kind:'product-box'}]}]);
  assert.equal(detached,1);
  assert.deepEqual(shelf.generatedProducts.map(p=>p.userData.sharedShelfSlot),[1]);
});

import {advanceThiefEscape,planThiefEscape,THIEF_ESCAPE_SPEED} from '../son-cikis/thief-escape.mjs';

test('outside escape bypasses a central obstacle and ends a full station away',()=>{
  const exit={x:0,z:7},normal={x:0,z:1};
  const blocked=(x,z)=>Math.abs(x)>42||z>70||(Math.abs(x)<5&&z>14&&z<25);
  const path=planThiefEscape(exit,normal,blocked);
  assert.ok(path.length>=1);
  assert.ok(Math.hypot(path.at(-1).x-exit.x,path.at(-1).z-exit.z)>=30);
  let position={...exit},step=0,distance=0;
  for(let frame=0;frame<800&&step<path.length;frame++){
    const prev={...position};
    const next=advanceThiefEscape(position,path,step,.02);
    step=next.step;
    assert.equal(blocked(position.x,position.z),false);
    const moved=Math.hypot(position.x-prev.x,position.z-prev.z);
    assert.ok(moved<=THIEF_ESCAPE_SPEED*.02+1e-9);
    distance+=moved;
  }
  assert.equal(step,path.length);
  assert.ok(distance>=30);
});

test('escape movement spends frame travel crossing a bend and ends exactly at the final mark',()=>{
  const position={x:0,z:0},waypoints=[{x:1,z:0},{x:1,z:2}];
  const next=advanceThiefEscape(position,waypoints,0,.3,5);
  assert.equal(next.step,1);assert.equal(next.done,false);
  assert.deepEqual(position,{x:1,z:.5});
  assert.equal(advanceThiefEscape(position,waypoints,next.step,1,5).done,true);
  assert.deepEqual(position,{x:1,z:2});
});
