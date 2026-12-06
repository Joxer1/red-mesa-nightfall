import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {marketQueueTiming,newMarketQueue,marketWaitAdvance,marketCanAdmit,marketScheduleAdmission,marketQueueDue,marketFrontDue,marketCreateCue,marketQueuePacket,readMarketQueuePacket,marketComplaintPose,planMarketQueue,marketStep} from '../son-cikis/market-queue.mjs';
import {MARKET_QUEUE_CLIPS} from '../son-cikis/market-queue-clips.mjs';

test('market is moderately busy five days, calmer two; queue size stays bounded',()=>{
  assert.deepEqual(Array.from({length:14},(_,i)=>marketQueueTiming(i+1).max),[2,2,2,2,2,1,1,2,2,2,2,2,1,1]);
  const s=newMarketQueue();
  const options={enabled:true,active:true,day:1,max:2};
  assert.equal(marketCanAdmit(s,options),false);
  for(let i=0;i<72;i++)marketWaitAdvance(s,.2);
  assert.equal(marketCanAdmit(s,options),true);
  for(let i=0;i<2;i++)s.rows.push({id:i+1});
  assert.equal(marketCanAdmit(s,options),false);
  s.rows.pop();marketScheduleAdmission(s,1,()=>.5);
  assert.equal(marketCanAdmit(s,options),false);
  s.clock+=30;
  assert.equal(marketCanAdmit(s,options),true);
  assert.equal(marketCanAdmit(s,{...options,max:1}),false);
  assert.equal(marketCanAdmit(s,{...options,enabled:false}),false);
});
test('guest receives the same age, bounded rows and authored timed voice cue',()=>{
  const s=newMarketQueue();s.clock=50;
  const cue=marketCreateCue(s,'barista',12);
  s.rows=[{id:12,model:'barista',state:'complain',x:-4.2,z:-14,yaw:1.2,moving:false,cue}];
  s.clock+=1.6;
  const packet=marketQueuePacket(s),guest=readMarketQueuePacket(packet,2.5);
  assert.equal(guest.rows.length,1);
  assert.equal(guest.rows[0].cue.voice,'f');assert.equal(guest.rows[0].cue.key,cue.key);
  assert.ok(Math.abs(2.5-guest.rows[0].cue.at-1.6)<1e-7);
  assert.ok(guest.rows[0].cue.duration>4);
  for(const bad of [{model:'bad'},{yaw:NaN},{state:'teleport'},{x:Infinity}]){
    assert.equal(readMarketQueuePacket({rows:[{...packet.rows[0],...bad}]},3).rows.length,0);
  }
});
test('patience advances deterministically and prevents overlapping shouted departures',()=>{
  const s=newMarketQueue();s.clock=32;
  const queued={id:4,state:'queue',since:10};
  assert.equal(marketQueueDue(s,queued,1),false);
  assert.equal(marketFrontDue(s,'checkout-1',true,1),false);
  s.clock=140;
  assert.equal(marketQueueDue(s,queued,1),true);
  assert.equal(marketFrontDue(s,'checkout-1',true,1),true);
  const cue=marketCreateCue(s,'student',0,true);
  assert.equal(marketQueueDue(s,queued,1),false);
  assert.equal(marketFrontDue(s,'checkout-1',false,1),false);
  assert.ok(marketComplaintPose(.9,cue.duration).stance>.9);
  assert.equal(marketComplaintPose(cue.duration,cue.duration).stance,0);
});
test('queue positions and steps stay distinct with a blocked route and no teleport',()=>{
  const stand={x:-3.65,z:-17.6},aisle={x:-5.2,z:-14.25};
  const slots=planMarketQueue(stand,aisle,()=>true);
  assert.equal(slots.length,2);assert.ok(Math.hypot(slots[0].x-slots[1].x,slots[0].z-slots[1].z)>1.1);
  assert.deepEqual(planMarketQueue(stand,aisle,()=>false),[]);
  const row={x:0,z:4,yaw:0};
  assert.equal(marketStep(row,{x:0,z:0},.1,1.2),false);
  assert.equal(row.z,3.88);assert.ok(row.moving);
});
test('every complaint variant has local male and female audio and bounded sprite timings',()=>{
  for(const [key,clip] of Object.entries(MARKET_QUEUE_CLIPS)){
    assert.match(key,/^market_queue_depart_\d+$/);
    for(const sex of ['f','m']){
      const c=clip[sex][0];
      assert.ok(c.duration>1&&c.duration<8&&c.at<35);
      assert.ok(readFileSync(new URL('../son-cikis/assets/station-scenery/voices/'+c.bank+'.mp3',import.meta.url)).length>120000);
    }
  }
});
test('only promoted shopper requests an order; unpaid front exits through standard restitution',()=>{
  const page=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  assert.match(page,/function marketWaitPromote[\s\S]+?addCustomerCharacter\(null,\{row,avatar\}\)/);
  const complaint=page.split('function marketWaitStartFrontComplaint')[1].split('function marketWaitTick')[0];
  assert.match(complaint,/settleCustomerShopping\(customer,true\)/);
  assert.match(complaint,/clearCheckoutOrderProducts\(\);shiftState.order=null/);
  assert.doesNotMatch(complaint,/recordSale|confirmCashPayment|shiftState.cash/);
  assert.match(page,/marketWaitSync\(world.marketWaiting\)/);
});
