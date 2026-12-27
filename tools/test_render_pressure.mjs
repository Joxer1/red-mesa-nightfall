import assert from 'node:assert/strict';
import test from 'node:test';
import {createRenderPressure,createAdaptiveSceneScale,isSoftwareWebGL} from '../son-cikis/render-pressure.mjs';

function gpu(){
  const done=new Set(),checks=[],deleted=[];
  let n=0,lost=false,failed=false,count=0;
  return {done,checks,deleted,get flushes(){return count;},lose(){lost=true;},restore(){lost=false;},fail(){failed=true;},
    SYNC_GPU_COMMANDS_COMPLETE:1, TIMEOUT_EXPIRED:2, WAIT_FAILED:3,
    fenceSync(type,flags){assert.equal(type,1);assert.equal(flags,0);return ++n;},
    clientWaitSync(fence,flags,timeout){
      checks.push({fence,flags,timeout});
      return failed?3:done.has(fence)?4:2;
    },
    deleteSync(fence){deleted.push(fence);},flush(){count++;},isContextLost(){return lost;}};
}
test('ready never waits on the driver; old frames do not build up',()=>{
  const gl=gpu(),gate=createRenderPressure(gl);
  assert.equal(gate.ready(),true);
  gate.submitted();
  assert.equal(gate.ready(),true);
  gate.submitted();
  assert.equal(gate.ready(),false);
  assert.equal(gl.flushes,2);
  gl.done.add(1);
  assert.equal(gate.ready(),true);
  assert.deepEqual(gl.deleted,[1]);
  gate.reset();
  assert.deepEqual(gl.deleted,[1,2]);
  assert.ok(gl.checks.every(c=>c.timeout===0&&c.flags===0));
});
test('WebGL1, lost contexts, and failed optional fences do not wedge rendering',()=>{
  assert.equal(createRenderPressure({}).ready(),true);
  const gl=gpu(),gate=createRenderPressure(gl);
  gate.submitted();gl.lose();
  assert.equal(gate.ready(),true);assert.equal(gl.deleted.length,0);
  gl.restore();gate.submitted();gate.submitted();gl.fail();
  assert.equal(gate.ready(),true);
  assert.deepEqual(gl.deleted,[2,3]);
});
test('resolution lowers slowly under sustained pressure and restores on real headroom',()=>{
  const scale=createAdaptiveSceneScale();
  let now=10,value=scale.sample(now);
  for(let i=0;i<100;++i)value=scale.sample(now+=45);
  assert.equal(value,.66);
  value=scale.sample(now+=3500);
  assert.equal(value,.66);
  for(let i=0;i<450;++i)value=scale.sample(now+=16);
  assert.equal(value,.76);
  scale.reset();
  assert.equal(scale.sample(now+1),1);
});


test('GPU backlog counts even when input frames still arrive at 60 FPS',()=>{
  const scale=createAdaptiveSceneScale();
  let now=10,value=scale.sample(now);
  for(let i=0;i<42;i++)value=scale.sample(now+=16,true);
  assert.equal(value,.88);
});

test('software renderer detection is optional and does not classify hardware as software',()=>{
  const gl=name=>({getExtension:()=>({UNMASKED_RENDERER_WEBGL:37446}),getParameter:key=>key===37446?name:null});
  assert.equal(isSoftwareWebGL(gl('ANGLE (Google, Vulkan 1.3.0 (SwiftShader Device))')),true);
  assert.equal(isSoftwareWebGL(gl('ANGLE (NVIDIA, GeForce GTX 1650 Direct3D11)')),false);
  assert.equal(isSoftwareWebGL({getExtension:()=>null}),false);
});

test('stale timeout markers cannot stop every subsequent draw',()=>{
  let now=0;
  const gl=gpu(),gate=createRenderPressure(gl,{clock:()=>now});
  gate.submitted();gate.submitted();
  assert.equal(gate.ready(),false);now=470;assert.equal(gate.ready(),true);
  assert.deepEqual(gl.deleted,[1,2]);
  gate.submitted();gate.submitted();assert.equal(gate.ready(),false);
});

test('a stale driver marker releases the game view within 120 ms, not an offscreen warmup',()=>{
  let now=0;
  const gl=gpu(),gate=createRenderPressure(gl,{clock:()=>now});
  gate.submitted();gate.submitted();
  assert.equal(gate.ready(),false);
  now=119;assert.equal(gate.ready(),false);
  now=120;assert.equal(gate.ready(false),false);
  assert.deepEqual(gl.deleted,[]);
  assert.equal(gate.ready(),true);
  assert.deepEqual(gl.deleted,[1,2]);
  assert.ok(gl.checks.every(check=>check.timeout===0));
});
test('throwing GL sync APIs fail open and leave gameplay rendering available',()=>{
  for(const name of ['clientWaitSync','fenceSync','flush','deleteSync']){
    const gl=gpu(),gate=createRenderPressure(gl);
    gl[name]=()=>{throw Error(name);};
    gate.submitted();gl.done.add(1);
    assert.ok(gate.ready());
    for(let i=0;i<8;i++){gate.submitted();assert.ok(gate.ready());}
  }
});
