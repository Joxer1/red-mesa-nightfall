import * as nodeFs from 'node:fs';
import assert from 'node:assert/strict';
import test from 'node:test';
import * as THREE from 'three';
import {LOCAL_BODY_LAYER,mountFirstPersonBody,sampleLocalCampWalk,withLocalBodyView,blendLocalLocomotion} from '../son-cikis/local-player-body.mjs';
import {campReadySample,CAMP_READY_LIBRARY} from '../son-cikis/camp-ready-motion.mjs';
import {makeViewGait,stepViewGait} from '../son-cikis/player-gait.mjs';

function playerRig(){
  const world=new THREE.Group(),body=new THREE.Group();
  world.add(body);
  const meshes=['hips','chest','head','neck','upperArm_L','lowerArm_R','hand_L','foot_L','foot_R'].map(name=>{
    const m=new THREE.Mesh(new THREE.BoxGeometry(.1,.1,.1));m.name=name;body.add(m);return m;
  });
  const make=(name,parent,x,y,z)=>{
    const b=new THREE.Bone();b.name='mixamorig:'+name;b.position.set(x,y,z);parent.add(b);return b;
  };
  const hips=make('Hips',body,0,.875,0),legs=[];
  for(const [side,sign] of [['Left',1],['Right',-1]]){
    const u=make(side+'UpLeg',hips,.097*sign,-.169,0),k=make(side+'Leg',u,0,-.265,0);
    legs.push({u,k,ankle:make(side+'Foot',k,0,-.333,0)});
  }
  world.updateMatrixWorld(true);
  return {world,body,meshes,hips,legs};
}

test('body meshes are private to the walking camera, headless, and never double the action arms',()=>{
  const {body,meshes}=playerRig(),skin=mountFirstPersonBody(THREE,body);
  const camera=new THREE.PerspectiveCamera(),other=new THREE.PerspectiveCamera();
  const [hips,chest,head,neck,upper,fore,hand,foot]=meshes;
  assert.equal(skin.pose({visible:true,lookDown:1}),true);
  assert.equal(body.visible,true);assert.equal(head.visible,false);assert.equal(neck.visible,false);
  assert.ok([upper,fore,hand].every(m=>m.visible));
  assert.ok([hips,chest,upper,foot].every(m=>m.layers.isEnabled(LOCAL_BODY_LAYER)&&!m.castShadow));
  assert.ok(!camera.layers.test(hips.layers));
  const mask=camera.layers.mask;
  assert.throws(()=>withLocalBodyView(camera,true,()=>{
    assert.ok(camera.layers.test(hips.layers));assert.ok(!other.layers.test(hips.layers));
    throw new Error('test render failure');
  }),/render failure/);
  assert.equal(camera.layers.mask,mask);
  assert.equal(skin.pose({visible:true,lookDown:1,handsBusy:true}),false);
  assert.ok([upper,fore,hand].every(m=>!m.visible));
  assert.equal(skin.pose({visible:false,lookDown:1}),false);
  assert.equal(body.visible,false);
});

test('looking up, forward or down never swaps in a floating empty arm',()=>{
  const {body,meshes}=playerRig(),skin=mountFirstPersonBody(THREE,body);
  const camera=new THREE.PerspectiveCamera(),arm=meshes[4],foot=meshes[7];
  for(const crouchAmount of [0,1]){
    for(const handsBusy of [false,true,false]){
      for(const pitch of [-1.45,-.56,0,.56,1.45,.12,-1.45]){
        camera.rotation.x=pitch;
        skin.restore();
        const useBodyArms=skin.pose({visible:true,crouchAmount,handsBusy});
        assert.equal(useBodyArms,!handsBusy);
        assert.equal(arm.visible,!handsBusy);
        assert.equal(foot.visible,true);
        assert.equal(body.visible,true);
      }
    }
  }
  const {readFileSync}=nodeFs;
  const html=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
  const draw=html.slice(html.indexOf('function drawLocalFirstPersonBody('),html.indexOf('const livingStoryPerformance'));
  assert.doesNotMatch(draw,/lookDown|pitchPivot/);
  assert.match(draw,/if\(worldArms\)h.root.visible=false/);
});
test('crouch bends both knees and keeps the boots at their floor height',()=>{
  const {body,hips,legs}=playerRig(),skin=mountFirstPersonBody(THREE,body);
  const y=node=>node.getWorldPosition(new THREE.Vector3()).y;
  const z=node=>node.getWorldPosition(new THREE.Vector3()).z;
  const before=y(hips),feet=legs.map(({ankle})=>y(ankle));
  skin.pose({visible:true,lookDown:1,crouchAmount:1});
  assert.ok(before-y(hips)>.32);
  legs.forEach(({u,k,ankle},i)=>{
    assert.ok(Math.abs(y(ankle)-feet[i])<.068);
    // Rig faces -Z after being mounted on the first-person player.
    assert.ok(z(u)-z(k)>.12);
  });
  skin.restore();
  assert.ok(Math.abs(before-y(hips))<.001);
});

