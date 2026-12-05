import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firstPersonHandData} from '../son-cikis/first-person-hand.mjs';
test('poses create bounded low-poly indexed surfaces with a mirrored thumb',()=>{
  for(const p of ['open','grip','fist']){
    const a=firstPersonHandData('right',p),b=firstPersonHandData('left',p);
    assert.ok(a.index.length/3>230&&a.index.length/3<600);
    assert.equal(a.color.length,a.position.length);
    assert.ok(a.position.every(Number.isFinite));
    assert.ok(a.index.every(i=>i>=0&&i<a.position.length/3));
    const extent=d=>Array.from({length:d.position.length/3},(_,i)=>d.position[i*3]);
    assert.ok(Math.abs(Math.max(...extent(a))+Math.min(...extent(b)))<.003);
  }
});
test('the fist stays at the authored impact anchor while open fingers reach ahead',()=>{
  const minZ=pose=>Math.min(...firstPersonHandData('right',pose).position.filter((_,i)=>i%3===2));
  assert.ok(minZ('open')<-.18);
  assert.ok(minZ('fist')>-.15&&minZ('fist')<-.115);
});
