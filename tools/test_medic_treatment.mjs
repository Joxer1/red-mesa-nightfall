// npm ci && node tools/test_medic_treatment.mjs /path/to/directory/with/paramedic-glbs
// Optional THREE_MODULE_DIR points to an installed Three.js package outside the repo.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createMedicTreatment,medicTreatmentWeight} from '../son-cikis/medic-treatment.mjs';

const dep=process.env.THREE_MODULE_DIR;
const THREE=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');

function untexturedGLB(bytes){
  // Preserve the real GLB binary, mesh and skin; omit its textures for Node.
  const jsonEnd=20+bytes.readUInt32LE(12);
  const gltf=JSON.parse(bytes.subarray(20,jsonEnd));
  for(const p of ['images','textures','samplers'])delete gltf[p];
  for(const mat of gltf.materials||[]){
    for(const key of Object.keys(mat))if(key.endsWith('Texture'))delete mat[key];
    for(const key of Object.keys(mat.pbrMetallicRoughness||{})){
      if(key.endsWith('Texture'))delete mat.pbrMetallicRoughness[key];
    }
  }
  const str=JSON.stringify(gltf),json=Buffer.from(str.padEnd((str.length+3)&~3,' '));
  const head=Buffer.from(bytes.subarray(0,20)),body=bytes.subarray(jsonEnd);
  head.writeUInt32LE(20+json.length+body.length,8);
  head.writeUInt32LE(json.length,12);
  const glb=Buffer.concat([head,json,body]);
  return glb.buffer.slice(glb.byteOffset,glb.byteOffset+glb.byteLength);
}

const start=10500,end=22250;
assert.equal(medicTreatmentWeight(start,start,end),0);
assert.equal(medicTreatmentWeight(start+360,start,end),.5);
assert.equal(medicTreatmentWeight(start+720,start,end),1);
assert.equal(medicTreatmentWeight(end-425,start,end),.5);
assert.equal(medicTreatmentWeight(end,start,end),0);

const ids=['paramedic','paramedic-f'];
const directory=process.argv[2];
const endpoint='https://joxer1.github.io/red-mesa-nightfall/son-cikis/assets/polymolly/characters/';
for(const [index,id] of ids.entries()){
  const file=id+'.glb';
  const bytes=directory?await readFile(join(directory,file)):Buffer.from(await (await fetch(endpoint+file)).arrayBuffer());
  const {scene:actor,animations}=await new GLTFLoader().parseAsync(untexturedGLB(bytes),'');
  const bone=name=>actor.getObjectByName('mixamorig'+name);
  const pos=name=>bone(name).getWorldPosition(new THREE.Vector3());
  const relativeY=point=>point.y-groundAt(point.x,point.z);
  const mixer=new THREE.AnimationMixer(actor);
  mixer.clipAction(animations.find(clip=>clip.name==='idle')).play();
  const overlay=createMedicTreatment({THREE});
  let groundAt=()=>0;
  const low=new THREE.Box3().setFromObject(actor).min.y;
  const lift=.012-low>.008&&.012-low<.12?.012-low:0;
  for(const yaw of [0,.54,2.10,-1.40]){
    for(const slope of [0,.12,-.16]){
      groundAt=(x,z)=>slope*x+slope*.73*z;
      actor.position.set(1,groundAt(1,2)+lift,2);
      actor.rotation.y=yaw;
      mixer.setTime(.53+yaw*.1);
      const initial=actor.position.clone(),hipBefore=pos('Hips').y;
      const victim={x:1+.72*Math.sin(yaw),y:0,z:2+.72*Math.cos(yaw)};
      victim.y=groundAt(victim.x,victim.z);
      const age=13000+yaw*321;
      const frame={weight:1,age,index,victim,groundAt};
      assert(overlay.apply(actor,frame));
      const rear=index===0?'Left':'Right',front=index===0?'Right':'Left';
      const knee=pos(rear+'Leg'),ankle=pos(front+'Foot'),rw=pos(rear+'Hand');
      assert(Math.abs(relativeY(knee)-.045)<.022,'rear knee hugs terrain: '+relativeY(knee));
      assert(Math.abs(relativeY(ankle)-.139)<.023,'front ankle plants on terrain: '+relativeY(ankle));
      assert(hipBefore-pos('Hips').y>.32,'hips actually lower from standing');
      assert(relativeY(rw)>.16&&relativeY(rw)<.68,'gesture reaches low beside actor: '+relativeY(rw));
      actor.updateMatrixWorld(true);
      const visibleMin=(...targets)=>{
        let y=Infinity;
        actor.traverse(mesh=>{
          if(!mesh.isSkinnedMesh)return;
          const a=mesh.geometry.attributes,names=mesh.skeleton.bones.map(b=>b.name.replace(/^mixamorig/, ''));
          const p=new THREE.Vector3();
          for(let j=0;j<a.position.count;j++){
            const joints=[a.skinIndex.getX(j),a.skinIndex.getY(j),a.skinIndex.getZ(j),a.skinIndex.getW(j)];
            const weights=[a.skinWeight.getX(j),a.skinWeight.getY(j),a.skinWeight.getZ(j),a.skinWeight.getW(j)];
            if(!targets.includes(names[joints[weights.indexOf(Math.max(...weights))]]))continue;
            mesh.getVertexPosition(j,p);mesh.localToWorld(p);
            y=Math.min(y,relativeY(p));
          }
        });
        return y;
      };
      const kneeHem=visibleMin(rear+'Leg'),bootSole=visibleMin(front+'Foot',front+'ToeBase',front+'Toe_End'),rearSole=visibleMin(rear+'Foot',rear+'ToeBase',rear+'Toe_End');
      assert(kneeHem>-.014&&kneeHem<.022,'skinned knee contacts terrain: '+kneeHem);
      assert(Math.abs(bootSole)<.028,'visible front sole contacts terrain: '+bootSole);
      assert(Math.abs(rearSole)<.028,'visible back boot contacts terrain: '+rearSole);
      if(yaw===0)console.log(`${id} slope ${slope}: knee mesh ${kneeHem.toFixed(3)} m, front sole ${bootSole.toFixed(3)} m, rear boot ${rearSole.toFixed(3)} m`);
      assert(overlay.apply(actor,frame));
      assert(pos(rear+'Leg').distanceTo(knee)<1e-5,'duplicate pose is stable');
      overlay.restore();
      assert(actor.position.distanceTo(initial)<1e-6);
      assert(Math.abs(pos('Hips').y-hipBefore)<1e-5,'restore gives native pose without accumulating offsets');
    }
  }
}
console.log('Native rig treatment pose, slopes, timing and cleanup verified.');
