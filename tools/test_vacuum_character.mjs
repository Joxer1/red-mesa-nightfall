import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {animateVacuumCharacter,vacuumFaceFrame} from '../son-cikis/vacuum-character.mjs';

globalThis.self??=globalThis;
globalThis.createImageBitmap??=async()=>({width:1,height:1,close(){}});
const path=new URL('../son-cikis/assets/station-scenery/cartoon-vacuum.glb',import.meta.url);
const buf=readFileSync(path);
const spec=JSON.parse(buf.toString('utf8',20,20+buf.readUInt32LE(12)));
const model=async()=>(await new GLTFLoader().parseAsync(buf.buffer.slice(buf.byteOffset,buf.byteOffset+buf.byteLength),'')).scene;

test('mascot is original compact desert-style GLB with animated feature anchors and a transparent capsule',()=>{
 assert.ok(buf.length<500000);
 const faces=['VacuumMascotFace','MascotEye_L','MascotEye_R','MascotBlink_L','MascotBlink_R','MascotPupil_L','MascotPupil_R','MascotBrow_L','MascotBrow_R','MascotMouth'];
 for(const name of faces)assert.ok(spec.nodes.some(n=>n.name===name&&n.children?.length),name);
 const capsule=spec.materials.find(n=>n.name==='Clear turquoise collection capsule');
 assert.equal(capsule.alphaMode,'BLEND');
 assert.ok(capsule.pbrMetallicRoughness.baseColorFactor[3]<.5);
 assert.ok(spec.materials.some(m=>m.name==='Aged rose copper'));
 assert.ok(spec.nodes.some(m=>m.name.includes('Vacuum shell')));
 assert.ok(spec.meshes.length<=31,'fixed parts are merged and samples are single draws');
 for(let i=1;i<=5;i++){
   const sample=spec.nodes.find(n=>n.name==='MascotSample_'+i);
   assert.ok(sample?.children?.length===1,'sample has one material-batched mesh');
   const mesh=spec.meshes[spec.nodes[sample.children[0]].mesh];
   assert.ok(mesh.primitives[0].attributes.COLOR_0!==undefined,'sample eyes baked into vertex colors');
 }
});
test('blink closes naturally, gaze stays bounded, and expressions change mouth/brows without scaling whole prop',()=>{
 const seed=.21,p=3.3+seed*2.2,atClosed=(p+.22-seed*p);
 assert.ok(vacuumFaceFrame(atClosed,seed).blink<.08);
 assert.ok(vacuumFaceFrame(atClosed+.4,seed).blink>.99);
 for(let t=0;t<14;t+=.01){
  const f=vacuumFaceFrame(t,seed,.7,'excited');
  assert.ok(Math.abs(f.gazeX)<=.0051&&Math.abs(f.gazeY)<=.0031);
  assert.ok(f.mouthY>.7&&f.mouthY<=1);
 }
 assert.ok(vacuumFaceFrame(1,seed,1,'excited').mouthY>vacuumFaceFrame(1,seed,0,'idle').mouthY);
 assert.ok(vacuumFaceFrame(1,seed,0,'angry').browTilt>vacuumFaceFrame(1,seed,0,'idle').browTilt);
});
test('local and remote clones get independent lips and eyes with no changes to shared body or mount',async()=>{
 const root=await model(),local=root.clone(true),remote=root.clone(true);
 const localMouth=local.getObjectByName('MascotMouth'),remoteMouth=remote.getObjectByName('MascotMouth');
 const mount=[local.position.clone(),local.quaternion.clone(),local.scale.clone()];
 for(let i=0;i<10;i++){
  assert.ok(animateVacuumCharacter(local,1000+i*34,{mouth:1,mood:'excited',contents:3}));
  assert.ok(animateVacuumCharacter(remote,1000+i*34,{mouth:0,mood:'idle'}));
 }
 assert.ok(localMouth.scale.y>.97);
 assert.ok(Math.abs(remoteMouth.scale.y-.31)<1e-9);
 assert.ok(local.position.equals(mount[0])&&local.quaternion.equals(mount[1])&&local.scale.equals(mount[2]));
 assert.ok(remoteMouth!==localMouth);
 for(let i=1;i<=5;i++){
   assert.equal(local.getObjectByName('MascotSample_'+i).visible,i<=3);
   assert.equal(remote.getObjectByName('MascotSample_'+i).visible,false);
 }
 assert.ok(Math.abs(root.getObjectByName('MascotMouth').scale.y-.31)<1e-7);
 // Hiding/re-equipping and ending playback returns to a closed smile.
 local.visible=false;assert.equal(animateVacuumCharacter(local,1800,{mouth:0}),false);
 local.visible=true;for(let i=0;i<12;i++)animateVacuumCharacter(local,1900+i*34,{mouth:0});
 assert.ok(localMouth.scale.y<.311);
 const bounds=new T.Box3().setFromObject(root);
 assert.ok(bounds.min.z<-.32&&bounds.max.z<.30,'old forward intake position is preserved');
 assert.ok(bounds.min.y<-.16&&bounds.max.y<.28,'hand grip and compact upper silhouette preserved');
 assert.equal(animateVacuumCharacter(new T.Group(),1000),false);
});
test('equipped FP, exterior, and remote models use same face function; only owner reads recorded voice timing',()=>{
 const s=readFileSync(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 assert.match(s,/function vacuumProp\([\s\S]*?animateVacuumCharacter\(o,clock,\{mouth:speaking,mood,contents:actor.captured-actor.fired\}\)/);
 assert.match(s,/const own=key==='localFP'\|\|key==='local3D'/);
 assert.match(s,/own&&typeof vacuumVoice!=='undefined'\?vacuumVoice\.mouth\(clock\):0/);
 assert.match(s,/vacuumProp\('localFP'/);
 assert.match(s,/vacuumProp\('local3D'/);
 assert.match(s,/vacuumProp\(r\.id,r\.bones/);
});
