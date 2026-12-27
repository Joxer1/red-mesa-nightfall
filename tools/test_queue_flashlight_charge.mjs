import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createQueueFlashlightCharge,QUEUE_FLASHLIGHT_MS,queuedFlashlightDriver} from '../son-cikis/queue-flashlight-charge.mjs';
import {createFlashlightEmergency,EMERGENCY_TIMING} from '../son-cikis/flashlight-emergency.mjs';
import {highwaySnapshot,newHighwayState,waitingHighwayDriver,claimHighwayDriver} from '../son-cikis/station-traffic.mjs';

import {createFlashlightSocial,readFlashlightSocialPacket} from '../son-cikis/flashlight-social.mjs';

const queue='queued-driver:7', other='queued-driver:9', forecourt='fuel-driver:1', road='road-driver:3';
const one=(key=queue,target='host')=>new Map([[key,target]]);
const step=(gate,from,to,hits=one())=>{let packet;for(let t=from;t<=to;t+=100)packet=gate.tick(t,hits);return packet;};

test('only aimed queue customer takes 2.4 seconds; other NPC and pump behavior passes through immediately',()=>{
 const gate=createQueueFlashlightCharge();
 const hits=new Map([[queue,'host'],[forecourt,'guest'],[road,'guest']]);
 let packet=step(gate,0,1200,hits);
 assert.equal(packet.meters.get(queue),.5);
 assert.equal(packet.meters.has(other),false);
 assert.deepEqual([...packet.eligible],[[forecourt,'guest'],[road,'guest']]);
 packet=step(gate,1300,2300,hits);
 assert.equal(packet.eligible.has(queue),false);
 packet=gate.tick(QUEUE_FLASHLIGHT_MS,hits);
 assert.equal(packet.meters.get(queue),1);
 assert.equal(packet.eligible.get(queue),'host');
});

test('losing line of sight, changing selected driver, guest target reassignment or suspension resets progress',()=>{
 const gate=createQueueFlashlightCharge();
 step(gate,0,1100);
 assert.equal(gate.tick(1200,one(other)).meters.get(other),0);
 assert.equal(gate.focus(queue),undefined);
 assert.equal(gate.tick(1300,one(other,'guest')).meters.get(other),0);
 assert.equal(gate.focus(other),'guest');
 assert.equal(gate.tick(1400,new Map()).meters.size,0);
 assert.equal(gate.active,false);
 assert.equal(gate.tick(1500,one()).meters.get(queue),0);
 assert.equal(gate.tick(2200,one()).meters.get(queue),0);
 gate.reset();assert.equal(gate.active,false);
});

test('host forwards charged queue hit to existing forecourt policy exactly once, guest identity preserved',()=>{
 const gate=createQueueFlashlightCharge();let rolls=0;
 const emergency=createFlashlightEmergency({random:()=>{rolls++;return 0;}});
 const hits=one(queue,'guest-2');
 const hit={target:'guest-2',driver:{x:1,y:1,z:1},victim:{x:2,y:1,z:3}};
 for(let t=0;t<=QUEUE_FLASHLIGHT_MS+EMERGENCY_TIMING.qualify+2000;t+=100){
   const p=gate.tick(t,hits);
   emergency.tick(t,p.eligible.has(queue)?new Map([[queue,hit]]):new Map());
   if(t<QUEUE_FLASHLIGHT_MS+EMERGENCY_TIMING.qualify)assert.equal(emergency.snapshot(t),null);
 }
 const event=emergency.snapshot(QUEUE_FLASHLIGHT_MS+EMERGENCY_TIMING.qualify+1900);
 assert.equal(rolls,1);assert.equal(event.target,'guest-2');assert.equal(event.driverKey,queue);
});

test('queue meter stays hidden without aim despite ordinary wait or road-block time, survives guest packet serialization, never alters road meter',()=>{
 const state=newHighwayState();
 const car={id:7,phase:'waiting',age:3,x:0,z:3,yaw:0,style:'visitor',wait:60,angerTime:4,angerLimit:4};
 const roadCar={id:8,phase:'cruise',age:1,x:9,z:2,yaw:0,style:'sedan',angerTime:2,angerLimit:4};
 state.cars.push(car,roadCar);
 const natural=highwaySnapshot(state).cars[0].meter;
 assert.equal(natural,0);
 car.flashlightMeter=.5;roadCar.flashlightMeter=.9;
 let received=JSON.parse(JSON.stringify(highwaySnapshot(state))).cars;
 assert.equal(received[0].meter,.5);assert.equal(received[1].meter,.5);
 delete car.flashlightMeter;
 assert.equal(highwaySnapshot(state).cars[0].meter,natural);
 car.phase='cruise';car.flashlightMeter=.99;car.angerTime=0;
 assert.equal(highwaySnapshot(state).cars[0].meter,0);
});

