import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {createHomeMealRig,homeMealContact,homeMealStage} from '../son-cikis/home-meal-motion.mjs';
import {createHomeCupWater,homeDrinkFill} from '../son-cikis/home-cup-water.mjs';
import {contactTriangle} from '../son-cikis/rig-contact.mjs';

test('home eating is place, grip, two bites, then release without resizing the hands',()=>{
  const fixed=new T.Vector3(0,1.093,0),mouth=new T.Vector3(0,1.48,.24),face=new T.Quaternion();
  const pose=(t,amount)=>homeMealContact(T,fixed,mouth,face,{t,mouth:amount});
  assert.equal(homeMealStage(.19).hold,false);
  assert.equal(homeMealStage(.225).hold,true);
  assert.deepEqual(pose(.20,0).center.toArray(),fixed.toArray());
  for(const t of [.392,.70]){
    const p=pose(t,1),rawTip=new T.Vector3(.081*p.width,.004,.079*p.portion);
    const tip=rawTip.applyQuaternion(p.orientation).add(p.center);
    assert.ok(tip.distanceTo(mouth)<=.007,'the toast edge, not the wrist, is the mouth contact');
    for(const g of p.hands){
      const at=g.pad.clone().sub(p.center).applyQuaternion(p.orientation.clone().invert());
      assert.ok(Math.abs(at.x-(g.side<0?-.051:.094)*p.width)<1e-9,'use the real diagonal/straight sandwich sides');
      assert.equal(Math.sign(at.x),g.side);
    }
  }
  assert.equal(homeMealStage(.81).hold,false);
  const footprint=t=>homeMealStage(t).width*homeMealStage(t).portion;
  assert.equal(footprint(.35),1,'no shrinking during the lift');
  assert.ok(footprint(.51)<.59&&footprint(.51)>.54,'the first bite removes a visible fraction');
  assert.ok(footprint(.80)<.27,'move both dimensions visibly by the second bite');
});
const entry=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
test('both local and remote eating route through the same rig',()=>{
  assert.ok(entry.includes('homeMealVisual(avatar,playerBody,frame,fixture,localMeal,true)'));
  assert.ok(entry.includes('homeMealVisual(avatar,group,frame,fixture,remote.homeProp)'));
  assert.ok(entry.includes('stationHome?.updateActivityVisual(nativeMeal)'));
});
const sameSolver=Function('THREE','contactTriangle',entry.slice(entry.indexOf('function swingJointToWorld('),entry.indexOf('function resetContactRoot('))+'\nreturn solveContactArm;')(T,contactTriangle);
function noImages(buffer){
  const json=JSON.parse(buffer.subarray(20,20+buffer.readUInt32LE(12)).toString());
  for(const m of json.materials||[]){
    for(const k of ['normalTexture','occlusionTexture','emissiveTexture'])delete m[k];
    if(m.pbrMetallicRoughness)for(const k of ['baseColorTexture','metallicRoughnessTexture'])delete m.pbrMetallicRoughness[k];
  }
  delete json.images;delete json.textures;
  const start=28+buffer.readUInt32LE(12);
  json.buffers[0].uri='data:application/octet-stream;base64,'+buffer.subarray(start).toString('base64');
  return JSON.stringify(json);
}
function boneMap(actor){
  const out={};
  actor.traverse(b=>{if(b.isBone)out[b.name.toLowerCase().replace(/^mixamorig:?/,'').replace(/[^a-z0-9]/g,'')]=b;});
  return out;
}
test('both toast grips meet the shipped GLB instead of a rectangular proxy',async()=>{
  globalThis.ProgressEvent??=class {};
  const file=new URL('../son-cikis/assets/station-home/interior/meal.glb',import.meta.url);
  const asset=await new GLTFLoader().parseAsync(noImages(readFileSync(file)),'');
  const mesh=asset.scene,anchor=new T.Group();
  const bounds=new T.Box3().setFromObject(mesh);
  mesh.position.copy(bounds.getCenter(new T.Vector3())).negate();
  const normalization=new T.Group();
  normalization.scale.set(.20,.11,.19).divide(bounds.getSize(new T.Vector3()));
  anchor.add(normalization);normalization.add(mesh);
  for(const [t,bite] of [[.218,0],[.42,1],[.52,0],[.69,1],[.8,.13]]){
    const pose=homeMealContact(T,new T.Vector3(),new T.Vector3(0,.28,.31),new T.Quaternion(),{t,mouth:bite});
    anchor.position.copy(pose.center);anchor.quaternion.copy(pose.orientation);
    anchor.scale.set(pose.width,1,pose.portion);anchor.updateMatrixWorld(true);
    for(const grip of pose.hands){
      const cast=new T.Raycaster(grip.pad.clone().addScaledVector(grip.palm,-.10),grip.palm,.015,.15);
      const hit=cast.intersectObject(anchor,true)[0];
      assert.ok(hit&&hit.point.distanceTo(grip.pad)<.007,`both palm pads reach bread during stage ${t}, side ${grip.side}`);
      assert.ok(Math.abs(grip.along.dot(grip.palm))<.001,'fingers follow the side face rather than enter it');
    }
  }
});

