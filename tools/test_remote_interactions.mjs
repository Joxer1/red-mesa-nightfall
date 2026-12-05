import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
const source=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
function production(name){
  const expression=new RegExp('^function '+name+'\\([\\s\\S]*?^}', 'm');
  const match=source.match(expression);
  assert.ok(match,name);
  return match[0];
}
function gestures(){
  class Vector3 {constructor(x,y,z){ Object.assign(this,{x,y,z}); }}
  return runInNewContext(production('acceptRemoteAction')+'\n'+
    production('updateRemoteActionProgress')+'\n({acceptRemoteAction,updateRemoteActionProgress})',
    {THREE:{Vector3,MathUtils:{clamp:(v,l,h)=>Math.max(l,Math.min(h,v))}}});
}
test('delayed packets cannot rewind a reach or restore a released item',()=>{
  const {acceptRemoteAction,updateRemoteActionProgress}=gestures(),remote={};
  const place={token:5,type:'place-product',duration:0.34,targetWorld:{x:0,y:1,z:2}};
  acceptRemoteAction(remote,{...place,progress:0},1000);
  updateRemoteActionProgress(remote,1240);
  assert.ok(remote.actionProgress>0.62);
  acceptRemoteAction(remote,{...place,progress:0.2,targetWorld:null},1250);
  assert.ok(remote.actionProgress>0.62);
  assert.equal(remote.action.targetWorld.y,1);
  updateRemoteActionProgress(remote,1400);
  acceptRemoteAction(remote,{...place,progress:0.5},1420);
  assert.equal(remote.action,null,'finished gesture must not start a second time');
  acceptRemoteAction(remote,{...place,token:4},1430);
  assert.equal(remote.actionToken,5);
});
test('a new gesture gets its own clock and does not inherit placement progress',()=>{
  const {acceptRemoteAction}=gestures(),remote={};
  acceptRemoteAction(remote,{token:4,duration:0.34,progress:0.85},1000);
  acceptRemoteAction(remote,{token:5,duration:0.24,progress:0,type:'take-product'},1050);
  assert.equal(remote.action.type,'take-product');
  assert.equal(remote.actionProgress,0);
});
test('the previous sampled pose is restored even when the mixer skips a constant bone track',()=>{
  const value=n=>({n,clone(){return value(this.n);},copy(v){this.n=v.n;}});
  const bone={quaternion:value(7),position:value(11)};
  const remote={bones:{leftLeg:bone},head:bone};
  const {captureRemoteMixerPose,restoreRemoteMixerPose}=runInNewContext(
    production('captureRemoteMixerPose')+'\n'+production('restoreRemoteMixerPose')+
    '\n({captureRemoteMixerPose,restoreRemoteMixerPose})');
  captureRemoteMixerPose(remote);
  bone.quaternion.n=88; bone.position.n=99;
  restoreRemoteMixerPose(remote);
  assert.equal(bone.quaternion.n,7);
  assert.equal(bone.position.n,11);
  assert.equal(remote.mixerPose.length,1);
});
test('host selects an actual empty slot even if another player just used the requested slot',()=>{
  const choose=runInNewContext('('+production('nextAvailableShelfSlot')+')',{PRODUCTS_PER_SHELF:6,thiefReservedSlot:()=>false,customerShelfSlotReserved:()=>false});
  const shelf={generatedProducts:[0,2,3,4,5].map(sharedShelfSlot=>({userData:{sharedShelfSlot}}))};
  assert.equal(choose(shelf),1);
  shelf.generatedProducts.push({userData:{sharedShelfSlot:1}});
  assert.equal(choose(shelf),-1);
});
test('a rejected shelf placement restores the original held product',()=>{
  const product={visible:false,parent:{remove(){assert.fail('rejected placement removed held item');}}};
  const hands={pendingShelfPlacement:{token:7,product},queuedE:3};
  const state={carryingBox:true};
  const settle=runInNewContext('('+production('settleGuestShelfPlacement')+')',{
    firstPersonHands:hands, playerRig:{carriedProduct:product},shiftState:state,
    performance:{now:()=>100},updateShiftHud:()=>{},interactionToastText:'',interactionToastUntil:0
  });
  settle(6,true);
  assert.ok(hands.pendingShelfPlacement,'stale acknowledgements are ignored');
  settle(7,false);
  assert.equal(hands.pendingShelfPlacement,null);
  assert.equal(hands.queuedE,0);
  assert.ok(product.visible);
  assert.ok(state.carryingBox);
});
