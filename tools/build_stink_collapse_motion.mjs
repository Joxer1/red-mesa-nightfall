// Reproducible compact retarget of Quaternius' CC0 UAL1 Death01 and UAL2 LayToIdle
// to the existing Polymolly NPC skeletons. Usage: node tools/build_stink_collapse_motion.mjs /path/UAL1_Standard.glb /path/UAL2_Standard.glb
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {readFile,readdir,writeFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const q1=process.argv[2],q2=process.argv[3];
if(!q1||!q2)throw Error('Need both CC0 Standard GLB files');
const hash=b=>createHash('sha256').update(b).digest('hex');
const clipFiles=[await readFile(q1),await readFile(q2)];
if(hash(clipFiles[0])!=='69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997')throw Error('Unexpected UAL1 source');
if(hash(clipFiles[1])!=='8cee20ab1bc55130092447e810e26df22dd2803eccc54f52137a7d54d7ab88a8')throw Error('Unexpected UAL2 source');
function noTextures(bytes){
 const end=20+bytes.readUInt32LE(12),j=JSON.parse(bytes.subarray(20,end));
 for(const p of ['images','textures','samplers'])delete j[p];
 for(const m of j.materials||[]){for(const k of Object.keys(m))if(k.endsWith('Texture'))delete m[k];for(const k of Object.keys(m.pbrMetallicRoughness||{}))if(k.endsWith('Texture'))delete m.pbrMetallicRoughness[k];}
 const raw=JSON.stringify(j),json=Buffer.from(raw.padEnd((raw.length+3)&~3,' ')),head=Buffer.from(bytes.subarray(0,20)),body=bytes.subarray(end);
 head.writeUInt32LE(20+json.length+body.length,8);head.writeUInt32LE(json.length,12);
 const out=Buffer.concat([head,json,body]);return out.buffer.slice(out.byteOffset,out.byteOffset+out.length);
}
const loader=new GLTFLoader(),load=async bytes=>loader.parseAsync(noTextures(bytes),'');
const targetPath=new URL('../son-cikis/assets/polymolly/characters/',import.meta.url);
const names=['hips','spine','spine1','spine2','neck','head','leftshoulder','leftarm','leftforearm','lefthand','rightshoulder','rightarm','rightforearm','righthand','leftupleg','leftleg','leftfoot','lefttoebase','rightupleg','rightleg','rightfoot','righttoebase'];
const srcNames=['pelvis','spine_01','spine_02','spine_03','neck_01','Head','clavicle_l','upperarm_l','lowerarm_l','hand_l','clavicle_r','upperarm_r','lowerarm_r','hand_r','thigh_l','calf_l','foot_l','ball_l','thigh_r','calf_r','foot_r','ball_r'];
const parents=[-1,0,1,2,3,4,3,6,7,8,3,10,11,12,0,14,15,16,0,18,19,20];
const targetBones=root=>{const b={};root.traverse(o=>{if(o.isBone)b[o.name.toLowerCase().replace(/^mixamorig:?/,'').replace(/[^a-z0-9]/g,'')]=o;});return names.map(n=>b[n]);};
const reference=(await load(await readFile(new URL('yard-worker.glb',targetPath)))).scene;reference.updateMatrixWorld(true);
const refBones=targetBones(reference),v=()=>new T.Vector3(),q=()=>new T.Quaternion();
const child=names.map((n,i)=>parents.findIndex(n=>n===i));
function poses(gltf,label){
 const source=srcNames.map(n=>gltf.scene.getObjectByName(n));
 if(source.some(o=>!o))throw Error('Source joints missing');
 gltf.scene.updateMatrixWorld(true);
 const restWorld=source.map(o=>o.getWorldQuaternion(q())),restPos=source.map(o=>o.getWorldPosition(v()));
 const align=source.map((o,i)=>child[i]<0?q():q().setFromUnitVectors(
  refBones[child[i]].getWorldPosition(v()).sub(refBones[i].getWorldPosition(v())).normalize(),
  restPos[child[i]].clone().sub(restPos[i]).normalize()));
 // Both skeletons have a true horizontal bind T-pose. Correct the modest
 // per-segment bind direction differences before composing local rotations.
 const refWorld=refBones.map(b=>b.getWorldQuaternion(q()));
 const clip=gltf.animations.find(a=>a.name===label);
 const mixer=new T.AnimationMixer(gltf.scene),a=mixer.clipAction(clip);a.setLoop(T.LoopOnce,1);a.clampWhenFinished=true;a.play();
 const count=Math.round(clip.duration*30)+1,rows=[];
 for(let i=0;i<count;i++){
  mixer.update(i===0?0:clip.duration/(count-1));gltf.scene.updateMatrixWorld(true);
  const worlds=source.map((b,j)=>b.getWorldQuaternion(q()).multiply(restWorld[j].clone().invert()).multiply(align[j]).multiply(refWorld[j]));
  const locals=worlds.map((x,j)=>parents[j]===-1?x.clone():worlds[parents[j]].clone().invert().multiply(x));
  const pos=source[0].getWorldPosition(v()).sub(restPos[0]).divideScalar(restPos[0].y);
  rows.push({pos,locals});
 }
 return rows;
}
const fall=poses(await load(clipFiles[0]),'Death01'),rise=poses(await load(clipFiles[1]),'LayToIdle');
const startOff=fall.at(-1).pos.clone().sub(rise[0].pos);startOff.y=0;
const ease=t=>{t=Math.max(0,Math.min(1,t));return t*t*(3-2*t);};
for(let i=0;i<rise.length;i++)rise[i].pos.addScaledVector(startOff,1-ease((i/(rise.length-1)-.25)/.65));
const blend=(a,b,t)=>({pos:a.pos.clone().lerp(b.pos,t),locals:a.locals.map((x,j)=>x.clone().slerp(b.locals[j],t))});
const bridge=Array.from({length:11},(_,i)=>blend(fall.at(-1),rise[0],ease(i/10)));
const groups={fall,bridge,rise};
const total=Object.values(groups).flat();
const stride=3+names.length*4;
function encode(rows){
 const b=Buffer.alloc(rows.length*stride*2);let off=0;
 for(const r of rows)for(const n of [...r.pos.toArray(),...r.locals.flatMap(q=>q.toArray())]){b.writeInt16LE(Math.round(T.MathUtils.clamp(n,-1,1)*32767),off);off+=2;}
 return b.toString('base64');
}
const models={};
function minimumY(actor,meshes,tmp){
 actor.updateMatrixWorld(true);let low=Infinity;
 for(const m of meshes){
  for(let i=0;i<m.geometry.attributes.position.count;i++){
   m.getVertexPosition(i,tmp);tmp.applyMatrix4(m.matrixWorld);
   if(tmp.y<low)low=tmp.y;
  }
 }
 return low;
}
for(const file of (await readdir(targetPath)).filter(n=>n.endsWith('.glb'))){
 const id=file.slice(0,-4),{scene:actor}=await load(await readFile(new URL(file,targetPath))),bones=targetBones(actor);
 if(bones.some(x=>!x))continue;
 actor.updateMatrixWorld(true);
 const rest=bones[0].position.clone(),meshes=[];actor.traverse(x=>{if(x.isMesh&&x.geometry?.attributes?.position)meshes.push(x);});
 const tmp=v(),correction=[];
 function sample(frame){
  bones[0].position.copy(rest).addScaledVector(frame.pos,rest.y);
  bones.forEach((b,j)=>b.quaternion.copy(frame.locals[j]));
  return .012-minimumY(actor,meshes,tmp);
 }
 for(const [k,rows] of Object.entries(groups)){
  const y=rows.map(sample);
  // Provide conservative floor clearance between samples, so the renderer
  // can interpolate smoothly without scanning any vertices on mobile.
  for(let i=1;i<rows.length;i++){
   const mid=sample(blend(rows[i-1],rows[i],.5));
   const margin=mid-(y[i-1]+y[i])*.5;
   if(margin>0){y[i-1]+=margin;y[i]+=margin;}
  }
  correction.push(...y.map(x=>Math.round((x+.004)*1000)));
 }
 models[id]={hip:rest.toArray(),floor:correction};
 console.log(id, 'floor correction range',Math.min(...correction),Math.max(...correction));
}
const out='// Derived from Quaternius UAL1 Death01 and UAL2 LayToIdle CC0, see SOURCES.md.\n// 30 Hz signed 16-bit quaternion/hip samples; original source is not bundled.\nexport const COLLAPSE_BONES='+JSON.stringify(names)+';\nexport const COLLAPSE_TRACKS='+JSON.stringify(Object.fromEntries(Object.entries(groups).map(([k,rows])=>[k,{count:rows.length,data:encode(rows)}])))+';\nexport const COLLAPSE_RIGS='+JSON.stringify(models)+';\n';
await writeFile(new URL('../son-cikis/stink-collapse-motion-data.mjs',import.meta.url),out);
console.log('Generated',Buffer.byteLength(out),'bytes, source2:',hash(clipFiles[1]),'rigs:',Object.keys(models).length);
