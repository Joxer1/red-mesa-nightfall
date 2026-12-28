import test from 'node:test';
import assert from 'node:assert/strict';
import {findShockTarget,flightFrame,shockVoice,shockBeat,shockDuration,createComicEffects,electricTetherFrame,FLIGHT_DONE,flightLandingEvents} from '../son-cikis/comic-impact.mjs';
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

test('fictional tether advances before the impact, then fades cleanly in both variants',()=>{
  for(const second of [false,true]){
    assert.equal(electricTetherFrame(0,second).reach,0);
    assert(electricTetherFrame(.05,second).reach>.25);
    assert(electricTetherFrame(.05,second).reach<.75);
    assert.equal(electricTetherFrame(.05,second).impact,false);
    const hit=electricTetherFrame(.115,second);
    assert.equal(hit.reach,1);assert(hit.impact);assert.equal(hit.burst,1);
    assert(electricTetherFrame(.4,second).opacity>.5);
    assert.equal(electricTetherFrame(.76,second).visible,false);
  }
});
test('rendered tether connects the origin and target and returns its pool on completion',{skip:!process.env.THREE_MODULE_DIR},async()=>{
  const {pathToFileURL}=await import('node:url');
  const T=await import(pathToFileURL(process.env.THREE_MODULE_DIR+'/build/three.module.js'));
  const scene=new T.Scene(),rig=new T.Group(),hips=new T.Bone(),spine1=new T.Bone();
  hips.position.y=.9;spine1.position.y=.35;hips.add(spine1);rig.position.set(1,0,-3);rig.add(hips);scene.add(rig);
  const camera=new T.PerspectiveCamera(),origin=new T.Vector3(0,1.4,0),fx=createComicEffects(T,{scene,bonesOf:()=>({hips,spine1}),context:()=>null,listener:()=>origin,voiceEnabled:()=>true});
  assert(fx.begin({key:'test',rig,model:'barista'},false,origin,100,true));
  fx.draw(150,camera);
  const active=fx.active.get('test'),f=active.fx,center=new T.Vector3();spine1.getWorldPosition(center);
  assert.deepEqual(f.path[0].toArray(),origin.toArray());
  assert(f.path.at(-1).distanceTo(origin)<center.distanceTo(origin));assert.equal(f.bolts.visible,false);
  fx.restore();fx.draw(240,camera);
  spine1.getWorldPosition(center);assert(f.path.at(-1).distanceTo(center)<1e-6);
  assert(f.corona.visible&&f.bolts.visible);
  for(const r of f.ribbons){assert(r.ribbon.visible);assert(r.positions.every(Number.isFinite));}
  fx.restore();fx.draw(900,camera);
  assert(f.ribbons.every(r=>!r.ribbon.visible));assert(!f.corona.visible);
  fx.restore();fx.clear();assert.deepEqual(scene.children,[rig]);assert.equal(fx.active.size,0);
});
test('driver visual-only overlay leaves authoritative pose and shock timer alone',{skip:!process.env.THREE_MODULE_DIR},async()=>{
  const {pathToFileURL}=await import('node:url');
  const T=await import(pathToFileURL(process.env.THREE_MODULE_DIR+'/build/three.module.js'));
  const scene=new T.Scene(),rig=new T.Group(),hips=new T.Bone(),spine1=new T.Bone();
  hips.position.y=.85;spine1.position.y=.3;hips.add(spine1);rig.add(hips);scene.add(rig);
  rig.userData.shockUntil=1234;const pose=hips.position.clone(),origin=new T.Vector3(0,1.4,2);
  const camera=new T.PerspectiveCamera(),fx=createComicEffects(T,{scene,bonesOf:()=>({hips,spine1}),context:()=>null,listener:()=>origin,voiceEnabled:()=>true});
  assert(fx.beginTether({key:'rage-driver:7',rig,model:'barista'},origin,100));
  assert.equal(fx.forRig(rig),undefined);
  fx.draw(260,camera);assert(hips.position.equals(pose));assert.equal(rig.userData.shockUntil,1234);
  assert(fx.active.get('rage-driver:7').fx.corona.visible);fx.restore();
  fx.draw(900,camera);fx.restore();
  assert.equal(fx.active.size,0);assert.equal(rig.userData.shockUntil,1234);assert(hips.position.equals(pose));
  assert.deepEqual(scene.children,[rig]);
});

test('cartoon hit holds original range, arcs and bounded recovery while staggering actual palm and foot beats',()=>{
 for(const kind of ['fist','bat','blaster']){
  const flight=Array.from({length:466},(_,i)=>flightFrame(i/100,kind));
  assert.equal(flight.at(-1).phase,'done');assert.equal(flight.at(-1).distance,flight[210].distance);
  assert.equal(flight.at(-1).height,0);assert(flight.some(f=>f.recoil>.9));
  assert(flight.some(f=>f.spread>.9));assert(flight.some(f=>f.airTuck>.9));
  assert(flight.some(f=>f.landingReach>.9));assert(flight.some(f=>f.phase==='roll'));
  assert(flight.some(f=>f.handLead>.9&&f.handTrail<.9));
  assert(flight.some(f=>f.leadPlant>.8&&f.trailPlant<.6));
  assert(flight.some(f=>f.squat>.85&&f.kneeling>.85));
  assert(flight.some(f=>f.stand>.9&&f.squat<.1));
  assert(flight.every(f=>Object.values(f).filter(n=>typeof n==='number').every(Number.isFinite)));
  assert(flight.filter(f=>f.done).length===1);
  const f=flightFrame(.3,kind);
  assert.equal(flightLandingEvents(f,f.impactAge+.01,0).length,1);
  assert.equal(flightLandingEvents(f,f.bounceAge+.01,f.impactAge+.01).length,1);
  assert.equal(flightLandingEvents(f,4.2,0).length,0);
 }
});
