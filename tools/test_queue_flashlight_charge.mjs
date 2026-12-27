import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createQueueFlashlightCharge,QUEUE_FLASHLIGHT_MS} from '../son-cikis/queue-flashlight-charge.mjs';
import {createFlashlightEmergency,EMERGENCY_TIMING} from '../son-cikis/flashlight-emergency.mjs';
import {highwaySnapshot,newHighwayState} from '../son-cikis/station-traffic.mjs';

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

test('queue meter overrides ordinary patience while aimed, survives guest packet serialization, never alters road meter',()=>{
 const state=newHighwayState();
 const car={id:7,phase:'waiting',age:3,x:0,z:3,yaw:0,style:'visitor',wait:8};
 const roadCar={id:8,phase:'cruise',age:1,x:9,z:2,yaw:0,style:'sedan',angerTime:2,angerLimit:4};
 state.cars.push(car,roadCar);
 const natural=highwaySnapshot(state).cars[0].meter;
 car.flashlightMeter=.5;roadCar.flashlightMeter=.9;
 let received=JSON.parse(JSON.stringify(highwaySnapshot(state))).cars;
 assert.equal(received[0].meter,.5);assert.equal(received[1].meter,.5);
 delete car.flashlightMeter;
 assert.equal(highwaySnapshot(state).cars[0].meter,natural);
 car.phase='cruise';car.flashlightMeter=.99;
 assert.equal(highwaySnapshot(state).cars[0].meter,0);
});
