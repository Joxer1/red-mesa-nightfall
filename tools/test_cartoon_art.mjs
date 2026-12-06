import assert from 'node:assert/strict';
import test from 'node:test';
import {cartoonLightWeights,CARTOON_MESAS} from '../son-cikis/cartoon-art.mjs';

test('the illustrated lighting separates peak day, dawn, dusk and night',()=>{
  assert.deepEqual(cartoonLightWeights(12),{twilight:1,daylight:1,phase:'dusk'});
  assert.deepEqual(cartoonLightWeights(0),{twilight:0,daylight:0,phase:'dawn'});
  assert.equal(cartoonLightWeights(6).phase,'dawn');
  assert.equal(cartoonLightWeights(18).phase,'dusk');
  assert.equal(cartoonLightWeights(6).daylight<.04,true);
  assert.equal(cartoonLightWeights(23).daylight,0);
  assert.equal(new Set(CARTOON_MESAS).size,4);
});

test('the color phases wrap at midnight, are continuous and reuse the frame state',()=>{
  const out={};
  assert.equal(cartoonLightWeights(-1,out),out);
  assert.deepEqual(out,cartoonLightWeights(23));
  for(let hour=0;hour<24;hour+=.05){
    const before=cartoonLightWeights(hour),next=cartoonLightWeights(hour+.05);
    for(const key of ['twilight','daylight'])assert.ok(Math.abs(before[key]-next[key])<.05);
  }
});
