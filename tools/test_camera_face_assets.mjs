import assert from 'node:assert/strict';
import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const dep=process.env.THREE_MODULE_DIR;
const THREE=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');
globalThis.self=globalThis;
globalThis.createImageBitmap=async()=>({width:1,height:1,close(){}});
const {createRoomAvatarVoice,applyAvatarHeadLook}=await import('../son-cikis/room-avatar-voice.mjs');
const {ROOM_AVATAR_FACE_PROFILES}=await import('../son-cikis/room-avatar-face-profiles.mjs');
const face=createRoomAvatarVoice({THREE,getAudio:()=>null});
let count=0;
for(const h of ROOM_AVATAR_FACE_PROFILES){
  const file=process.argv[2]?resolve(process.argv[2],h.id+'.glb'):new URL('../son-cikis/assets/polymolly/characters/'+h.id+'.glb',import.meta.url);
  const b=fs.readFileSync(file);
  const {scene:a,animations}=await new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),'');
  const mesh=a.getObjectByName('head'),source=mesh.geometry,sourcePos=source.getAttribute('position').array.slice();
  const mixer=new THREE.AnimationMixer(a);
  mixer.clipAction(animations[0]).play();mixer.update(.41);a.updateMatrixWorld(true);
  assert.equal(face.pose(h.id,a,0),false,'do not allocate unrequested camera expression');
  const neutral=[0,0,0,0,0,0,0];
  for(let t=10;t<510;t+=50)assert(face.pose(h.id,a,t,neutral));
  const target=mesh.geometry.getAttribute('position'),quiet=target.array.slice();
  const express=[57,47,0,60,34,48,-28];
  for(let t=510;t<1010;t+=50)assert(face.pose(h.id,a,t,express));
  const diff=(i,k)=>Math.abs(target.array[i*3+k]-quiet[i*3+k]);
  const mouth=h.vertices,inner=mouth+h.lip[1]-h.lip[0],eye=inner+h.lip[1]-h.lip[0],brow=eye+h.eye[1]-h.eye[0];
  assert(diff(mouth,1)>.01,'camera jaw did not move '+h.id);
  assert(diff(brow,1)>.0007,'camera brows did not move '+h.id);
  assert(diff(eye,0)>.0007,'camera gaze did not move '+h.id);
  const open=target.array.slice();
  const blink=[57,47,63,60,34,48,-28];
  for(let t=1010;t<1510;t+=50)assert(face.pose(h.id,a,t,blink));
  assert(Math.abs(target.array[eye*3+1]-open[eye*3+1])>.0007,'camera eyelids did not move '+h.id);
  // The detailed packet closes only the left eye and lifts one mouth corner.
  const wink=[30,0,31,0,0,0,0,63,0,56,-40,60,0,0,52,36,42,30,0,48];
  for(let t=1510;t<2010;t+=50)assert(face.pose(h.id,a,t,wink));
  const bandSpan=side=>{
    const values=[];
    for(let i=h.eye[0];i<h.eye[1];i++)if(Math.sign(sourcePos[i*3])===side)values.push(target.array[(eye+i-h.eye[0])*3+1]);
    return Math.max(...values)-Math.min(...values);
  };
  assert(bandSpan(1)<bandSpan(-1)*.2,'one-sided wink must close the correct eye '+h.id);
  for(let t=2010;t<3100;t+=50)face.pose(h.id,a,t,null);
  assert(Math.abs(target.array[mouth*3+1]-quiet[mouth*3+1])<.01,'jaw did not relax after packet loss '+h.id);
  assert.deepEqual(source.getAttribute('position').array,sourcePos,'original shared geometry mutated '+h.id);
  face.dispose(a);assert.strictEqual(mesh.geometry,source);
  let head,neck;
  a.traverse(o=>{if(o.isBone&&/^mixamorig[:_]?head$/i.test(o.name))head=o;else if(o.isBone&&/^mixamorig[:_]?neck$/i.test(o.name))neck=o;});
  assert(head&&neck,'head/neck missing '+h.id);
  const hb=head.quaternion.clone(),nb=neck.quaternion.clone(),rootPos=a.position.clone(),rootQuat=a.quaternion.clone();
  const base=head.getWorldQuaternion(new THREE.Quaternion());const rig={head,neck};
  for(const [dir,look] of [['right',{yaw:.6}],['left',{yaw:-.6}],['up',{pitch:.45}],['down',{pitch:-.45}],['rollLeft',{roll:.45}],['rollRight',{roll:-.45}]]){
    for(let i=0;i<30;i++){head.quaternion.copy(hb);neck.quaternion.copy(nb);applyAvatarHeadLook(THREE,rig,look,.3);}
    a.updateMatrixWorld(true);
    assert(head.getWorldQuaternion(new THREE.Quaternion()).angleTo(base)>.33,'head did not move '+dir+' '+h.id);
    const e=new THREE.Euler().setFromQuaternion(rig.headLookOffset,'YXZ');
    const wanted=look.yaw??(look.pitch!==undefined?-look.pitch:look.roll),actual=look.yaw!==undefined?e.y:look.pitch!==undefined?e.x:e.z;
    assert(Math.sign(actual)===Math.sign(wanted)&&Math.abs(actual-wanted*.7)<.005,'bad signed head axis '+dir+' '+h.id);
    assert(a.position.distanceTo(rootPos)<1e-10&&a.quaternion.angleTo(rootQuat)<1e-7,'head pose modified root '+h.id);
  }
  for(let i=0;i<35;i++){head.quaternion.copy(hb);neck.quaternion.copy(nb);applyAvatarHeadLook(THREE,rig,{yaw:0,pitch:0,roll:0},.3);}
  a.updateMatrixWorld(true);assert(head.getWorldQuaternion(new THREE.Quaternion()).angleTo(base)<.003,'head did not release to animation '+h.id);
  count++;
}
console.log('Camera expression geometry checked on '+count+' licensed real model avatars: jaw, bilateral wink, brows, gaze, 6 head directions, loss and disposal.');
