// Verify the real production GLB mesh reaches both controls without makeup props.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {RED_CAR_SHIFT} from '../son-cikis/player-car.mjs';
import {buildPlayerCarCabin,redCarRimGrip} from '../son-cikis/assets/station-scenery/player-car-cabin.mjs';
import {fitMesaComfort} from '../son-cikis/assets/station-scenery/mesa-comfort-rig.mjs';
import {prepareQuaterniusPlayerRig} from '../son-cikis/quaternius-player-rig.mjs';
import {prepareQuaterniusPlayerMesh} from '../son-cikis/quaternius-player-mesh.mjs';
import {createPlayerFingerPose} from '../son-cikis/quaternius-finger-pose.mjs';
const dep=process.env.THREE_MODULE_DIR;
const THREE=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
const {clone}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/utils/SkeletonUtils.js')):'three/addons/utils/SkeletonUtils.js');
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
const fitted=process.argv.includes('--fitted-starter');
const carPath=resolve(fitted?'son-cikis/assets/station-scenery/dealership/mesa-comfort.glb':process.argv[2]||'son-cikis/assets/polymolly/models/passenger-car.glb');
const characterPath=resolve(new URL('../son-cikis/assets/station-scenery/player-avatars',import.meta.url).pathname);
const load=async path=>new GLTFLoader().parseAsync(clean(await readFile(path)),'');
const model=await load(carPath),starter=fitted?fitMesaComfort(THREE,model):null;
if(fitted)assert.ok(starter);
const scene=new THREE.Scene(),owner=starter?.root??new THREE.Group();
scene.add(owner);
owner.position.set(4,0,-3);owner.rotation.y=.83;
if(!starter)owner.add(model.scene);
const view=buildPlayerCarCabin(THREE,owner,!starter,asset=>({object:clone(asset.scene)}),
  starter?{externalShell:true,sidePanes:starter.sidePanes,comfort:true}:undefined);
function gripContact(owner,side,want){
  const seat=owner.getObjectByName('Seated red car player 1'),hand=seat.getObjectByName('hand_'+side);
  assert.ok(hand?.isSkinnedMesh,'real avatar was not seated');
  const box=new THREE.Box3();
  let nearest=Infinity;
  for(let i=0;i<hand.geometry.attributes.position.count;i++){
    const world=hand.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(hand.matrixWorld);
    box.expandByPoint(world);nearest=Math.min(nearest,world.distanceTo(want));
  }
  return {nearest,center:box.getCenter(new THREE.Vector3())};
}
const knob=owner.getObjectByName('Gear shift knob'),rim=owner.getObjectByName('Red car turning steering wheel');
const pick=(x,y,z)=>new THREE.Vector3(x,y,z);
const rimContact=(side,steering)=>{const v=redCarRimGrip(side,steering,starter ? .152 : .159);return rim.localToWorld(pick(v.x,v.y,v.z));};
const fingers=createPlayerFingerPose(THREE);
for(const sex of ['female','male']){
  const raw=await load(join(characterPath,'quaternius-'+sex+'.glb'));
  const asset=prepareQuaterniusPlayerRig(THREE,raw,{height:1.73});
  assert.ok(prepareQuaterniusPlayerMesh(THREE,asset.scene));
  let maximumBend=0,maximumJointStep=0,maximumRim=0,maximumKnob=0,highestHead=-Infinity,lowestBoot=Infinity,minCabinSpace=Infinity;
  const pos=b=>b.getWorldPosition(pick());
  const getQuat=b=>b.getWorldQuaternion(new THREE.Quaternion());
  const local=owner.matrixWorld.clone().invert();
  const ownerLocal=(mesh,i)=>mesh.getVertexPosition(i,pick()).applyMatrix4(mesh.matrixWorld).applyMatrix4(local);
  for(const [from,to] of [['N','R'],['R','D1'],['D1','D2'],['D2','D3'],['D3','D4'],['D4','D2']])
    for(const steering of [-1,-.50,0,.50,1]){
      const viewer=steering>0?0:-1;
      view.setViewer(viewer);
      let previous=null;
      for(let j=0;j<=82;j++){
        const time=j/100;
        fingers.restore();
        const state={gear:time>=RED_CAR_SHIFT.commit?to:from,steering,turnGrip:0,shift:{from,to,age:time}};
        view.update(1/60,state,[sex,'passenger',null,null],()=>({model:asset,poseFingers:fingers.pose,clearFingers:fingers.restore}));
        scene.updateMatrixWorld(true);
        const driver=view.fittedBoardActor(0);
        const get=n=>driver.getObjectByName('mixamorig'+n);
        const chain=['RightArm','RightForeArm','RightHand'].map(get),[,fore,hand]=chain;
        const knuckles=['Index','Middle','Ring','Pinky'].reduce((s,n)=>s.add(pos(get('RightHand'+n+'1'))),pick()).multiplyScalar(.25);
        const lower=pos(hand).sub(pos(fore)).normalize();
        const bend=knuckles.sub(pos(hand)).normalize().angleTo(lower)*180/Math.PI;
        maximumBend=Math.max(maximumBend,bend);
        const joint=chain.map(getQuat);
        if(previous)maximumJointStep=Math.max(maximumJointStep,...joint.map((q,i)=>q.angleTo(previous[i])*180/Math.PI));
        previous=joint;
        if(time>=RED_CAR_SHIFT.reach&&time<=RED_CAR_SHIFT.release){
          const top=knob.localToWorld(pick(0,.018,0));
          maximumKnob=Math.max(maximumKnob,gripContact(owner,'R',top).nearest);
        }
        maximumRim=Math.max(maximumRim,gripContact(owner,'L',rimContact(1,steering)).nearest);
        if(j===0||j===30||j===45){
          const seat=owner.getObjectByName('Seated red car player 1');
          // Inboard edge of the original door liners. Use skinned head
          // and boot vertices rather than only checking skeleton joints.
          const width=.788;
          for(const name of ['head','foot_L','foot_R']){
            const mesh=seat.getObjectByName(name);
            assert.ok(mesh?.isSkinnedMesh,name+' must use the actual avatar skin');
            assert.equal(mesh.visible,name!=='head'||viewer!==0);
            for(let i=0;i<mesh.geometry.attributes.position.count;i+=4){
              const p=ownerLocal(mesh,i);
              if(name==='head')highestHead=Math.max(highestHead,p.y);
              else lowestBoot=Math.min(lowestBoot,p.y);
              minCabinSpace=Math.min(minCabinSpace,width-Math.abs(p.x));
            }
          }
        }
      }
    }
  assert.ok(maximumBend<43,sex+' wrist backs up against elbow: '+maximumBend+'°');
  assert.ok(maximumJointStep<18,sex+' stepped joint flip: '+maximumJointStep+'°');
  assert.ok(maximumKnob<.022,sex+' right palm misses physical shifter: '+maximumKnob+'m');
  assert.ok(maximumRim<.023,sex+' left palm misses physical rim: '+maximumRim+'m');
  assert.ok(highestHead<1.36&&lowestBoot>.524&&minCabinSpace>.18,sex+' seated head/boots must stay inside shell, above footwell');
  console.log(sex+': wrist '+maximumBend.toFixed(1)+'°, max frame turn '+maximumJointStep.toFixed(1)+'°, palm-to-knob '+(maximumKnob*1000).toFixed(1)+' mm, off-hand-to-wheel '+(maximumRim*1000).toFixed(1)+' mm, head top '+highestHead.toFixed(3)+' m, boot min '+lowestBoot.toFixed(3)+' m');
}
