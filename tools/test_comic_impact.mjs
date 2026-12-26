import test from 'node:test';
import assert from 'node:assert/strict';
import {findShockTarget,flightFrame,shockVoice,shockBeat,shockDuration,createComicEffects} from '../son-cikis/comic-impact.mjs';
test('short-range torch selects visible adult targets and respects barriers',()=>{
  const actor={x:0,y:0,z:0,yaw:0};
  const entry=(z,model='trucker')=>({model,rig:{parent:{},visible:true,position:{x:0,y:0,z}}});
  const woman=entry(-2,'mechanic-f'),man=entry(-2.2);
  const targets=[entry(-1,'schoolgirl'),entry(1),entry(-4),man,woman];
  assert.equal(findShockTarget(actor,targets,()=>false),woman);
  assert.equal(findShockTarget(actor,targets,()=>true),null);
  woman.rig.visible=false;
  assert.equal(findShockTarget(actor,targets,()=>false),man);
  assert.equal(shockVoice('gas-attendant-f'),'f');assert.equal(shockVoice('office-worker'),'f');
  assert.equal(shockVoice('cashier'),'m');assert.equal(shockVoice('schoolboy'),null);
});
test('zap, fall, second impact and recovery are separate phases',()=>{
  assert(shockBeat(.45).flash);assert.equal(shockBeat(2).fall,1);
  assert(shockBeat(.25,true).slam>.9);assert.equal(shockBeat(.55,true).slam,0);
  for(const second of [true,false]){
    const end=shockDuration(second);
    assert.equal(shockBeat(end-1.62,second).fall,1);
    assert(shockBeat(end-1,second).sit>.9);
    assert(shockBeat(end-.59,second).plant>.9);
    assert(shockBeat(end-.22,second).stand>.7);
    assert(!shockBeat(end-.01,second).done);
    assert(shockBeat(end,second).done);
    assert.equal(shockBeat(end,second).fall,0);
  }
});
test('bat launches once, bounces lower and recovers without additional travel',()=>{
  assert.equal(flightFrame(0).distance,0);assert.equal(flightFrame(.53).height,1.88);
  assert.equal(flightFrame(1.06).height,0);assert(flightFrame(1.29).height<.3);
  assert.equal(flightFrame(5).distance,4.5);assert.equal(flightFrame(5).prone,0);
});
test('a rig has only one effect, even on alias or interrupted recovery', {skip:!process.env.THREE_MODULE_DIR},async()=>{
  const {pathToFileURL}=await import('node:url');
  const T=await import(pathToFileURL(process.env.THREE_MODULE_DIR+'/build/three.module.js'));
  const scene=new T.Scene(),actor=new T.Group(),hips=new T.Bone(),head=new T.Bone();
  const mesh=new T.Mesh(),material=mesh.material;
  hips.position.y=.9;head.position.y=.66;hips.add(head);actor.add(hips,mesh);scene.add(actor);
  const camera=new T.PerspectiveCamera(),origin=new T.Vector3();
  const fx=createComicEffects(T,{scene,bonesOf:()=>({hips,head}),context:()=>null,
    listener:()=>origin,voiceEnabled:()=>true});
  const e={key:'queue:7',rig:actor,model:'barista'},alias={...e,key:'shop:8'};
  assert(fx.begin(e,false,origin,0,true));
  assert(!fx.begin(alias,false,origin,25));
  fx.draw(300,camera);assert.equal(scene.children.length,2);
  fx.restore();assert.equal(mesh.material,material);
  fx.draw(3100,camera);
  assert.deepEqual(scene.children,[actor]);assert(hips.position.y<.23);
  fx.restore();assert.equal(hips.position.y,.9);
  fx.draw(5100,camera);const mid=head.getWorldPosition(new T.Vector3());fx.restore();
  assert(fx.begin(alias,true,origin,5100));
  assert(!fx.begin(alias,true,origin,5110));assert.equal(fx.active.size,1);
  fx.draw(5100,camera);assert(head.getWorldPosition(new T.Vector3()).distanceTo(mid)<1e-5);
  fx.restore();fx.draw(5650,camera);assert(hips.position.y<.23);
  fx.restore();fx.draw(10100,camera);fx.restore();
  assert.equal(fx.active.size,0);assert.equal(actor.userData.shockUntil,0);
  assert.deepEqual(scene.children,[actor]);assert.equal(mesh.material,material);
  assert.deepEqual(actor.position.toArray(),[0,0,0]);assert.equal(hips.position.y,.9);
});
