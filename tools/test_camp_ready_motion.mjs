import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CAMP_READY_LIBRARY,CAMP_READY_NAMES,campReadyMode,campReadySample} from '../son-cikis/camp-ready-motion.mjs';
import {CAMP_LIBRARY_BONES} from '../son-cikis/assets/station-scenery/camp-motions/camp-library-data.mjs';
const base={moving:false};
test('only the four CC0 motions are converted and each has all expected body keys',()=>{
  const names=Object.keys(CAMP_READY_LIBRARY);
  assert.deepEqual(names,['walk','run','sneak','pickup']);assert.equal(CAMP_LIBRARY_BONES.length,22);
  for(const {duration,samples} of Object.values(CAMP_READY_LIBRARY)){
    assert.ok(duration>.7&&duration<=2);assert.ok(samples.length>=15);
    for(const sample of samples){
      assert.equal(sample.length,3+4*CAMP_LIBRARY_BONES.length);
      for(let i=3;i<sample.length;i+=4){
        const length=Math.hypot(...sample.slice(i,i+4))*.0001;
        assert.ok(Math.abs(1-length)<.001);
      }
    }
  }
  const credit=readFileSync(new URL('../son-cikis/assets/station-scenery/camp-motions/CREDITS.txt',import.meta.url),'utf8');
  assert.match(credit,/Quaternius[\s\S]+CC0[\s\S]+Walk_Loop[\s\S]+PickUp_Kneeling[\s\S]+Poly Molly/);
});
test('chase, walk, sneak and carrying all select the correct shared motion on both viewers',()=>{
  const ready=(pose)=>campReadyMode({activity:'walk'}, {...base,moving:true,...pose},2,0);
  assert.equal(ready({}).clip,CAMP_READY_NAMES.walk);
  assert.equal(ready({run:true}).clip,CAMP_READY_NAMES.run);
  assert.equal(ready({sneak:true}).clip,CAMP_READY_NAMES.sneak);
  assert.equal(ready({carrying:'wood'}).clip,'carry');
  assert.equal(ready({gameBag:true}).clip,'carry');
  assert.equal(ready({carrying:'wood',stowed:1}).clip,CAMP_READY_NAMES.walk);
  assert.equal(campReadyMode({activity:'walk'}, {moving:true},2,0,false).clip,'walk');
  for(const mode of ['walk','run','sneak','carry']){
    const first=campReadySample(mode,1,5,9,0);
    assert.equal(first,campReadySample(mode,1,5,27,0));
    assert.notEqual(first,campReadySample(mode,1,5,27,1));
  }
});
test('the one-shot pickup is only chosen by the actor with a real prop and clamps without looping',()=>{
  const frame={activity:'search',discovery:{}};
  assert.equal(campReadyMode(frame,base,1.30,0).clip,CAMP_READY_NAMES.pickup);
  assert.equal(campReadyMode(frame,base,1.30,1).mode,'idle');
  assert.equal(campReadyMode({activity:'search'},base,1.30,0).mode,'idle');
  assert.equal(campReadyMode(frame,base,3.20,0).mode,'idle');
  assert.equal(campReadyMode({activity:'hunt-end',rabbit:{}},base,1.03,0).mode,'pickup');
  assert.equal(campReadySample('pickup',1.9,0,0,0,.5),.95);
  assert.ok(campReadySample('pickup',1.9,0,0,0,1)<1.9);
});
