import test from 'node:test';
import assert from 'node:assert/strict';
import {checkoutApproachCandidates,checkoutStanceValid,checkoutHandReachable,checkoutPlacePose,checkoutVoiceCanHear} from '../son-cikis/checkout-contact.mjs';

const surface={minX:-1.1,maxX:1.1,minZ:-.32,maxZ:.32};
test('approach real edge and product; reject old waiting marker and wrong side even under rotation',()=>{
  for(const yaw of [0,Math.PI/2,Math.PI,-.41]){
    function point(x,z){return {x:4+x*Math.cos(yaw)+z*Math.sin(yaw),z:6-x*Math.sin(yaw)+z*Math.cos(yaw)};}
    for(const sign of [-1,1]){
      const q={queue:point(0,sign*1.45),counter:point(0,0),surface,yaw,target:point(-.55,0)};
      const poses=checkoutApproachCandidates(q);
      assert.ok(poses.length>=3);
      assert.equal(checkoutStanceValid({...q,person:q.queue}),false);
      assert.equal(checkoutStanceValid({...q,person:point(0,-sign*.70)}),false);
      assert.ok(poses.every(person=>checkoutStanceValid({...q,person})&&checkoutHandReachable(person,q.target,1.05)));
      assert.ok(Math.hypot(poses[0].x-q.target.x,poses[0].z-q.target.z)<.73);
    }
  }
});
test('placement flexes at reachable contact, holds during transfer, and resets without a snap',()=>{
  for(const gap of [0,.16,.55]){
    const a=checkoutPlacePose(.57,gap),b=checkoutPlacePose(.63,gap),c=checkoutPlacePose(1,gap);
    assert.equal(a.reach,1);assert.equal(b.reach,1);
    assert.ok(a.drop>=.085&&a.drop<.19&&a.pitch<.37);
    assert.equal(c.reach,0);assert.equal(c.drop,0);
    assert.ok(checkoutPlacePose(.30,gap).reach>0&&checkoutPlacePose(.30,gap).reach<1);
  }
});
test('checkout voice rejects far audience and occlusion while hearing either side of register',()=>{
  const source={x:10,z:10};
  assert.equal(checkoutVoiceCanHear(source,{x:14,z:10}),true);
  assert.equal(checkoutVoiceCanHear(source,{x:15,z:10}),false);
  assert.equal(checkoutVoiceCanHear(source,{x:10,z:11},()=>false),false);
});
