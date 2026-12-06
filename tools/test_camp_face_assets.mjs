// CI: use the same generated/supplied Poly Molly directory as the medic test.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const dep=process.env.THREE_MODULE_DIR;
const THREE=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');
const clean=bytes=>{
  const end=20+bytes.readUInt32LE(12),g=JSON.parse(bytes.subarray(20,end));
  delete g.images;delete g.textures;delete g.samplers;
  for(const material of g.materials||[]){
    for(const key of Object.keys(material))if(key.endsWith('Texture'))delete material[key];
    for(const key of Object.keys(material.pbrMetallicRoughness||{}))if(key.endsWith('Texture'))delete material.pbrMetallicRoughness[key];
    for(const key of Object.keys(material.extensions||{}))
      for(const inner of Object.keys(material.extensions[key]))if(inner.endsWith('Texture'))delete material.extensions[key][inner];
  }
  const raw=JSON.stringify(g),json=Buffer.from(raw.padEnd((raw.length+3)&~3));
  const header=Buffer.from(bytes.subarray(0,20)),body=bytes.subarray(end);
  header.writeUInt32LE(json.length,12);header.writeUInt32LE(20+json.length+body.length,8);
  const b=Buffer.concat([header,json,body]);return b.buffer.slice(b.byteOffset,b.byteOffset+b.length);
};
const characterPath=resolve(process.argv[2]||'son-cikis/assets/polymolly/characters');
const load=async path=>new GLTFLoader().parseAsync(clean(await readFile(path)),'');
import {createCampFacialActing} from '../son-cikis/camp-facial-acting.mjs';

const acting=createCampFacialActing(THREE);
for(const [role,id] of ['camper-f','camper'].entries()){
  const {scene,animations}=await load(join(characterPath,id+'.glb'));
  const renderer=new THREE.AnimationMixer(scene),walk=animations.find(c=>/walk/i.test(c.name));
  assert.ok(walk,'Real camper assets include a movement track');
  renderer.clipAction(walk).play();renderer.update(.18);
  const skinned=[];scene.traverse(m=>{if(m.isSkinnedMesh)skinned.push([m,m.geometry]);});
  const frame={time:6.54,role,action:'notice',lookX:.63,lookY:-.4,lineDuration:2.2,lineText:'Taşın altında ne var?',speaking:true,lineElapsed:.73,speechLevel:.85};
  assert.equal(acting.apply(scene,frame),true,'Face geometry and rig match this shipped character');
  const [mesh,source]=skinned.find(([m,g])=>m.geometry!==g)||[];
  assert.ok(mesh&&mesh.geometry.getAttribute('position').count>source.getAttribute('position').count);
  const voice=Array.from(mesh.geometry.getAttribute('position').array);
  renderer.update(.09);scene.updateMatrixWorld(true);
  assert.equal(acting.apply(scene,{...frame,time:6.93,speaking:false,lookX:-.41}),true);
  const listen=mesh.geometry.getAttribute('position').array;
  const max=Math.max(...voice.map((v,k)=>Math.abs(v-listen[k])));
  assert.ok(max>.006&&max<.085,'Existing facial features visibly but gently change');
  assert.ok(Array.from(listen).every(Number.isFinite));
  acting.dispose(scene);assert.equal(mesh.geometry,source);
  console.log(id+' verified against shipped rig, max face displacement '+max.toFixed(4)+' m');
}
