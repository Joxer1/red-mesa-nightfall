import assert from 'node:assert/strict';
import {test} from 'node:test';
import {dealerActingFrame,dealerRouteLength,dealerWalkRoute,sampleDealerWalk,DEALER_TAP_BEAT} from '../son-cikis/dealership-performance.mjs';
import {dealerView,DEALER_BARGAIN_STYLES} from '../son-cikis/vehicle-dealership.mjs';

const block=(x0,x1,z0,z1)=>({
  corners:[x0-.36,x1+.36].flatMap(x=>[z0-.36,z1+.36].map(z=>({x,y:0,z}))),
  blocked(p){return p.x>x0-.27&&p.x<x1+.27&&p.z>z0-.27&&p.z<z1+.27;}
});
test('dealer avoids display cars and distinct planar plantings while walking around the selected bumper',()=>{
  const car=block(-2,2,-2,2),neighbour=block(4,6,0,2),planter=block(3,4,2.15,2.8);
  const start={x:-3,y:0,z:0},end={x:3,y:0,z:0};
  const path=dealerWalkRoute(start,end,{laneZ:3.35,minZ:-.10,maxZ:3.5,cars:[car,neighbour],obstacles:[planter]});
  assert(path?.length>=4);
  assert.deepEqual(sampleDealerWalk(path,0).position,start);
  assert.deepEqual(sampleDealerWalk(path,1).position,end);
  const total=dealerRouteLength(path);
  assert(total>6);
  for(let i=0;i<=150;i++){
    const {position}=sampleDealerWalk(path,i/150);
    assert([car,neighbour,planter].every(box=>!box.blocked(position)));
    assert(position.z>=-.1&&position.z<=3.5);
  }
  assert.equal(dealerWalkRoute(start,end,{laneZ:2,minZ:0,maxZ:2,cars:[car]}),null);
});
test('a stable brace precedes two hood touches and all contacts ease out before walking away',()=>{
  const marked=dealerActingFrame(DEALER_TAP_BEAT),second=dealerActingFrame(DEALER_TAP_BEAT+.33);
  assert.equal(marked.brace,1);assert.equal(marked.lean,1);assert.equal(marked.arm,1);
  assert.equal(marked.tapHeight,0);assert.equal(second.tapHeight,0);
  assert(marked.press>.99&&second.press>.99);
  assert.equal(marked.tapped,true);
  assert.equal(dealerActingFrame(DEALER_TAP_BEAT-.002).tapped,false);
  assert(dealerActingFrame(DEALER_TAP_BEAT-.11).tapHeight>.105);
  assert(dealerActingFrame(DEALER_TAP_BEAT-.001).tapHeight<.001);
  assert.equal(dealerActingFrame(7.38).brace,0);
  assert.equal(dealerActingFrame(7.38).lean,0);
  assert.equal(dealerActingFrame(7.38).arm,0);
});
test('selected host quote affects affordability and cannot spill to other cars or raise the list price',()=>{
  const a={id:'utility-pickup',price:13500},b={id:'rally-hatch',price:8500};
  const state={cash:12600,offer:{id:a.id,price:12400}};
  assert(dealerView(a,state).available);
  assert(!dealerView(a,{...state,offer:{id:a.id,price:13600}}).available);
  assert(!dealerView(a,{...state,offer:{id:b.id,price:1000}}).available);
  assert(!dealerView(a,{...state,offer:{id:a.id,price:0}}).available);
  assert(dealerView(b,state).available);
  assert.deepEqual(DEALER_BARGAIN_STYLES,['modest','firm','absurd']);
});
