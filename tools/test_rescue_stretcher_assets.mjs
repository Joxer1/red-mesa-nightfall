import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {test} from 'node:test';
import {createMedicTreatment} from '../son-cikis/medic-treatment.mjs';
import {createRescueCarrierGrip,createRescuePatientPose,installRescueStretcherView,rescueStretcherContact} from '../son-cikis/rescue-stretcher-view.mjs';

const dep=process.env.THREE_MODULE_DIR;
const THREE=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');

function untexturedGLB(bytes){
  // Preserve the real GLB binary, mesh and skin; omit its textures for Node.
  const jsonEnd=20+bytes.readUInt32LE(12);
  const gltf=JSON.parse(bytes.subarray(20,jsonEnd));
  for(const p of ['images','textures','samplers'])delete gltf[p];
  for(const mat of gltf.materials||[]){
    for(const key of Object.keys(mat))if(key.endsWith('Texture'))delete mat[key];
    for(const key of Object.keys(mat.pbrMetallicRoughness||{})){
      if(key.endsWith('Texture'))delete mat.pbrMetallicRoughness[key];
    }
  }
  const str=JSON.stringify(gltf),json=Buffer.from(str.padEnd((str.length+3)&~3,' '));
  const head=Buffer.from(bytes.subarray(0,20)),body=bytes.subarray(jsonEnd);
  head.writeUInt32LE(20+json.length+body.length,8);
  head.writeUInt32LE(json.length,12);
  const glb=Buffer.concat([head,json,body]);
  return glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength);
}


const parse=bytes=>new GLTFLoader().parseAsync(untexturedGLB(bytes),'');
const asset=new URL('../son-cikis/assets/police-open/emergency-stretcher.glb',import.meta.url);
const characters=process.env.SON_CIKIS_CHARACTER_ASSETS;
const vector=({x,y,z})=>new THREE.Vector3(x,y,z);

test('CC0 stretcher deck, ground clearance and four end anchors match the actual model',async()=>{
  const {scene}=await parse(await readFile(asset));
  // The general emergency mount marks assets hidden. The rig must unhide
  // the child as well as the outer wrapper for the first scene to work.
  scene.visible=false;
  const view=installRescueStretcherView(THREE,scene);
  const frame={x:7,y:.31,z:11,yaw:1.17,visible:true,carryWeight:0};
  view.update(frame,.12);
  assert.equal(scene.visible,true);
  assert.equal(view.root.visible,true);
  view.root.updateMatrixWorld(true);
  const bounds=new THREE.Box3().setFromObject(view.root);
  assert.ok(bounds.min.y>=.108&&bounds.min.y<=.14,'wheels retract to the actual ground');
  for(let crew=0;crew<2;crew++)for(let hand=0;hand<2;hand++){
    const hit=vector(rescueStretcherContact(frame,crew,hand));
    assert.ok(bounds.clone().expandByScalar(.025).containsPoint(hit),'contact lies within the imported deck');
    const local=view.root.worldToLocal(hit);
    assert.ok(Math.abs(Math.abs(local.z)-.94)<1e-6);
    assert.ok(Math.abs(Math.abs(local.x)-.23)<1e-6);
    assert.ok(Math.sign(local.z)===(crew?1:-1));
  }
  view.update(null);
  assert.equal(view.root.visible,false);
});

