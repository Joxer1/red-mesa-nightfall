import {shelfSlotLimit,chooseShelfStockSlot} from '../son-cikis/market-shelf-face.mjs';
import {remoteStockPose,STOCK_TAKE_CONTACT,STOCK_PLACE_CONTACT} from "../son-cikis/rig-contact.mjs";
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
    {STOCK_TAKE_CONTACT,STOCK_PLACE_CONTACT,THREE:{Vector3,MathUtils:{clamp:(v,l,h)=>Math.max(l,Math.min(h,v))}}});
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
  const choose=runInNewContext('('+production('nextAvailableShelfSlot')+')',{shelfSlotLimit,chooseShelfStockSlot,stockFaceAt:()=>1,thiefReservedSlot:()=>false,customerShelfSlotReserved:()=>false});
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

test('host preserves the animated shelf slot if it is still free',()=>{
  const choose=runInNewContext('('+production('nextAvailableShelfSlot')+')',{
    shelfSlotLimit,chooseShelfStockSlot,stockFaceAt:()=>1,thiefReservedSlot:(_s,slot)=>slot===3,customerShelfSlotReserved:()=>false
  });
  const shelf={generatedProducts:[{userData:{sharedShelfSlot:2}}]};
  assert.equal(choose(shelf,4),4);
  assert.equal(choose(shelf,2),0);
  assert.equal(choose(shelf,3),0);
  assert.equal(choose(shelf,'4'),0);
});

test('a late pending packet cannot undo an accepted handoff or its shelf slot',()=>{
  const {acceptRemoteAction}=gestures(),remote={};
  const place={token:1,type:'place-product',duration:.48,productKind:'product-bottle'};
  acceptRemoteAction(remote,{...place,progress:0,handoff:'waiting',targetWorld:{x:0,y:1,z:0}},1000);
  acceptRemoteAction(remote,{...place,progress:.66,handoff:'done',targetWorld:{x:.3,y:1,z:0}},1330);
  acceptRemoteAction(remote,{...place,progress:.5,handoff:'waiting',targetWorld:{x:0,y:1,z:0}},1340);
  assert.equal(remote.action.handoff,'done');
  assert.equal(remote.action.productKind,'product-bottle');
  assert.equal(remote.action.targetWorld.x,.3);
});

test('the same item is transferred at the reach, not at an early state packet',()=>{
  const take={type:'take-product',handoff:'done'},place={type:'place-product',handoff:'done'};
  assert.equal(remoteStockPose(take,STOCK_TAKE_CONTACT-.01,true).holding,false);
  assert.equal(remoteStockPose(take,STOCK_TAKE_CONTACT,false).holding,true);
  assert.equal(remoteStockPose(place,STOCK_PLACE_CONTACT-.01,false).holding,true);
  assert.equal(remoteStockPose(place,STOCK_PLACE_CONTACT,true).holding,false);
  assert.equal(remoteStockPose(place,STOCK_PLACE_CONTACT,true).reach,1);
});

test('waiting or rejected placement does not flicker the held item',()=>{
  for(const handoff of ['waiting','failed']){
    const place={type:'place-product',handoff};
    for(const t of [0,.3,STOCK_PLACE_CONTACT,.8,1]){
      const frame=remoteStockPose(place,t,true);
      assert.equal(frame.holding,true);
      assert.equal(frame.handoffMix,0);
    }
  }
  assert.equal(remoteStockPose({type:'take-product',handoff:'waiting'},.9,false).holding,false);
});

test('starting a product reach does not interrupt the separate carton lift',()=>{
  const {acceptRemoteAction}=gestures(),remote={};
  acceptRemoteAction(remote,{token:5,type:'lift-crate',duration:.48,progress:.1},1000);
  acceptRemoteAction(remote,{token:6,type:'take-product',duration:.36,progress:.1},1090);
  assert.equal(remote.action.type,'take-product');
  assert.equal(remote.stockCartonLift.startedAt,952);
  assert.equal(remote.stockCartonLift.duration,.48);
});

test('a slow client does not finish the shelf reach before its handoff',()=>{
  const {acceptRemoteAction,updateRemoteActionProgress}=gestures(),remote={};
  const place={token:1,type:'place-product',duration:.48,handoff:'waiting'};
  acceptRemoteAction(remote,{...place,progress:.23},1000);
  updateRemoteActionProgress(remote,1400);
  assert.ok(remote.actionProgress>.23&&remote.actionProgress<STOCK_PLACE_CONTACT);
  acceptRemoteAction(remote,{...place,progress:.65,handoff:'done'},1420);
  assert.equal(remote.action.handoff,'done');
  assert.ok(remote.actionProgress>=STOCK_PLACE_CONTACT);
  updateRemoteActionProgress(remote,2050);
  assert.equal(remote.action,null);
});