test('at full queue ring every ordinary mode reacts immediately, even ignored or out-of-reach modes',()=>{
 for(const mode of ['ignore','counter','call','attack'])for(const target of ['host','guest-2']){
  const gate=createQueueFlashlightCharge();
  const social=createFlashlightSocial({chooseMode:()=>mode});
  const emergency=createFlashlightEmergency({random:()=>.9});
  const hit={target,driver:{x:1,y:1,z:1},victim:{x:2,y:1,z:3}};
  let actions=0;
  const exposure=one(queue,target);
  for(let now=0;now<=3200;now+=100){
   const p=gate.tick(now,exposure);
   emergency.tick(now,p.eligible.has(queue)?new Map([[queue,hit]]):new Map(),undefined,queuedFlashlightDriver);
   assert.equal(emergency.snapshot(now),null);
   const result=social.tick(now,p.eligible,{chargedQueue:queuedFlashlightDriver});
   const count=result.counters.length+result.calls.length;
   assert.equal(result.attacks.size,0);
   assert.equal(count,now===QUEUE_FLASHLIGHT_MS?1:0,mode+':'+target+':'+now);
   actions+=count;
   if(now===QUEUE_FLASHLIGHT_MS){
    assert.equal(p.meters.get(queue),1);assert.ok(p.holding.has(queue));
    const guest=readFlashlightSocialPacket(JSON.parse(JSON.stringify(social.snapshot(now))));
    assert.equal(guest.actors.length,1);assert.equal(guest.actors[0].target,target);
    assert.equal(guest.actors[0].mode,mode==='call'?'call':'counter');
   }
   if(now>=QUEUE_FLASHLIGHT_MS+300)assert.equal(p.meters.has(queue),false);
  }
  assert.equal(actions,1);
  assert.ok(gate.tick(3300,new Map()).holding.has(queue),'reaction hold survives player release');
  assert.equal(gate.tick(3400,exposure).meters.has(queue),false,'cooldown blocks false full ring');
  assert.equal(gate.tick(5650,new Map()).holding.size,0,'hold expires independently of beam');
 }
});

test('rare existing emergency takes priority exactly at queue completion; pump still qualifies normally',()=>{
 const gate=createQueueFlashlightCharge(),emergency=createFlashlightEmergency({random:()=>0});
 const target='guest-2',hit={target,driver:{x:1,y:1,z:1},victim:{x:2,y:1,z:3}};
 for(let now=0;now<=QUEUE_FLASHLIGHT_MS;now+=100){
  const p=gate.tick(now,one(queue,target));
  emergency.tick(now,p.eligible.has(queue)?new Map([[queue,hit]]):new Map(),undefined,queuedFlashlightDriver);
  if(now<QUEUE_FLASHLIGHT_MS)assert.equal(emergency.snapshot(now),null);
 }
 assert.equal(emergency.snapshot(QUEUE_FLASHLIGHT_MS).driverKey,queue);
 assert.equal(emergency.snapshot(QUEUE_FLASHLIGHT_MS).target,target);
 const pump=createFlashlightEmergency({random:()=>0});
 pump.tick(0,new Map([[forecourt,hit]]),undefined,queuedFlashlightDriver);
 assert.equal(pump.snapshot(0),null);
 pump.tick(220,new Map([[forecourt,hit]]),undefined,queuedFlashlightDriver);
 pump.tick(EMERGENCY_TIMING.qualify,new Map([[forecourt,hit]]),undefined,queuedFlashlightDriver);
 assert.equal(pump.snapshot(EMERGENCY_TIMING.qualify).driverKey,forecourt);
});

test('only an actively charged or reacting queue head briefly delays pump admission',()=>{
 const state=newHighwayState(),car={id:7,phase:'waiting',x:0,z:0,yaw:0,style:'visitor'};
 state.queue=[7];state.cars=[car];assert.equal(waitingHighwayDriver(state),car);
 car.flashlightHolding=true;assert.equal(waitingHighwayDriver(state),null);
 assert.equal(claimHighwayDriver(state),null);assert.equal(state.cars.length,1);
 car.flashlightHolding=false;assert.equal(claimHighwayDriver(state),car);assert.equal(state.cars.length,0);
});