test('both real walking crews keep left and right wrists at opposite stretcher ends', {skip:!characters}, async()=>{
  for(const [crew,id] of ['paramedic-f','paramedic'].entries()){
    const {scene:actor,animations}=await parse(await readFile(join(characters,id+'.glb')));
    const side=crew?1:-1;
    const mixer=new THREE.AnimationMixer(actor),grip=createRescueCarrierGrip(THREE);
    mixer.clipAction(animations.find(clip=>clip.name==='walk')).play();
    const wrists=['Left','Right'].map(side=>actor.getObjectByName('mixamorig'+side+'Hand'));
    let maxError=0;
    for(const yaw of [0,1.17,Math.PI,-2]){
      for(let t=0;t<1;t+=.13){
        const frame={x:7,y:.99,z:11,yaw,visible:true,carryWeight:1};
        actor.position.set(frame.x+Math.sin(yaw)*1.15*side,0,frame.z+Math.cos(yaw)*1.15*side);
        actor.rotation.y=yaw+(crew?Math.PI:0);
        mixer.setTime(t);
        const original=wrists.map(w=>w.getWorldPosition(new THREE.Vector3()));
        grip.poseCarrier(actor,{position:frame,yaw},crew,1,frame);
        for(const [i,hand] of wrists.entries()){
          const target=vector(rescueStretcherContact(frame,crew,i));
          maxError=Math.max(maxError,target.distanceTo(hand.getWorldPosition(new THREE.Vector3())));
        }
        grip.restoreCarrierPose();
        wrists.forEach((w,i)=>assert.ok(w.getWorldPosition(new THREE.Vector3()).distanceTo(original[i])<1e-5));
      }
    }
    assert.ok(maxError<.022,id+' worst wrist error '+maxError.toFixed(4)+' m');
  }
});

test('real medic reaches the casualty torso, not the camera or a foot anchor', {skip:!characters}, async()=>{
  for(const [crew,id] of ['paramedic-f','paramedic'].entries()){
    const {scene:actor,animations}=await parse(await readFile(join(characters,id+'.glb')));
    const mixer=new THREE.AnimationMixer(actor),overlay=createMedicTreatment({THREE});
    mixer.clipAction(animations.find(clip=>clip.name==='idle')).play();
    const wrist=actor.getObjectByName('mixamorig'+(crew?'Right':'Left')+'Hand');
    const center={x:9,y:.1,z:15};
    for(const yaw of [0,.81,2.71,-1.81]){
      const side=crew?1:-1, across={x:Math.cos(yaw),z:-Math.sin(yaw)};
      const along={x:Math.sin(yaw),z:Math.cos(yaw)};
      const dx=side*(.40*across.x+.32*along.x),dz=side*(.40*across.z+.32*along.z),length=Math.hypot(dx,dz);
      actor.position.set(center.x+dx,center.y,center.z+dz);
      actor.rotation.y=Math.atan2(-dx,-dz);
      mixer.setTime(.345);
      const touch={x:center.x+.24*dx/length,y:center.y+.26,z:center.z+.24*dz/length};
      assert.equal(overlay.apply(actor,{weight:1,age:13700,index:crew,victim:center,patientContact:touch,groundAt:()=>center.y}),true);
      const error=wrist.getWorldPosition(new THREE.Vector3()).distanceTo(vector(touch));
      assert.ok(error<.038,id+' actual wrist within 3.8 cm: '+error.toFixed(4));
      overlay.restore();
    }
  }
});

test('real prone patient tucks bind-pose hands onto the deck and restores normal avatar rig', {skip:!characters}, async()=>{
  const {scene:avatar}=await parse(await readFile(join(characters,'office-worker.glb')));
  const pose=createRescuePatientPose(THREE);
  const hands=['Left','Right'].map(side=>avatar.getObjectByName('mixamorig'+side+'Hand'));
  avatar.position.set(2,1.10,4.78);avatar.rotation.set(-Math.PI/2,0,0);
  const baseline=hands.map(h=>h.getWorldPosition(new THREE.Vector3()));
  assert.ok(baseline.some(h=>Math.abs(h.x-2)>.35));
  assert.equal(pose.apply(avatar,1),true);
  const solved=hands.map(h=>h.getWorldPosition(new THREE.Vector3()));
  assert.ok(solved.every(h=>Math.abs(h.x-2)<.24&&h.y>1&&h.y<1.39),'both wrists on the patient’s side of deck');
  pose.restore();
  hands.forEach((h,i)=>assert.ok(h.getWorldPosition(new THREE.Vector3()).distanceTo(baseline[i])<1e-5));
});
