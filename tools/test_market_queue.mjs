import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {marketQueueTiming,newMarketQueue,marketWaitAdvance,marketCanAdmit,marketScheduleAdmission,marketQueueDue,marketFrontDue,marketCreateCue,marketQueuePacket,readMarketQueuePacket,marketComplaintPose,planMarketQueue,marketStep,marketNextQuiet,marketWaitAngry,marketCanQueue,marketCountsForLane,marketQueueSafeTravel,marketQueueAdvanceRow,MARKET_QUEUE_SPEED,MARKET_QUEUE_READY_DELAY,MARKET_QUEUE_GAP} from '../son-cikis/market-queue.mjs';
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

test('three every ten checked-in shoppers silently time out after the normal patience window',()=>{
  const state=newMarketQueue();
  const groups=Array.from({length:5},()=>Array.from({length:10},()=>marketNextQuiet(state)));
  for(const group of groups)assert.equal(group.filter(Boolean).length,3);
  const row={state:'queue',id:1,since:0,quiet:true};
  assert.equal(marketWaitAngry(row),false);
  state.clock=40;assert.equal(marketQueueDue(state,row,1),false);
  state.clock=60;state.busyUntil=100;assert.equal(marketQueueDue(state,row,1),true);
});
test('a shelf unit is required for admission to the line and survives a bounded host snapshot',()=>{
  const state=newMarketQueue();
  const row={id:1,model:'barista',state:'to-shelf',x:4,z:5,yaw:0,moving:true,quiet:false};
  state.rows=[row];
  assert.ok(marketCountsForLane(row));assert.equal(marketCanQueue(row),false);
  row.shopping={picks:[{shelfId:'shop-shelf-a',slot:2,kind:'product-box'}],mode:'taking',taken:0,target:{x:2,y:1,z:3},actAt:performance.now()};
  assert.equal(marketCanQueue(row),false);
  row.shopping={...row.shopping,taken:1,mode:'carrying',target:null};
  row.state='queue';row.quiet=true;
  assert.ok(marketCanQueue(row));
  const packet=marketQueuePacket(state),reading=readMarketQueuePacket(packet,4).rows[0];
  assert.equal(reading.quiet,true);assert.ok(marketCanQueue(reading));
  assert.deepEqual(reading.shopping.picks,row.shopping.picks);
  for(const bad of [{slot:200},{kind:'../other'},{shelfId:''}]){
    const copy=structuredClone(packet);
    Object.assign(copy.rows[0].shopping.pick,bad);
    assert.equal(readMarketQueuePacket(copy,4).rows[0].shopping,null);
  }
  const copy=structuredClone(packet);copy.rows[0].cue=marketQueuePacket({...state,
    rows:[{...row,cue:marketCreateCue(state,row.model,row.id)}]
  }).rows[0].cue;
  assert.equal(readMarketQueuePacket(copy,4).rows[0].cue,null);
});

test('queue fills a newly free slot promptly, but waits outside an occupied or crossing slot',()=>{
  const spot={x:0,z:0};
  const make=()=>({x:0,z:1.15,yaw:Math.PI,state:'queue'});
  let row=make(),frames=0;
  for(;frames<20;frames++)if(marketQueueAdvanceRow(row,spot,.05,MARKET_QUEUE_SPEED.advance))break;
  assert.ok(frames<15,'a 1.15 m step now takes under 750 ms');
  assert.ok(Math.hypot(row.x,row.z)<.015);
  row=make();
  for(let i=0;i<24;i++)assert.equal(marketQueueAdvanceRow(row,spot,.1,MARKET_QUEUE_SPEED.advance,[spot]),false);
  assert.ok(Math.hypot(row.x,row.z)>=MARKET_QUEUE_GAP);
  assert.equal(row.moving,false);
  assert.equal(marketQueueSafeTravel({x:0,z:0},{x:0,z:3},3,[{x:.10,z:1}])<.27,true);
  assert.equal(marketQueueSafeTravel({x:0,z:0},{x:0,z:-2},1,[{x:0,z:.41}]),1);
});
test('brisk cadence and newly stocked drinks mirror to guests without moving waiting shoppers',()=>{
  const s=newMarketQueue();const row={id:1,model:'barista',state:'to-line',x:0,z:1.15,yaw:0,
    shopping:{picks:[{shelfId:'drink-shelf-0',slot:2,kind:'drink-soda'}],mode:'carrying',taken:1,settled:false}};
  s.rows.push(row);
  marketQueueAdvanceRow(row,{x:0,z:0},.05,MARKET_QUEUE_SPEED.arrive);
  assert.ok(row.pace>1&&row.pace<=1.28);
  assert.ok(MARKET_QUEUE_READY_DELAY<=250);
  const packet=marketQueuePacket(s),guest=readMarketQueuePacket(packet,0).rows[0];
  assert.equal(row.pace,guest.pace);
  assert.equal(guest.shopping.picks[0].kind,'drink-soda');
  assert.equal(guest.moving,true);
  packet.rows[0].pace=50;
  assert.equal(readMarketQueuePacket(packet,0).rows[0].pace,1.28);
});

test('genuine shelf shortage is selective and survives room packets',async()=>{
  const {marketStockoutKind,marketRetryShelf,marketStockoutPose,STOCKOUT_DWELL}=await import('../son-cikis/market-queue.mjs');
  const inStock=['product-bottle','product-bag','product-box','drink-soda','drink-milk'];
  for(let i=1;i<8;i++)assert.equal(marketStockoutKind(inStock,i),null);
  assert.equal(marketStockoutKind(inStock,8),'drink-energy');
  assert.equal(marketStockoutKind([...inStock,'drink-energy'],8),null);
  assert.ok(marketStockoutKind([],1,{empty:true}));
  assert.equal(marketRetryShelf([],['drink-soda'],1),true);
  assert.equal(marketRetryShelf([],[],1),false);
  assert.equal(marketRetryShelf([],['drink-soda'],5),false);
  assert.ok(marketStockoutPose(1.4).headDrop>.25);
  assert.equal(marketStockoutPose(STOCKOUT_DWELL).notice,0);
  const host=newMarketQueue();host.clock=11;
  host.rows=[{id:8,model:'barista',x:3,z:4,yaw:0,state:'stockout',shortage:{kind:'drink-energy',at:10}}];
  const other=readMarketQueuePacket(marketQueuePacket(host),25).rows[0];
  assert.equal(other.state,'stockout');assert.deepEqual(other.shortage,{kind:'drink-energy',at:24});
  assert.equal(marketCountsForLane(other),false);assert.equal(marketCanQueue(other),false);
});
