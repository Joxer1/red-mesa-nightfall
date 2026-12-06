import test from 'node:test';
import assert from 'node:assert/strict';
import {MARKET_COURIER_PRICE,newMarketDelivery,marketDeliveryAction,releaseMarketDelivery,tickMarketDelivery,marketVisitFrame} from '../son-cikis/market-delivery.mjs';
const tick=(state,seconds,driver=null)=>tickMarketDelivery(state,seconds,{open:true,driver,unlocked:true});
const act=(state,action,options)=>marketDeliveryAction(state,action,{actor:'host',unlocked:true,...options});
function order(state){
  tick(state,20);
  assert.equal(state.phase,'ringing');
  assert.equal(act(state,'answer',{phone:true}),'answered');
  tick(state,4.5);
  assert.equal(state.phase,'ready');
}
test('manual delivery needs phone interaction, one carrier and a driven car',()=>{
  const state=newMarketDelivery();
  order(state);
  assert.equal(act(state,'take',{bag:false}),'invalid');
  assert.equal(act(state,'take',{bag:true}),'taken');
  assert.equal(act(state,'take',{bag:true,actor:'guest'}),'invalid');
  assert.equal(act(state,'deliver',{porch:true}),'invalid');
  tick(state,1,'guest');
  assert.equal(state.drove,false);
  tick(state,1,'host');
  assert.equal(act(state,'deliver',{porch:true,actor:'guest'}),'invalid');
  assert.equal(act(state,'deliver',{porch:true}),'knocked');
  assert.equal(state.phase,'handoff');
  assert.equal(tick(state,1),false);
  assert.equal(marketVisitFrame(state).open,true);
  assert.equal(tick(state,1.5),true);
  assert.equal(marketVisitFrame(state).transfer,1);
  assert.equal(tick(state,1),false);
  assert.equal(act(state,'deliver',{porch:true}),'invalid');
});
test('hired courier takes only an unclaimed order and earns the fee once',()=>{
  const state=newMarketDelivery();
  assert.equal(act(state,'hire',{phone:true,cash:MARKET_COURIER_PRICE-1}),'funds');
  assert.equal(act(state,'hire',{phone:true,cash:MARKET_COURIER_PRICE}),'bought');
  assert.equal(act(state,'hire',{phone:true,cash:MARKET_COURIER_PRICE}),'invalid');
  order(state);
  assert.equal(act(state,'take',{bag:true,actor:'guest'}),'taken');
  tick(state,30);
  assert.equal(state.phase,'carried');
  releaseMarketDelivery(state,'guest');
  tick(state,10);tick(state,11);tick(state,21);
  assert.equal(state.phase,'dropoff');
  assert.equal(tick(state,6.5),true);
  assert.equal(tick(state,9),false);
  assert.equal(state.phase,'inbound');
});

test('an employed courier answers after three seconds, speaks, hangs up and prepares the order',()=>{
  const state=newMarketDelivery(true);
  tick(state,20);
  tick(state,2);
  assert.equal(state.phase,'ringing');
  tick(state,1.25);
  assert.equal(state.phase,'answering');
  assert.equal(act(state,'answer',{phone:true}),'invalid');
  tick(state,2);
  assert.equal(state.phase,'call');
  assert.equal(state.answeredBy,'market-courier');
  tick(state,5.6);
  assert.equal(state.phase,'hangup');
  tick(state,1.3);
  assert.equal(state.phase,'ready');
  assert.equal(act(state,'take',{bag:true}),'taken');
});

test('phone volume falls with distance and speech carries less far than the bell',async()=>{
  const {marketPhoneVolume}=await import('../son-cikis/market-delivery.mjs');
  assert.equal(marketPhoneVolume(1,'ring'),1);
  assert.ok(marketPhoneVolume(7,'ring')>marketPhoneVolume(11,'ring'));
  assert.equal(marketPhoneVolume(13,'ring'),0);
  assert.equal(marketPhoneVolume(8,'call'),0);
});

