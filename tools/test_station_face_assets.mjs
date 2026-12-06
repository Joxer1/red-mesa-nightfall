// Run with generated/shipped Poly Molly assets and the same Three version as the game.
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
import {recordedDriverFace} from '../son-cikis/station-speech.mjs';


const acting=createCampFacialActing(THREE);
const line='Lanet olsun. Ben gidiyorum!';
const frames=Array.from({length:45},(_,i)=>recordedDriverFace('departure-1',line,i*.042)).filter(Boolean);
const audible=frames.find(f=>f.time>.23&&f.time<1.3&&f.speechLevel>.90);
const quiet=frames.find(f=>f.time>.30&&f.time<1.6&&f.speechLevel<.015);
assert.ok(audible&&quiet);
for(const [role,id] of ['gas-attendant-f','cashier','yard-worker','office-worker'].entries()){
  const {scene,animations}=await load(join(characterPath,id+'.glb'));
  const renderer=new THREE.AnimationMixer(scene);
  const seated=animations.find(c=>/^(sitdesk|sit)$/i.test(c.name.replace(/[^a-z]/ig,'')));
  assert.ok(seated,id+' real actor has a seated track for the driver view');
  renderer.clipAction(seated).play();renderer.update(.18);
  let head;
  scene.traverse(m=>{if(m.isSkinnedMesh&&m.name.toLowerCase()==='head')head=m;});
  assert.ok(head,id+' actual face mesh');
  const source=head.geometry;
  const frame={...audible,role:role%2,lookX:.47};
  assert.equal(acting.apply(scene,frame),true,id+' profile matches shipped head topology');
  assert.ok(head.geometry.getAttribute('position').count>source.getAttribute('position').count);
  const yell=head.geometry.getAttribute('position').array.slice();
  const added=source.getAttribute('position').count*3;
  assert.equal(acting.apply(scene,{...quiet,role:role%2,lookX:.47}),true);
  const gap=head.geometry.getAttribute('position').array.slice();
  const jawDelta=Math.max(...yell.slice(added,added+54).map((v,k)=>Math.abs(v-gap[added+k])));
  assert.ok(jawDelta>.010&&jawDelta<.05,id+' sampled silence and speech require distinct mouth positions');
  assert.ok(Array.from(yell).every(Number.isFinite));
  assert.equal(acting.apply(scene,{...frame,anger:0}),true);
  const calm=head.geometry.getAttribute('position').array;
  assert.ok(Math.max(...yell.slice(added+54).map((v,k)=>Math.abs(v-calm[added+54+k])))>.005,id+' angry eyebrows/eyes move independently of lips');
  acting.dispose(scene);assert.equal(head.geometry,source);
  console.log(id+': verified seated skin, brow/eye acting and recorded pause; jaw delta '+jawDelta.toFixed(3)+' m');
}
