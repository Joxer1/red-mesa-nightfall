import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,existsSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
const threeDir=process.env.THREE_MODULE_DIR;
const T=threeDir?await import(pathToFileURL(resolve(threeDir,'build/three.module.js'))):await import('three');
const {GLTFLoader}=threeDir?await import(pathToFileURL(resolve(threeDir,'examples/jsm/loaders/GLTFLoader.js'))):await import('three/addons/loaders/GLTFLoader.js');
import {buildHipPuffGeometry,createGasHipPuff,gasHipPuffFrame,gasHipModelEligible} from '../son-cikis/gas-hip-puff.mjs';
globalThis.self??=globalThis;
globalThis.createImageBitmap??=async()=>({width:1,height:1,close(){}});
const assetPath=id=>process.env.GAS_HIP_RIG_ROOT?resolve(process.env.GAS_HIP_RIG_ROOT,id+'.glb'):new URL('../son-cikis/assets/polymolly/characters/'+id+'.glb',import.meta.url);
async function load(id){const b=readFileSync(assetPath(id));return new GLTFLoader().parseAsync(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'');}
test('ground fart and poop have smooth appearance, wiggle, collapse; rocket holds puff until descent',()=>{
 for(const kind of ['gas','poop']){const event={kind,at:1000};assert.equal(gasHipPuffFrame(1000,'idle',event).puff,0);assert.ok(gasHipPuffFrame(1140,'idle',event).puff>.8);assert.notEqual(gasHipPuffFrame(1150,'idle',event).wiggle,gasHipPuffFrame(1170,'idle',event).wiggle);assert.equal(gasHipPuffFrame(2000,'idle',event),null);}
 assert.ok(gasHipPuffFrame(2000,'rise',null).puff>.8);assert.ok(gasHipPuffFrame(1400,'hover',{kind:'gas',at:1000}).puff>.4);assert.equal(gasHipPuffFrame(2000,'fall',{kind:'boom',at:1990}),null);
 assert.equal(gasHipModelEligible('gas-attendant-f'),true);assert.equal(gasHipModelEligible('yard-worker'),true);for(const id of ['schoolboy','schoolgirl','student','unknown'])assert.equal(gasHipModelEligible(id),false);
});
test('rear-only morph, hip seams and front untouched; original mesh untouched and overlay restores exactly',()=>{
 const g=new T.BoxGeometry(.4,.32,.24,20,20,20);g.translate(0,.86,0);
 const hip=new T.SkinnedMesh(g,new T.MeshStandardMaterial());hip.name='hips';const actor=new T.Group();actor.add(hip);
 const before=g.attributes.position.array.slice(),variant=buildHipPuffGeometry(T,g);
 assert.ok(variant.maxBack>.08);assert.deepEqual(g.attributes.position.array,before);
 for(let i=0;i<g.attributes.position.count;i++){if(g.attributes.position.getZ(i)>=0)assert.equal(variant.geometry.morphAttributes.position[0].getZ(i),0);}
 const fx=createGasHipPuff(T);assert.equal(fx.apply(actor,{puff:1,wiggle:-.7}),true);assert.notEqual(hip.geometry,g);assert.deepEqual(hip.morphTargetInfluences,[1,-.7]);fx.restore();assert.equal(hip.geometry,g);assert.equal(hip.morphTargetInfluences,undefined);assert.deepEqual(g.attributes.position.array,before);
});
for(const id of ['barista','camper-f','camper','cashier','detective','diner-cook','diner-waiter','diner-waitress-f','gas-attendant-f','gas-attendant','grandma','grandpa','mechanic-f','office-worker','paramedic-f','paramedic','receptionist','trucker','yard-worker']){
 test('real adult GLB: '+id,{skip:!existsSync(assetPath(id))},async()=>{
  const {scene,animations}=await load(id);scene.updateMatrixWorld(true);
  let mesh;scene.traverse(o=>{if(o.isSkinnedMesh&&o.name==='hips')mesh=o;});assert.ok(mesh);
  const original=mesh.geometry,originalPositions=original.attributes.position.array.slice();
  const delta=buildHipPuffGeometry(T,original);assert.ok(delta&&delta.affected>20&&delta.maxBack>.055);
  const bones=mesh.skeleton.bones.map(b=>[b,b.scale.clone(),b.position.clone(),b.quaternion.clone()]);
  const p1=new T.Vector3();let best=0;const base=Array.from({length:original.attributes.position.count},(_,i)=>mesh.getVertexPosition(i,new T.Vector3()));
  const fx=createGasHipPuff(T);assert.ok(fx.apply(scene,{puff:1,wiggle:.5}));
  for(let i=0;i<base.length;i++){mesh.getVertexPosition(i,p1);best=Math.max(best,p1.distanceTo(base[i]));}
  assert.ok(best>.055,id+' actual skinned displacement '+best);fx.restore();assert.equal(mesh.geometry,original);assert.deepEqual(original.attributes.position.array,originalPositions);
  for(const [b,scale,pos,q] of bones){assert.deepEqual(b.scale,scale);assert.deepEqual(b.position,pos);assert.ok(b.quaternion.equals(q));}
 });
}
