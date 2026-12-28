import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import {poseFlight,createComicEffects,FLIGHT_DONE} from '../son-cikis/comic-impact.mjs';
import {contactTriangle} from '../son-cikis/rig-contact.mjs';
const dir=process.env.THREE_MODULE_DIR,assets=process.env.FLIGHT_RIG_ROOT;
// CI runs after the actual shipped licensed GLBs have been downloaded.
test('native local and remote avatars land without sinking, brace and stand, and restore their rig', {skip:!dir||!assets},async()=>{
 const T=await import(pathToFileURL(resolve(dir,'build/three.module.js'))),{GLTFLoader}=await import(pathToFileURL(resolve(dir,'examples/jsm/loaders/GLTFLoader.js')));
 globalThis.self??=globalThis;globalThis.createImageBitmap??=async()=>({width:1,height:1,close(){}});
 const source=await readFile(new URL('../son-cikis/index.html',import.meta.url),'utf8');
 const code=source.slice(source.indexOf('const contactBoneMaps='),source.indexOf('function resetContactRoot('));
 const {contactBones,solveContactArm}=new Function('THREE','contactTriangle',code+';return {contactBones,solveContactArm}')(T,contactTriangle);
 function bounds(actor){
  actor.updateMatrixWorld(true);let min=Infinity,max=-Infinity;const vertex=new T.Vector3();
  actor.traverseVisible(mesh=>{if(!mesh.isMesh)return;if(mesh.isSkinnedMesh)mesh.skeleton.update();
   for(let i=0;i<mesh.geometry.attributes.position.count;i++){mesh.getVertexPosition(i,vertex);vertex.applyMatrix4(mesh.matrixWorld);min=Math.min(min,vertex.y);max=Math.max(max,vertex.y);}});
  return [min,max];
 }
 let frames=0,worst=0;
 for(const id of ['yard-worker','gas-attendant-f','detective','cashier']){
  const bytes=await readFile(resolve(assets,id+'.glb'));
  for(const remote of [false,true]){
   const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');const actor=gltf.scene,group=new T.Group(),scene=new T.Scene();scene.add(group);group.add(actor);if(remote)actor.rotation.y=Math.PI;
   const mixer=new T.AnimationMixer(actor);const idle=gltf.animations.find(c=>c.name.toLowerCase()==='idle');assert(idle);mixer.clipAction(idle).play();mixer.setTime(.25);
   const bones=contactBones(actor);group.updateMatrixWorld(true);const initial=bounds(group),fx=createComicEffects(T,{scene,bonesOf:contactBones,context:()=>null,listener:()=>new T.Vector3(),voiceEnabled:()=>false});
   for(const kind of ['fist','bat','blaster']){
    for(let i=0;i<=93;i++){
     const age=i/20,launch={kind,yaw:remote?-1.28:.72,at:0};group.position.set(0,0,0);group.rotation.set(0,0,0,'YXZ');
     const base=group.matrix.clone();const f=poseFlight(T,fx,group,bones,launch,age*1000,solveContactArm,remote);const [low,high]=bounds(group);
     worst=Math.min(worst,low-initial[0]);assert(low>=initial[0]-.021,`${id} ${kind} ${remote} at ${age} y=${low}`);assert(Number.isFinite(high));
     if(age>=2&&age<=2.45)assert(high-low<.85,'prone');if(age>=FLIGHT_DONE)assert(high-low>1.5,'standing');
     fx.restore();assert.deepEqual(group.position.toArray(),[0,0,0]);assert(group.matrix.equals(base)||group.matrix.equals(new T.Matrix4()));frames++;
    }
   }
  }
 }
 console.log(`Native rig impact frames: ${frames}; maximum floor crossing ${(Math.abs(worst)*1000).toFixed(1)} mm`);
});
