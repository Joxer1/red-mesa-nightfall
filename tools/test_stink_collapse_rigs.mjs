import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {test} from 'node:test';
import {pathToFileURL} from 'node:url';
import {resolve,sep} from 'node:path';
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {applyStinkCollapseMotion,collapseMotionFrame,COLLAPSE_TIMING,collapseModels} from '../son-cikis/stink-collapse-motion.mjs';
function noTextures(bytes){
 const end=20+bytes.readUInt32LE(12),j=JSON.parse(bytes.subarray(20,end));
 for(const p of ['images','textures','samplers'])delete j[p];
 for(const m of j.materials||[]){for(const k of Object.keys(m))if(k.endsWith('Texture'))delete m[k];for(const k of Object.keys(m.pbrMetallicRoughness||{}))if(k.endsWith('Texture'))delete m.pbrMetallicRoughness[k];}
 const raw=JSON.stringify(j),json=Buffer.from(raw.padEnd((raw.length+3)&~3,' ')),head=Buffer.from(bytes.subarray(0,20)),body=bytes.subarray(end);
 head.writeUInt32LE(20+json.length+body.length,8);head.writeUInt32LE(json.length,12);
 const out=Buffer.concat([head,json,body]);return out.buffer.slice(out.byteOffset,out.byteOffset+out.length);
}
const root=process.env.STINK_RIG_ROOT?pathToFileURL(resolve(process.env.STINK_RIG_ROOT)+sep):new URL('../son-cikis/assets/polymolly/characters/',import.meta.url);
const ids=collapseModels.filter(id=>!/school|student/i.test(id));
for(const id of ids)test('real '+id+': skeletal fall, floor contact, lower body bends, and supported rising',async()=>{
 assert.ok(collapseModels.includes(id));
 const g=await new GLTFLoader().parseAsync(noTextures(await readFile(new URL(id+'.glb',root))),'');
 const rig=g.scene,bones={},meshes=[]; // Explicit entry model must work even when cloned root has no characterId.
 rig.traverse(o=>{
  if(o.isBone)bones[o.name.toLowerCase().replace(/^mixamorig:?/,'').replace(/[^a-z0-9]/g,'')]=o;
  if(o.isMesh&&o.geometry.attributes.position)meshes.push(o);
 });
 const pos=b=>bones[b].getWorldPosition(new T.Vector3());
 const low=()=>{rig.updateMatrixWorld(true);let min=Infinity;const p=new T.Vector3();
  for(const mesh of meshes)for(let i=0;i<mesh.geometry.attributes.position.count;i++){mesh.getVertexPosition(i,p);p.applyMatrix4(mesh.matrixWorld);min=Math.min(min,p.y);}
  return min;
 };
 rig.updateMatrixWorld(true);
 const initialLow=low(),lift=.012-initialLow>.008&&.012-initialLow<.12?.012-initialLow:0;
 rig.userData.characterGroundOffsetY=lift;
 const mixer=new T.AnimationMixer(rig);mixer.clipAction(g.animations.find(a=>a.name==='idle')).play();mixer.update(.23);
 const base=Object.values(bones).map(b=>[b,b.position.clone(),b.quaternion.clone()]);
 const sample=(age,yaw=0)=>{
  for(const [b,p,q] of base){b.position.copy(p);b.quaternion.copy(q);}
  rig.position.set(0,lift,0);rig.rotation.set(0,yaw,0);rig.updateMatrixWorld(true);
  const f=collapseMotionFrame(age,0,false);applyStinkCollapseMotion(T,rig,bones,f,()=>0,id);
  const floor=low();
  const thigh=pos('leftupleg'),knee=pos('leftleg'),foot=pos('leftfoot');
  const bend=thigh.clone().sub(knee).angleTo(foot.clone().sub(knee));
  return {floor,hip:pos('hips').y,head:pos('head').y,knee:knee.y,bend,hand:pos('lefthand').y,rootRoll:rig.rotation.z};
 };
 let min=Infinity,max=-Infinity;
 for(let age=0;age<=4700;age+=67){
  const fr=sample(age,-1.32);min=Math.min(min,fr.floor);max=Math.max(max,fr.floor);
  assert.ok(fr.floor>=-.045,`ground intersection ${id} at ${age}: ${fr.floor}`);
  assert.ok(fr.floor<=.15,`floating ${id} at ${age}: ${fr.floor}`);
  assert.equal(fr.rootRoll,0);
 }
 const stand=sample(0),bend=sample(450),down=sample(1700),brace=sample(3500),upright=sample(4699);
 assert.ok(bend.hip<stand.hip-.1 && bend.bend<2.8,'knees actually buckle before falling');
 assert.ok(down.head<stand.head*.45&&down.hip<stand.hip*.55,'torso and pelvis reach ground');
 assert.ok(brace.head>down.head+.18&&brace.hip>down.hip+.05,'rise uses supported intermediate crouch/brace');
 assert.ok(upright.hip>stand.hip*.85&&upright.head>stand.head*.88,'standing restored');
 console.log(id,{min,max,stand,bend,down,brace,upright});
});
