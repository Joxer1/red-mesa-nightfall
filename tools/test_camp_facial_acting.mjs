import test from 'node:test';
import assert from 'node:assert/strict';
import {sampleCampFace} from '../son-cikis/camp-facial-acting.mjs';

test('eyelines and blinks are deterministic by room time, distinct between people',()=>{
  const close=[[],[]];
  for(let i=0;i<900;i++){
    const time=i/100;
    for(let role=0;role<2;role++){
      const opts={time,role,action:'tracks',lookX:.5,lookY:-.2};
      const a=sampleCampFace(opts);
      assert.deepEqual(a,sampleCampFace(opts));
      assert.ok(a.gazeX>0&&a.gazeY<0);
      if(a.shut>.95)close[role].push(time);
    }
  }
  assert.ok(close[0].length>=3&&close[1].length>=3);
  assert.notDeepEqual(close[0],close[1]);
});

test('character lip shape follows Turkish articulation and syllable envelope, not idle noise',()=>{
  const base={time:1,role:0,lineElapsed:0.5,lineDuration:1,lineText:'aaaaa'};
  const a=sampleCampFace({...base,speaking:true});
  const b=sampleCampFace({...base,speaking:true,lineText:'ooooo'});
  const c=sampleCampFace({...base,speaking:true,lineText:'mmmmm'});
  assert.ok(a.open>.55&&b.round>.7&&c.press>.55&&c.open<.09);
  assert.equal(sampleCampFace({...base,speaking:false}).open,0);
  assert.equal(sampleCampFace({...base,speaking:true,lineElapsed:1}).open,0);
  assert.ok(sampleCampFace({...base,speaking:true,speechLevel:0}).open<a.open*.35);
});

test('tripping triggers a brief face reaction, then settles on the same expression',()=>{
  const opts={time:2.8,role:1,action:'idle'};
  const calm=sampleCampFace(opts);
  const start=sampleCampFace({...opts,expression:'trip',actionElapsed:.02});
  const finished=sampleCampFace({...opts,expression:'trip',actionElapsed:1.1});
  assert.ok(start.brow>calm.brow&&start.nose>calm.nose&&start.open>calm.open);
  assert.deepEqual(finished,calm);
});
