import test from 'node:test';
import assert from 'node:assert/strict';
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import fs from 'node:fs';
const dep=process.env.THREE_MODULE_DIR;
const THREE=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
import {CAMP_READY_LIBRARY,CAMP_READY_NAMES,CAMP_WALK_STRIDE,campReadySample,
  createCampWalkClip,installCampReadyMotion,sampleSharedCampWalk,stepSharedCampWalk} from '../son-cikis/camp-ready-motion.mjs';
import {CAMP_LIBRARY_BONES} from '../son-cikis/assets/station-scenery/camp-motions/camp-library-data.mjs';

function build(){
  const root=new THREE.Group(),bones={};
  for(const [i,key] of CAMP_LIBRARY_BONES.entries()){
    const bone=new THREE.Bone();bone.name='mixamorig'+key;
    bone.position.set(.101+i*.02,1.002, -.120);
    bone.rotateY(i*.025);
    bones[key]=bone;root.add(bone);
  }
  return {root,bones};
}
test('shared walking is the identical current camper animation on each rig’s bind axes',()=>{
  const a=build(),b=build();
  b.bones.hips.position.y=.92;
  b.bones.leftleg.rotateZ(.61);
  const clip=createCampWalkClip(THREE,a.bones);
  const {duration,samples}=CAMP_READY_LIBRARY.walk;
  assert.equal(clip.name,CAMP_READY_NAMES.walk);
  assert.equal(clip.duration,duration);
  const existing=new THREE.AnimationClip('carry',1,[]);
  a.root.userData.animationController={animations:[existing,clip]};
  assert.ok(installCampReadyMotion(THREE,a.root,a.bones));
  assert.equal(a.root.userData.animationController.animations.filter(c=>c.name===clip.name).length,1);
  assert.equal(a.root.userData.animationController.animations.find(c=>c.name===clip.name),clip);
  assert.ok(a.root.userData.animationController.animations.includes(existing));
  const retargeted=createCampWalkClip(THREE,b.bones);
  for(const [i,key] of CAMP_LIBRARY_BONES.entries()){
    const original=a.bones[key].quaternion.clone(),other=b.bones[key].quaternion.clone();
    for(let f=0;f<samples.length;f++){
      const source=new THREE.Quaternion().fromArray(samples[f],3+i*4).normalize();
      const k=new THREE.Quaternion().fromArray(clip.tracks[i].values,f*4).normalize().multiply(original.clone().invert());
      const q=new THREE.Quaternion().fromArray(retargeted.tracks[i].values,f*4).normalize().multiply(other.clone().invert());
      assert.ok(Math.abs(source.dot(k))>.9999998);
      assert.ok(Math.abs(source.dot(q))>.9999998);
    }
  }
  for(const [values,bones] of [[clip.tracks.at(-1).values,a.bones],[retargeted.tracks.at(-1).values,b.bones]]){
    assert.ok(Math.abs(values[0]-bones.hips.position.x)<1e-6);
    assert.ok(Math.abs(values[2]-bones.hips.position.z)<1e-6);
    assert.equal(values[0],values.at(-3),'no root-motion loop jump');
    assert.equal(values[2],values.at(-1),'no root-motion loop jump');
  }
});
test('walking matches the camper phase by distance without moving the avatar root or changing special poses',()=>{
  const {root,bones}=build(),clip=createCampWalkClip(THREE,bones);
  const mixer=new THREE.AnimationMixer(root),action=mixer.clipAction(clip).play();
  for(const meters of [0,.15,.337,.59,.93,4.78]){
    assert.ok(sampleSharedCampWalk(action,meters));
    assert.equal(action.time,campReadySample('walk',clip.duration,meters,0,0));
  }
  stepSharedCampWalk(root,mixer,action,1/60,.01);
  assert.ok(Math.abs(action.time-campReadySample('walk',clip.duration,.045*CAMP_WALK_STRIDE+.01,0,0))<1e-8);
  root.position.set(44,0,55);
  const previous=action.time;
  stepSharedCampWalk(root,mixer,action,1/60);
  assert.ok(Math.abs(action.time-previous)<1e-8);
  assert.deepEqual(root.position.toArray(),[44,0,55]);
  const solo=new THREE.AnimationMixer(root),sit=solo.clipAction(new THREE.AnimationClip('sit',1,[])).play();
  stepSharedCampWalk(root,solo,null,.1);
  assert.ok(Math.abs(sit.time-.1)<1e-8,'seat timelines keep native time when gait is inactive');
});

const liveCharacters=fileURLToPath(new URL('../son-cikis/assets/polymolly/characters/',import.meta.url));
test('every mounted production Mixamo character binds and plays the same camper leg cycle',
  {skip:!fs.existsSync(resolve(liveCharacters,'camper.glb'))},async()=>{
  const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');
  globalThis.self=globalThis;
  globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
  const files=fs.readdirSync(liveCharacters).filter(n=>n.endsWith('.glb'));
  assert.ok(files.length>=2);
  const {samples}=CAMP_READY_LIBRARY.walk;
  for(const name of files){
    const file=fs.readFileSync(resolve(liveCharacters,name));
    const {scene,animations}=await new GLTFLoader().parseAsync(file.buffer.slice(file.byteOffset,file.byteOffset+file.length),'');
    const bones={};
    scene.traverse(n=>{if(n.isBone)bones[n.name.toLowerCase().replace(/^mixamorig:?/,'').replace(/[^a-z0-9]/g,'')]=n;});
    const clip=createCampWalkClip(THREE,bones);
    assert.ok(clip,name);
    const controller={animations,mixer:new THREE.AnimationMixer(scene)};
    scene.userData.animationController=controller;
    assert.ok(installCampReadyMotion(THREE,scene,bones));
    assert.equal(controller.animations.find(c=>c.name===CAMP_READY_NAMES.walk),clip,name);
    for(const label of ['leftleg','rightleg','leftarm','rightarm']){
      const i=CAMP_LIBRARY_BONES.indexOf(label),bind=bones[label].quaternion.clone().invert();
      for(const f of [0,3,9,samples.length-1]){
        const q=new THREE.Quaternion().fromArray(clip.tracks[i].values,4*f).normalize().multiply(bind);
        const expected=new THREE.Quaternion().fromArray(samples[f],3+4*i).normalize();
        assert.ok(Math.abs(q.dot(expected))>.9999998,name+' '+label);
      }
    }
    const action=controller.mixer.clipAction(clip).play();
    sampleSharedCampWalk(action,.43);
    controller.mixer.update(0);
    assert.ok(bones.leftfoot.position.toArray().every(Number.isFinite),name);
    assert.ok(!animations.includes(clip),'do not write into the asset’s animation list');
  }
});
