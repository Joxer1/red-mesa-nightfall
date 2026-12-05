import {
  createFlashlightReactions, faceBeamScore, flashlightGesture,
  FLASHLIGHT_FACE_MS, FLASHLIGHT_WINDUP_MS, FLASHLIGHT_STUN_MS
} from '../son-cikis/assets/police-open/flashlight-reaction.mjs';
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {firstPersonHandData,FLASHLIGHT_GRIP,flashlightFingerRings,flashlightThumbRings,flashlightSwitchContact,advanceFlashlight,sampleFlashlight,FLASHLIGHT_ANIMATION} from '../son-cikis/first-person-hand.mjs';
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

test('a flashlight power grip has four different curls and an opposed thumb at the switch',()=>{
  const data=firstPersonHandData('left','flashlight');
  assert.ok(data.index.length/3>230&&data.index.length/3<760);
  assert.ok(data.position.every(Number.isFinite));
  const {center:[,cy,cz],radius,halfLength}=FLASHLIGHT_GRIP;
  const paths=[0,1,2,3].map(i=>flashlightFingerRings(i));
  const lengths=paths.map(rings=>rings.slice(1).reduce((d,p,j)=>d+Math.hypot(...p.slice(0,3).map((v,k)=>v-rings[j][k])),0));
  assert.ok(lengths[1]>lengths[2]&&lengths[2]>lengths[0]&&lengths[0]>lengths[3]);
  for(const [i,rings] of paths.entries()){
    for(const [x,y,z,,thickness] of rings.slice(1)){
      assert.ok(Math.abs(x)<halfLength);
      assert.ok(Math.abs(Math.hypot(y-cy,z-cz)-thickness-radius-.0013)<1e-5);
    }
    assert.ok(rings[1][1]>cy&&rings.at(-1)[1]<cy);
    assert.ok(rings.at(-1)[2]>rings[4][2],'fingertip folds back, not away from the handle');
    const mirrored=flashlightFingerRings(i,'right');
    assert.deepEqual(mirrored,rings.map(([x,...rest])=>[-x,...rest]));
    if(i>0)for(const [j,[x,,,w]] of rings.entries()){
      const prior=paths[i-1][j];
      assert.ok(prior[0]-x>=w+prior[3]-.003,'neighbouring fingers remain distinct');
    }
  }
  const thumb=flashlightThumbRings();
  const [tx,ty,tz]=flashlightSwitchContact();
  const [x,y,z]=thumb.at(-2);
  assert.ok(Math.hypot(x-tx,y-ty,z-tz)<.011,'the thumb pad reaches the actual button');
  assert.ok(z>cz && y<cy,'thumb opposes the fingers from the near side');
  assert.ok(paths.every(rings=>rings[4][2]<cz&&rings.at(-1)[1]<cy));
});

test('raise, thumb click, release and pocket are reversible without an early beam',()=>{
  const {raise,contact,duration}=FLASHLIGHT_ANIMATION;
  const draw=[0,raise,contact-.01,contact,contact+.01,duration].map(sampleFlashlight);
  assert.deepEqual(draw[0],{lift:0,press:0,lit:false});
  assert.deepEqual(draw[1],{lift:1,press:0,lit:false});
  assert.equal(draw[2].lit,false);
  assert.deepEqual(draw[3],{lift:1,press:1,lit:true});
  assert.deepEqual(draw.at(-1),{lift:1,press:0,lit:true});
  const off=sampleFlashlight(advanceFlashlight(duration,duration-contact+.003,false));
  assert.ok(off.lift===1&&off.press>.98&&!off.lit,'beam switches off while still raised');
  assert.deepEqual(sampleFlashlight(advanceFlashlight(duration,1,false)),draw[0]);
  assert.equal(advanceFlashlight(0,10,true),duration);
  const aborted=advanceFlashlight(advanceFlashlight(0,.1,true),.11,false);
  assert.deepEqual(sampleFlashlight(aborted),draw[0]);
});
test('press morph leaves the palm and finger vertices unchanged and moves only the thumb toward contact',()=>{
  const thumb=flashlightThumbRings('left',0),pressed=flashlightThumbRings('left',1);
  const [cx,cy,cz]=flashlightSwitchContact();
  assert.deepEqual(thumb.slice(0,3),pressed.slice(0,3));
  const distance=([x,y,z])=>Math.hypot(x-cx,y-cy,z-cz);
  assert.ok(distance(pressed.at(-2))<distance(thumb.at(-2))*.25);
  const open=firstPersonHandData('left','flashlight'),closed=firstPersonHandData('left','flashlight',1);
  assert.deepEqual(closed.index,open.index);
  assert.deepEqual(closed.position.slice(0,-58*3),open.position.slice(0,-58*3));
  assert.ok(closed.position.some((v,i)=>v!==open.position[i]));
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
