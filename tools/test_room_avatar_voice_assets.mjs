import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const dep=process.env.THREE_MODULE_DIR;
const THREE=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
const {createCampFacialActing}=await import('../son-cikis/camp-facial-acting.mjs');
const {ROOM_AVATAR_FACE_PROFILES}=await import('../son-cikis/room-avatar-face-profiles.mjs');
const face=createCampFacialActing(THREE,{profiles:ROOM_AVATAR_FACE_PROFILES});
const fails=[];
for(const h of ROOM_AVATAR_FACE_PROFILES){
 const file=process.argv[2]?resolve(process.argv[2],h.id+'.glb'):new URL('../son-cikis/assets/polymolly/characters/'+h.id+'.glb',import.meta.url);
 const b=fs.readFileSync(file);
 const {scene:a,animations}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
 const mesh=a.getObjectByName('head'),source=mesh.geometry;
 const old=source.getAttribute('position').array.slice();
 const mixer=new THREE.AnimationMixer(a);
 mixer.clipAction(animations[0]).play();mixer.update(.41);a.updateMatrixWorld(true);
 if(!face.apply(a,{time:1.0,liveSpeech:true,speechLevel:0,speaking:false})){
  fails.push({id:h.id,measured:[source.getAttribute('position').getX(h.lip[0]),source.getAttribute('position').getY(h.lip[0]),source.getAttribute('position').getZ(h.eye[0])]});
  continue;
 }
 const target=mesh.geometry.getAttribute('position'),quiet=target.array.slice();
 assert.notStrictEqual(mesh.geometry,source);
 assert(face.apply(a,{time:1.0,liveSpeech:true,speechLevel:.87,speaking:true}));
 const apx=(i,k)=>Math.abs(target.array[i*3+k]-quiet[i*3+k]);
 const mouth=h.vertices,inner=mouth+h.lip[1]-h.lip[0],eye=inner+h.lip[1]-h.lip[0],brow=eye+h.eye[1]-h.eye[0];
 assert(apx(mouth,1)>.012&&apx(inner,2)>.001,'mouth must animate '+h.id);
 assert(apx(brow,1)>.001&&apx(eye,1)>.0005,'expression should react '+h.id);
 assert(face.apply(a,{time:1.0,liveSpeech:true,speechLevel:.87,speaking:false}));
 assert.deepEqual(target.array,quiet,'noise must be neutral when blocked '+h.id);
 assert.deepEqual(source.getAttribute('position').array,old,'shared template untouched');
 face.dispose(a);assert.strictEqual(mesh.geometry,source);
}
assert.deepEqual(fails,[],JSON.stringify(fails));
console.log('Native real shipped avatars:',ROOM_AVATAR_FACE_PROFILES.length,'mouth, brow, eyes, muted shape and disposal all checked.');
