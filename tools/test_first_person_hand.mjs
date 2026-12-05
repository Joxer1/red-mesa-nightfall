import {
  createFlashlightReactions, faceBeamScore, flashlightGesture,
  FLASHLIGHT_FACE_MS, FLASHLIGHT_WINDUP_MS, FLASHLIGHT_STUN_MS
} from '../son-cikis/assets/police-open/flashlight-reaction.mjs';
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

test('only a face inside the flashlight cone and range can react',()=>{
  const beam={x:0,y:1.66,z:0,dx:0,dy:0,dz:-1};
  assert.equal(faceBeamScore(beam,{x:0,y:1.66,z:-2}),2);
  for(const face of [{x:2,y:1.66,z:-2},{x:0,y:.3,z:-2},{x:0,y:1.66,z:2},{x:0,y:1.66,z:-9}])
    assert.equal(faceBeamScore(beam,face),Infinity);
});

test('only sustained exposure at reach can stun the selected player',()=>{
  const reaction=createFlashlightReactions();
  const target='guest-1',key='driver:queue:4',hits=new Map([[key,target]]);
  let inReach=true;
  const tick=(t,h=hits)=>{
    reaction.tick(t,h,(selected,id)=>inReach&&selected===key&&id===target);
    return reaction.snapshot(t);
  };
  tick(0);
  let frame;
  for(let i=70;i<=FLASHLIGHT_FACE_MS;i+=70)frame=tick(i);
  assert.equal(tick(300+FLASHLIGHT_FACE_MS).actors[0].swinging,true);
  assert.equal(frame.events.length,0);
  frame=tick(FLASHLIGHT_FACE_MS+FLASHLIGHT_WINDUP_MS*.56+1);
  assert.equal(frame.events.length,1);
  assert.equal(frame.events[0].target,target);
  assert.equal(frame.events[0].remaining,FLASHLIGHT_STUN_MS);
  assert.ok(flashlightGesture(frame.actors[0],0).strike>.8);
  assert.deepEqual(tick(FLASHLIGHT_FACE_MS+FLASHLIGHT_WINDUP_MS*.56+FLASHLIGHT_STUN_MS+10).events,[]);
  reaction.reset();
  tick(0);assert.equal(tick(280).events.length,0); // A broken beam never inherits old exposure.
  assert.equal(tick(560).actors[0].warn,false);
  for(let i=630;i<=2730;i+=70)frame=tick(i);
  assert.equal(frame.actors[0].swinging,true);
  inReach=false;
  assert.deepEqual(tick(3300,new Map()).events,[]); // Leave range before contact.
  reaction.reset();
  for(let t=0;t<=FLASHLIGHT_FACE_MS+1000;t+=70)frame=tick(t);
  assert.equal(frame.actors.some(a=>a.swinging),false); // Distant beam warns, but cannot stun.
  assert.deepEqual(frame.events,[]);
});