test('walking out of range and picking up cut a scheduled ring',async()=>{
  const {createMarketPhoneAudio}=await import('../son-cikis/market-delivery.mjs');
  const gains=[],oscillators=[];
  const param=()=>({value:0,setValueAtTime(){},exponentialRampToValueAtTime(){},
    cancelScheduledValues(){},setTargetAtTime(value){this.value=value;}});
  const node=()=>({connect(){},disconnect(){}});
  const ctx={currentTime:1,state:'running',destination:node(),
    createBiquadFilter:()=>({...node(),frequency:param(),Q:param()}),
    createGain(){const gain={...node(),gain:param()};gains.push(gain);return gain;},
    createOscillator(){const osc={...node(),frequency:param(),start(){},stop(at){this.end=at;}};oscillators.push(osc);return osc;}
  };
  const player=createMarketPhoneAudio(()=>ctx);
  const phone={x:0,z:0},near={x:1,z:0},far={x:30,z:0},ring={id:1,phase:'ringing'};
  player.update(ring,0,phone,far,0,true);
  assert.equal(oscillators.length,0);
  player.update(ring,0,phone,near,0,true);
  assert.equal(oscillators.length,5);
  player.update(ring,.1,phone,{x:8,z:0},0,true);
  assert.ok(gains[0].gain.value>0&&gains[0].gain.value<.30);
  player.update(ring,.2,phone,far,0,true);
  assert.equal(gains[0].gain.value,0);
  assert.ok(oscillators.every(o=>o.end===1.024));
  player.update(ring,3.2,phone,near,0,true);
  assert.equal(oscillators.length,10);
  player.update({id:1,phase:'answering'},0,phone,near,0,true);
  assert.equal(gains[6].gain.value,0);
});

test('locked delivery never rings, pays, or accepts even a valid phone action',()=>{
  const state=newMarketDelivery();
  assert.equal(tickMarketDelivery(state,120,{open:true,unlocked:false}),false);
  assert.equal(state.phase,'idle');assert.equal(state.age,0);
  assert.equal(act(state,'hire',{phone:true,cash:MARKET_COURIER_PRICE,unlocked:false}),'locked');
  tick(state,20);
  assert.equal(act(state,'answer',{phone:true,unlocked:false}),'locked');
  assert.equal(tickMarketDelivery(state,120,{open:true,unlocked:false}),false);
  assert.equal(state.phase,'idle');assert.equal(state.carrier,null);
});

test('the door knocks at the house with directional pan, a cutoff, and no replay',async()=>{
  const {createMarketDoorAudio,marketDoorSoundPosition}=await import('../son-cikis/market-delivery.mjs');
  const source={x:0,z:0};
  assert.ok(marketDoorSoundPosition(source,{x:-3,z:0}).pan>.4);
  assert.ok(marketDoorSoundPosition(source,{x:3,z:0}).pan<-.4);
  assert.ok(marketDoorSoundPosition(source,{x:1,z:0}).volume>marketDoorSoundPosition(source,{x:8,z:0}).volume);
  assert.equal(marketDoorSoundPosition(source,{x:11,z:0}).volume,0);
  const oscillators=[],panners=[],param=()=>({value:0,setValueAtTime(){},exponentialRampToValueAtTime(){},
    cancelScheduledValues(){},setTargetAtTime(value){this.value=value;}});
  const node=()=>({connect(){},disconnect(){}});
  const ctx={currentTime:1,state:'running',destination:node(),createBiquadFilter:()=>({...node(),frequency:param(),Q:param()}),
    createGain:()=>({...node(),gain:param()}),createStereoPanner(){const p={...node(),pan:param()};panners.push(p);return p;},
    createOscillator(){const o={...node(),frequency:param(),start(at){this.at=at;},stop(){}};oscillators.push(o);return o;}};
  const door=createMarketDoorAudio(()=>ctx);
  door.update('visit-1',0,source,{x:17,z:0},0,true);
  assert.equal(oscillators.length,0);
  door.update('visit-1',0,source,{x:-3,z:0},0,true);
  assert.deepEqual(oscillators.map(o=>o.at),[1,1.19,1.38]);
  assert.ok(panners[0].pan.value>0);
  door.update('visit-1',.15,source,{x:3,z:0},0,true);
  assert.ok(panners[0].pan.value<0);
  door.update('visit-1',.15,source,{x:18,z:0},0,true);
  door.update('visit-1',.25,source,{x:3,z:0},0,true);
  assert.equal(oscillators.length,3);
  door.update('visit-2',.30,source,{x:3,z:0},0,true);
  assert.equal(oscillators.length,4); // late observer hears the remaining knock only
  door.update('visit-3',.55,source,{x:3,z:0},0,true);
  assert.equal(oscillators.length,4);
});

test('the resident uses a matching recorded thanks that ends before closing the delivery scene',async()=>{
  const {marketDeliveryResidentVoice}=await import('../son-cikis/market-delivery.mjs');
  const {selectNpcClip}=await import('../son-cikis/assets/station-scenery/npc-dialogue.mjs');
  const fs=await import('node:fs');
  for(const voice of ['f','m']){
    const cue=marketDeliveryResidentVoice(voice),clip=selectNpcClip(cue,'visit');
    assert.equal(cue.voice,voice);assert.equal(cue.name,'Ev sahibi');
    assert.match(clip.text,/Teşekkür ederim/);assert.ok(cue.at+clip.duration<4.65);
    assert.ok(fs.existsSync(new URL('../son-cikis/assets/station-scenery/voices/'+clip.bank+'.mp3',import.meta.url)));
  }
});