test('liquid stays within the real hexagonal glass and empties only during the sip',async()=>{
  globalThis.ProgressEvent??=class {};
  const file=new URL('../son-cikis/assets/station-home/interior/cup.glb',import.meta.url);
  const {scene}=await new GLTFLoader().parseAsync(noImages(readFileSync(file)),'');
  const glass=new T.Group(),bounds=new T.Box3().setFromObject(scene);
  glass.scale.set(.11,.21,.11).divide(bounds.getSize(new T.Vector3()));
  scene.position.copy(bounds.getCenter(new T.Vector3())).negate();glass.add(scene);
  const parent=new T.Group(),water=createHomeCupWater(T);parent.add(water,glass);
  const getPositions=()=>water.geometry.attributes.position;
  let last=Infinity;
  for(const [t,tilt] of [[.1,0],[.35,.40],[.44,.62],[.53,.82],[.64,.82],[.69,.82]]){
    parent.rotation.x=tilt;
    const fill=homeDrinkFill(t);water.userData.setFill(fill);parent.updateMatrixWorld(true);
    assert.ok(fill<=last);last=fill;
    if(t>=.69){assert.equal(water.visible,false);continue;}
    assert.ok(water.visible);
    const points=getPositions(),heights=[];
    for(let i=0;i<6;i++){
      const v=new T.Vector3().fromBufferAttribute(points,i+6);
      assert.ok(v.y>=-.08&&v.y<=.099,'water cannot escape the actual rim or bottom');
      assert.ok(Math.hypot(v.x,v.z)<.042,'water cannot escape the actual glass walls');
      if(v.y>-.078&&v.y<.097)heights.push(parent.localToWorld(v).y);
    }
    if(heights.length>=2)assert.ok(Math.max(...heights)-Math.min(...heights)<.001,'surface is horizontal while the glass tilts');
  }
  assert.equal(homeDrinkFill(.35),homeDrinkFill(0));
  assert.ok(homeDrinkFill(.54)>0&&homeDrinkFill(.54)<.6);
  assert.ok(entry.includes('remote.homeProp.userData.updateLiquid(frame.t)'));
});

const ids=process.env.SON_CIKIS_MEAL_TEST_AVATARS?.split(',')||[];
test('real Poly Molly model wrists, palms and elbows maintain reach and limb length through both bites',{skip:!ids.length},async()=>{
  globalThis.ProgressEvent??=class {};
  for(const file of ids){
    const asset=await new GLTFLoader().parseAsync(noImages(readFileSync(file)),'');
    const actor=asset.scene,root=new T.Group();root.add(actor);
    root.position.set(0,0,.35);actor.rotation.y=Math.PI;
    const mix=new T.AnimationMixer(actor);mix.clipAction(asset.animations.find(a=>a.name==='idle')).play();mix.update(.2);
    const bones=boneMap(actor),vec=()=>new T.Vector3(),pos=b=>b.getWorldPosition(vec());
    const rig=createHomeMealRig(T,()=>bones,sameSolver,()=>new T.Group());
    const fixture=new T.Vector3(0,1.093,0),face=new T.Quaternion();
    const armLengths=key=>[pos(bones[key+'arm']).distanceTo(pos(bones[key+'forearm'])),pos(bones[key+'forearm']).distanceTo(pos(bones[key+'hand']))];
    const initial=['left','right'].map(armLengths);
    for(const [t,amount] of [[.217,0],[.34,.62],[.40,1],[.52,0],[.68,1],[.79,.11]]){
      rig.restore(actor);
      const mouth=pos(bones.head).add(new T.Vector3(0,-.075,-.135));
      const pose=homeMealContact(T,fixture,mouth,face,{t,mouth:amount});
      rig.apply(actor,pose);
      for(const [i,key] of ['left','right'].entries()){
        const grip=pose.hands[i],wrist=bones[key+'hand'];
        const expected=grip.wrist;
        assert.ok(pos(wrist).distanceTo(expected)<.030,file+' '+t+' '+key+' wrist miss '+pos(wrist).distanceTo(expected));
        armLengths(key).forEach((d,j)=>assert.ok(Math.abs(d-initial[i][j])<1e-6,'no arm stretch'));
        assert.ok(Math.abs(pos(bones[key+'forearm']).x)>.112,file+' '+t+' '+key+' elbow x '+pos(bones[key+'forearm']).x);
      }
    }
    rig.restore(actor);
    assert.equal(actor.getObjectByName('hand_L').visible,true);
    assert.equal(actor.getObjectByName('hand_R').visible,true);
  }
});