test('local steps sample the exact campground clip and the added recoil obeys reduced motion',()=>{
  const span=CAMP_READY_LIBRARY.walk.duration;
  const action={time:-1,getClip:()=>({duration:span})};
  sampleLocalCampWalk(action,1.33);
  assert.equal(action.time,campReadySample('walk',span,1.33*.94,0,0));
  const dt=1/60,gait=makeViewGait(),reduced=makeViewGait();
  const a=[],b=[];
  for(let i=0;i<120;i++){
    a.push(stepViewGait(gait,{delta:dt,travel:4.2*dt}));
    b.push(stepViewGait(reduced,{delta:dt,travel:4.2*dt,reduceMotion:true}));
  }
  assert.ok(a.some(frame=>Math.abs(frame.pitch)>.009));
  assert.ok(a.every(frame=>Math.abs(frame.pitch)<=.013));
  assert.ok(b.every(frame=>Math.abs(frame.pitch)===0));
  assert.deepEqual(a.map(f=>f.stridePhase),b.map(f=>f.stridePhase));
});

test('returning to free look clears half-turns left by a temporary pose',()=>{
  const {body,world}=playerRig(),skin=mountFirstPersonBody(THREE,body);
  world.rotation.y=-Math.PI/2;
  body.quaternion.setFromAxisAngle(new THREE.Vector3(0,1,0),Math.PI);
  assert.ok(Math.abs(body.rotation.x)>3&&Math.abs(body.rotation.z)>3,'quaternion conversion fixture');
  skin.pose({visible:true});
  const forward=new THREE.Vector3(0,0,1).applyQuaternion(body.getWorldQuaternion(new THREE.Quaternion()));
  assert.ok(forward.x>.999,'look direction and avatar forward agree when standing');
  assert.equal(body.rotation.x,0);
  assert.equal(body.rotation.z,0);
});

test('locomotion never leaks the T-pose when vehicle animation stops or controls change mid-fade',()=>{
  const root=new THREE.Group(),shoulder=new THREE.Bone();
  shoulder.name='upperArm';root.add(shoulder);
  const mixer=new THREE.AnimationMixer(root),actions={};
  const expected={idle:1.25,walk:1.45,run:1.06};
  for(const [name,angle] of Object.entries(expected)){
    const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),angle);
    const values=[...q.toArray(),...q.toArray()];
    actions[name]=mixer.clipAction(new THREE.AnimationClip(name,1,[
      new THREE.QuaternionKeyframeTrack('upperArm.quaternion',[0,1],values)
    ]));
  }
  const rig={actions,currentAction:null};
  const axis=new THREE.Vector3(1,0,0);
  const sequence=[['walk',.016],['run',.016],['idle',.029],['walk',.020],['run',.044],['walk',.016],['walk',.20]];
  for(let round=0;round<2;round++){
    mixer.stopAllAction();rig.currentAction=null;
    for(const [name,dt] of sequence){
      blendLocalLocomotion(rig,name,dt);mixer.update(dt);
      const weight=Object.values(actions).filter(a=>a.isScheduled()).reduce((w,a)=>w+a.getEffectiveWeight(),0);
      assert.ok(Math.abs(1-weight)<1e-6);
      assert.ok(axis.clone().applyQuaternion(shoulder.quaternion).y>.85,'arms must stay down, not revert to the bind pose');
    }
  }
  assert.equal(actions.idle.isScheduled(),false);
  assert.equal(actions.run.isScheduled(),false);
  assert.equal(actions.walk.getEffectiveWeight(),1);
});
