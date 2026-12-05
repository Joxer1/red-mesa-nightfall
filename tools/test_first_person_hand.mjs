import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firstPersonHandData,FLASHLIGHT_GRIP,flashlightFingerCurl} from '../son-cikis/first-person-hand.mjs';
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

test('each flashlight finger wraps the same cylindrical handle without an extended middle finger',()=>{
  const data=firstPersonHandData('left','flashlight');
  assert.ok(data.index.length/3>230&&data.index.length/3<700);
  const [,cy,cz]=FLASHLIGHT_GRIP.center;
  const fingers=[[.045,-.076,.0125],[.013,-.084,.012],[-.019,-.081,.0115],[-.048,-.071,.0105]];
  for(const [i,[x,z,thick]] of fingers.entries()){
    const arc=flashlightFingerCurl(x,z,thick,i).slice(2);
    for(const [px,y,pz] of arc){
      assert.equal(px,x);
      assert.ok(Math.abs(Math.hypot(y-cy,pz-cz)-(FLASHLIGHT_GRIP.radius+thick+.003))<1e-5);
    }
    assert.ok(arc[0][1]>cy&&arc.at(-1)[1]<cy);
    assert.ok(arc.at(-1)[2]>arc[2][2],'fingertip folds back around the handle');
  }
});
