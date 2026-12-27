import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import {runInNewContext} from 'node:vm';
import {gameAudioDestination} from '../son-cikis/game-master-audio.mjs';
const html=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
function source(name){
  const match=html.match(new RegExp('^function '+name+'\\([\\s\\S]*?^}', 'm'));
  assert.ok(match,name);
  return match[0];
}
test('original punch sound samples are finite, audible and short',()=>{
  const synth=runInNewContext('('+source('createPunchSoundSamples')+')');
  for(const rate of [44100,48000]){
    const {impact,cry}=synth(rate);
    assert.equal(impact.length,Math.round(.125*rate));
    assert.equal(cry.length,Math.round(.62*rate));
    for(const samples of [impact,cry]){
      assert.ok(samples.every(x=>Number.isFinite(x)&&Math.abs(x)<=1));
      const energy=samples.reduce((sum,x)=>sum+x*x,0)/samples.length;
      assert.ok(energy>.002 && energy<.3,energy);
      assert.ok(Math.abs(samples.at(-1))<.02);
    }
  }
});
test('authoritative stun IDs play once per customer and skip old snapshots',()=>{
  const consume=runInNewContext('('+source('consumeCustomerStunSound')+')');
  const customer={stunId:0};
  assert.equal(consume(customer,0),false);
  customer.stunId=1;
  assert.equal(consume(customer,0),true);
  assert.equal(consume(customer,.02),false);
  customer.stunId=2;
  assert.equal(consume(customer,.55),false);
  assert.equal(consume(customer,.04),false);
  assert.equal(consume({stunId:1},.08),true);
});
test('active visible clients get a thud followed by the reaction, not duplicate sounds',()=>{
  const nodes=[];
  const context={
    state:'running',currentTime:30,sampleRate:44100,destination:{},
    createGain:()=>({gain:{value:1},connect(){},disconnect(){}}),
    createBuffer:(channels,length,rate)=>({duration:length/rate,getChannelData:()=>new Float32Array(length)}),
    createBufferSource:()=>({connect(){},disconnect(){},start(when,offset){nodes.push({when,offset})}})
  };
  class Vec{
    sub(){return this;}
    length(){return 2;}
  }
  const actor={getWorldPosition:()=>new Vec()};
  const state=runInNewContext(`
    let punchSoundBuffers;
    ${source('createPunchSoundSamples')}
    ${source('preparePunchSoundBuffers')}
    ${source('consumeCustomerStunSound')}
    ${source('playCustomerStunSound')}
    ({playCustomerStunSound,consumeCustomerStunSound})
  `,{punchAudioContext:context,gameAudioDestination,gameActive:true,document:{hidden:false},THREE:{Vector3:Vec},camera:actor});
  assert.equal(state.consumeCustomerStunSound({stunId:0},0),false);
  state.playCustomerStunSound(actor,0);
  assert.equal(nodes.length,2);
  assert.equal(nodes[0].when,30);
  assert.equal(nodes[0].offset,0);
  assert.equal(nodes[1].when,30.055);
  state.playCustomerStunSound(actor,.18);
  assert.equal(nodes.length,3,'network lag should not restart an expired impact');
  assert.ok(Math.abs(nodes[2].offset-.125)<1e-9);
});
