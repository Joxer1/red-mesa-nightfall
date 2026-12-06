import assert from 'node:assert/strict';
import test from 'node:test';
import {quaterniusMixamoName,prepareQuaterniusPlayerRig} from '../son-cikis/quaternius-player-rig.mjs';
import {createCampWalkClip} from '../son-cikis/camp-ready-motion.mjs';

test('UBC names preserve body, finger and toe anchors for existing contacts',()=>{
  assert.equal(quaterniusMixamoName('pelvis'),'mixamorigHips');
  assert.equal(quaterniusMixamoName('Spine_03'),'mixamorigSpine2');
  assert.equal(quaterniusMixamoName('upperarm_l'),'mixamorigLeftArm');
  assert.equal(quaterniusMixamoName('calf_r'),'mixamorigRightLeg');
  assert.equal(quaterniusMixamoName('ball_l'),'mixamorigLeftToeBase');
  assert.equal(quaterniusMixamoName('index_04_leaf_r'),'mixamorigRightHandIndex4');
  assert.equal(quaterniusMixamoName('thumb_02_l'),'mixamorigLeftHandThumb2');
  assert.equal(quaterniusMixamoName('Armature'),null);
});
const assetDir=process.env.QUATERNIUS_PLAYER_TEST_ASSETS;
const characterDir=process.env.SON_CIKIS_CHARACTER_ASSETS;
test('real Quaternius and Poly Molly assets retain skin, meter scale and playable contacts', {skip:!assetDir||!characterDir},async()=>{
  const T=await import('three'),{GLTFLoader}=await import('three/addons/loaders/GLTFLoader.js');
  const {clone}=await import('three/addons/utils/SkeletonUtils.js');
  const {resolve}=await import('node:path'),{readFile}=await import('node:fs/promises');
  const buf=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
  function untextured(g){
    for(const k of ['images','textures','samplers'])delete g[k];
    for(const material of g.materials||[])for(const o of [material,material.pbrMetallicRoughness||{}])
      for(const n of Object.keys(o))if(n.endsWith('Texture'))delete o[n];
    return g;
  }
  async function asset(p){
    if(p.endsWith('.gltf')){
      globalThis.ProgressEvent??=class {constructor(_,v){Object.assign(this,v);}};
      const g=untextured(JSON.parse(await readFile(p,'utf8')));
      const data=await readFile(resolve(assetDir,g.buffers[0].uri)).catch(()=>readFile(p.replace(/\.gltf$/,'.bin')));
      g.buffers[0].uri='data:application/octet-stream;base64,'+data.toString('base64');
      return new GLTFLoader().parseAsync(g,'');
    }
    const raw=await readFile(p),end=20+raw.readUInt32LE(12),src=untextured(JSON.parse(raw.subarray(20,end)));
    const str=JSON.stringify(src),json=Buffer.from(str.padEnd(Math.ceil(str.length/4)*4,' '));
    const head=Buffer.from(raw.subarray(0,20)),binary=raw.subarray(end);
    head.writeUInt32LE(json.length,12);head.writeUInt32LE(20+json.length+binary.length,8);
    return new GLTFLoader().parseAsync(buf(Buffer.concat([head,json,binary])),'');
  }
  const primary=await asset(resolve(characterDir,'gas-attendant-f.glb'));
  const yard=await asset(resolve(characterDir,'yard-worker.glb'));
  const donorHips=primary.scene.getObjectByName('mixamorigHips').position.clone();
  function sampleVertices(scene){
    const vertices=[];
    scene.updateMatrixWorld(true);
    scene.traverse(mesh=>{
      if(!mesh.isSkinnedMesh)return;
      const p=new T.Vector3(),len=mesh.geometry.attributes.position.count;
      const index=Array.from({length:37},(_,i)=>Math.floor(i*(len-1)/36));
      for(const i of index)vertices.push(mesh.getVertexPosition(i,p).clone().applyMatrix4(mesh.matrixWorld));
    });
    return vertices;
  }
  for(const gender of ['Female','Male']){
    const raw=await asset(resolve(assetDir,'quaternius-'+gender.toLowerCase()+'.glb')).catch(error=>{
      if(error?.code!=='ENOENT')throw error;
      return asset(resolve(assetDir,gender+'.gltf'));
    });
    const original=sampleVertices(raw.scene),sourceBox=new T.Box3().setFromObject(raw.scene,true);
    const scale=1.73/sourceBox.getSize(new T.Vector3()).y;
    const ready=prepareQuaterniusPlayerRig(T,raw,{primary,fallbacks:[yard]});
    assert.equal(prepareQuaterniusPlayerRig(T,raw,{primary,fallbacks:[yard]}),ready,'one-time bake');
    assert.equal(ready.scene.scale.y,1,'outer scale can safely reset on car boarding');
    assert(ready.animations.length>=7);
    const final=sampleVertices(ready.scene);
    assert.equal(final.length,original.length);
    for(let i=0;i<original.length;i++){
      const expected=original[i].clone();expected.y-=sourceBox.min.y;expected.multiplyScalar(scale);
      assert(final[i].distanceTo(expected)<.00012,gender+' original skin vertices remain intact');
    }
    const eye=new T.Box3().setFromObject(ready.scene.getObjectByName('Eyes'),true).getCenter(new T.Vector3());
    assert(Math.abs(eye.y-1.66)<.065,gender+' anatomical eye height around the unchanged camera: '+eye.y);
    const actor=clone(ready.scene),bones={};
    actor.traverse(n=>{if(n.isBone)bones[n.name.replace(/^mixamorig/,'').toLowerCase()]=n;});
    actor.updateMatrixWorld(true);
    assert.equal(bones.leftarm.getWorldQuaternion(new T.Quaternion()).angleTo(new T.Quaternion()),0);
    assert(bones.lefthandindex1&&bones.lefthandindex2&&bones.lefthandindex3&&bones.lefthandindex4);
    for(const name of ['idle','walk','run','sit','sit_desk','carry','wave']){
      const clip=ready.animations.find(x=>x.name===name||x.name==='player-authored-'+name);
      assert(clip?.tracks.length>=(name==='wave'?4:9),gender+' '+name+' is not a bind-pose placeholder');
      const mixer=new T.AnimationMixer(actor);mixer.clipAction(clip).play();
      const stride=[];
      for(let i=0;i<16;i++){
        mixer.setTime(i*clip.duration/16);actor.updateMatrixWorld(true);
        const v=n=>bones[n].getWorldPosition(new T.Vector3());
        const head=v('head'),hip=v('hips'),ankle=v('leftfoot'),arm=v('leftarm'),wrist=v('lefthand');
        stride.push(ankle.z);
        assert(head.y>1.12&&head.y<1.8&&head.y>hip.y);
        assert(arm.distanceTo(wrist)<.52);
        if(name==='walk'||name==='run'||name==='idle')assert(ankle.y>-.06);
        if(name==='sit')assert(hip.y<.82&&hip.y>.57);
      }
      if(name==='walk'||name==='run')assert(Math.max(...stride)-Math.min(...stride)>.18);
      mixer.stopAllAction();
    }
    const camp=createCampWalkClip(T,bones);
    assert(camp?.tracks.length>8,'the existing shared camp gait can use canonical bind axes');
    const mix=new T.AnimationMixer(actor);mix.clipAction(camp).play();
    for(let i=0;i<16;i++){
      mix.setTime(camp.duration*i/16);actor.updateMatrixWorld(true);
      const bounds=new T.Box3().setFromObject(actor,true);
      assert(bounds.min.y>-.14&&bounds.max.y>1.55,'shared gait keeps new rig in sane world space');
    }
  }
  assert(primary.scene.getObjectByName('mixamorigHips').position.equals(donorHips),'donor remains unchanged');
});
