import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {PLAYABLE_AVATARS} from '../son-cikis/player-avatar-selection.mjs';
import {prepareQuaterniusPlayerRig} from '../son-cikis/quaternius-player-rig.mjs';
import {prepareQuaterniusPlayerMesh} from '../son-cikis/quaternius-player-mesh.mjs';
import {createQuaterniusInteractionLimbs} from '../son-cikis/quaternius-interaction-limbs.mjs';
import {createNativeCameraArms} from '../son-cikis/native-arm-contact.mjs';

const game=new URL('../son-cikis/',import.meta.url);

// Keep geometry, skin and animation identical to the shipped GLB while
// bypassing browser-only image decoding in this node geometry check.
async function load(path){
  const binary=await readFile(new URL(path,game));
  const end=20+binary.readUInt32LE(12);
  const doc=JSON.parse(binary.subarray(20,end));
  delete doc.images;
  delete doc.textures;
  delete doc.samplers;
  for(const material of doc.materials??[]){
    for(const layer of [material,material.pbrMetallicRoughness??{}]){
      for(const name of Object.keys(layer).filter(key=>key.endsWith('Texture')))delete layer[name];
    }
  }
  doc.buffers[0].uri='data:application/octet-stream;base64,'+binary.subarray(end+8).toString('base64');
  globalThis.ProgressEvent??=class {constructor(type,options){this.type=type;Object.assign(this,options);}};
  return new GLTFLoader().parseAsync(JSON.stringify(doc),'');
}
const motions=Object.fromEntries(await Promise.all(['idle','walk','run'].map(async mode=>
  [mode,await load('assets/station-scenery/rebuild/motion/'+mode+'.glb')])));

for(const avatar of PLAYABLE_AVATARS)test(avatar.label+' model uses shared ready-made in-place motions and keeps native fingers',async()=>{
  const source=await load(avatar.file);
  const prepared=prepareQuaterniusPlayerRig(THREE,source,{motions});
  assert.ok(prepared,'model has every required skeletal landmark');
  const {scene,animations}=prepared;
  const report=prepareQuaterniusPlayerMesh(THREE,scene,{weighted:true});
  assert.ok(report);
  assert.ok(Object.values(report.parts).every(n=>n>0),'camera and world view have the complete weighted mesh');
  assert.ok(report.triangles<24000,'player model fits the web triangle budget');
  assert.ok(createQuaterniusInteractionLimbs(THREE,scene));
  const mixer=new THREE.AnimationMixer(scene);
  for(const [mode,library] of Object.entries(motions)){
    const clip=animations.find(item=>item.name==='player-authored-'+mode);
    assert.ok(clip);
    assert.equal(clip.duration,library.animations[0].duration);
    const hip=clip.tracks.find(track=>track.name==='mixamorigHips.position');
    if(hip)for(let i=0;i<hip.values.length;i+=3){
      assert.equal(hip.values[i],hip.values[0]);
      assert.equal(hip.values[i+2],hip.values[2]);
    }
    const arm=scene.getObjectByName('mixamorigRightForeArm');
    const action=mixer.clipAction(clip).reset().play();
    mixer.setTime(0);
    const start=arm.quaternion.clone();
    mixer.setTime(clip.duration*.38);
    assert.ok(arm.quaternion.angleTo(start)>1e-4,'the imported clip moves the new body');
    action.stop();
  }
  const native=createNativeCameraArms(THREE,new THREE.PerspectiveCamera(),scene);
  assert.ok(native,'new hands keep the articulated first-person contact rig');
  native.dispose();
});
