import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createNativeCameraArms,anatomicalPalm} from '../son-cikis/native-arm-contact.mjs';
import {prepareQuaterniusPlayerRig} from '../son-cikis/quaternius-player-rig.mjs';
import {createPlayerFingerPose} from '../son-cikis/quaternius-finger-pose.mjs';
import {buildPlayerCarCabin,redCarRimGrip} from '../son-cikis/assets/station-scenery/player-car-cabin.mjs';
import {prepareQuaterniusPlayerMesh} from '../son-cikis/quaternius-player-mesh.mjs';

import {fitMesaComfort} from '../son-cikis/assets/station-scenery/mesa-comfort-rig.mjs';
const packed=process.env.SON_CIKIS_UBC_PACKED;
const three=process.env.THREE_MODULE_DIR;
const dep=(part,fallback)=>three?pathToFileURL(resolve(three,part)).href:fallback;
const THREE=await import(dep('build/three.module.js','three')).catch(()=>null);
const installed=Boolean(packed&&THREE);
async function readGltf(buffer){
  const {GLTFLoader}=await import(dep('examples/jsm/loaders/GLTFLoader.js','three/addons/loaders/GLTFLoader.js'));
  const l=buffer.readUInt32LE(12),data=JSON.parse(buffer.subarray(20,20+l).toString());
  delete data.images;delete data.textures;delete data.samplers;
  for(const m of data.materials)for(const row of [m,m.pbrMetallicRoughness??{}])
    for(const k of Object.keys(row).filter(k=>k.endsWith('Texture')))delete row[k];
  data.buffers[0].uri='data:application/octet-stream;base64,'+buffer.subarray(28+l).toString('base64');
  globalThis.ProgressEvent??=class {constructor(type,args){this.type=type;Object.assign(this,args);}};
  return new GLTFLoader().parseAsync(JSON.stringify(data),'');
}
async function load(sex){
  const gltf=await readGltf(await readFile(resolve(packed,'quaternius-'+sex+'.glb')));
  const prepared=prepareQuaterniusPlayerRig(THREE,gltf);
  const {scene}=prepared;
  scene.userData.playableQuaternius=true;
  assert.ok(prepareQuaterniusPlayerMesh(THREE,scene));
  return prepared;
}

for(const sex of ['female','male']){
 test(sex+' keeps one native pair of arms without stretching when touching, cupping or holding', {skip:!installed},async()=>{
  const T=THREE,{scene}=await load(sex);
  const finger=createPlayerFingerPose(T),camera=new T.PerspectiveCamera(72,1.5,.1,60),parent=new T.Group();
  const pos=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
  camera.rotation.set(-.32,.9,0);camera.position.set(10,1.6,12);camera.add(parent);
  const arms=createNativeCameraArms(T,camera,scene,{parent,poseFingers:finger.pose,clearFingers:finger.restore});
  assert.ok(arms?.group.parent===parent);
  const joints={};scene.traverse(o=>{if(o.isBone)joints[o.name.toLowerCase().replace(/^mixamorig/,'')]=o;});
  const joint=(s,k)=>joints[s+k];
  const length=(s,a,b)=>joint(s,a).getWorldPosition(pos()).distanceTo(joint(s,b).getWorldPosition(pos()));
  const lengths=()=>['left','right'].flatMap(s=>[length(s,'arm','forearm'),length(s,'forearm','hand'),length(s,'handindex1','handindex2')]);
  const neutral=lengths();
  const placeholder=new T.Group(),oldArm=new T.Mesh(),oldHand=new T.Mesh();
  parent.add(placeholder,oldArm,oldHand);
  const row=(side,shape,x,y,z,options={})=>{
   const anchor=new T.Group();anchor.position.set(x,y,z);
   return {side,shape,anchor,arm:oldArm,mesh:[oldHand],...options};
  };
  arms.pose([row('right','point',.15,-.22,-.43,{contact:pos(.03,-.21,-.67),palm:anatomicalPalm(T,pos(-.46,.11,-1),pos(0,-1,0))})]);
  assert.ok(!oldArm.visible&&!oldHand.visible);
  assert.ok(camera.worldToLocal(joint('right','handindex4').getWorldPosition(pos())).distanceTo(pos(.03,-.21,-.67))<.028);
  arms.reset();
  assert.ok(oldArm.visible&&oldHand.visible&&!arms.group.visible);
  arms.pose([row('left','cup',-.12,-.35,-.48),row('right','grip',.19,-.39,-.50)]);
  const visible=[];
  scene.traverse(o=>{if(o.isSkinnedMesh&&o.visible)visible.push(o.name);});
  assert.ok(visible.includes('hand_L')&&visible.includes('hand_R'));
  assert.ok(visible.every(name=>/^(arm|hand)_[LR](?:_|$)/.test(name)));
  for(let i=0;i<neutral.length;i++)assert.ok(Math.abs(neutral[i]-lengths()[i])<1e-5);
  arms.reset();
  const far=row('left','grip',-.12,-.30,-2,{keepHand:true});
  arms.pose([far]);
  assert.ok(far.anchor.position.z>-.95,'an unreachable prop moves to the hand, not the other way around');
  for(let i=0;i<neutral.length;i++)assert.ok(Math.abs(neutral[i]-lengths()[i])<1e-5);
  arms.dispose();
  assert.equal(arms.group.parent,null);
 });
 for(const comfort of [false,true])test(sex+' native wheel grasp follows both locks in '+(comfort?'Mesa Comfort':'starter sedan')+' without scaling', {skip:!installed},async()=>{
  const T=THREE,asset=await load(sex);
  const {clone}=await import(dep('examples/jsm/utils/SkeletonUtils.js','three/addons/utils/SkeletonUtils.js'));
  const assetPath=new URL('../son-cikis/assets/station-scenery/dealership/mesa-comfort.glb',import.meta.url);
  const adapted=comfort?fitMesaComfort(T,await readGltf(await readFile(assetPath))):null;
  if(comfort)assert.equal(adapted?.sidePanes.length,4);
  const owner=adapted?.root??new T.Group(),finger=createPlayerFingerPose(T);
  owner.position.set(-20,3,4);owner.rotation.y=1.2;
  const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
  const cabin=buildPlayerCarCabin(T,owner,false,model=>({object:clone(model.scene)}),
    {externalShell:comfort,sidePanes:adapted?.sidePanes,automatic:comfort,comfort});
  if(comfort){
    assert.equal(cabin.boarding.doors.filter(Boolean).length,4);
    const handle=cabin.boarding.grip(0),other=cabin.boarding.grip(1);
    cabin.boarding.apply([{door:1}]);
    assert.ok(handle.distanceTo(cabin.boarding.grip(0))>.30);
    assert.ok(other.distanceTo(cabin.boarding.grip(1))<.001);
    assert.equal(owner.getObjectByName('steering'),undefined,'source steering is replaced, not doubled');
    owner.updateMatrixWorld(true);
    const eye=owner.localToWorld(V(.445,1.265,-.096));
    const view=V(0,-.055,1).transformDirection(owner.matrixWorld);
    const ray=new T.Raycaster(eye,view,0,2);
    const hits=ray.intersectObject(owner,true).filter(e=>e.object.visible);
    assert.match(hits[0]?.object.name??'',/windshield/);
  }
  const provider=()=>({model:asset,poseFingers:finger.pose,clearFingers:finger.restore});
  let worst=0,first;
  for(const steering of [0,-.2,-.5,-.75,-1,-.75,0,.2,.5,.75,1]){
   cabin.update(1/60,{steering,windowSerial:0,windowsOpen:false,gear:'D1'},['driver',null,null,null],provider,0);
   owner.updateWorldMatrix(true,true);
   const seat=owner.getObjectByName('Seated red car player 1'),wheel=owner.getObjectByName('Red car turning steering wheel');
   for(const [side,sign] of [['left',1],['right',-1]]){
    const bones={};
    seat.traverse(o=>{if(o.isBone)bones[o.name.toLowerCase().replace(/^mixamorig/,'')]=o;});
    const [arm,fore,hand]=['arm','forearm','hand'].map(k=>bones[side+k]);
    assert.ok(hand&&fore&&arm);
    const expected=redCarRimGrip(sign,steering,comfort?.152:.159);
    const contact=wheel.localToWorld(V(expected.x,expected.y,expected.z));
    const mesh=seat.getObjectByName('hand_'+(side==='left'?'L':'R'));
    mesh.updateMatrixWorld(true);
    const min=Array.from({length:mesh.geometry.attributes.position.count},(_,i)=>
      mesh.getVertexPosition(i,V()).applyMatrix4(mesh.matrixWorld).distanceTo(contact)).reduce((a,b)=>Math.min(a,b),Infinity);
    worst=Math.max(worst,min);
    const fingerReach=bones[side+'handmiddle3'].getWorldPosition(V()).distanceTo(hand.getWorldPosition(V()));
    const rotations=[arm,fore,hand].map(b=>b.quaternion.toArray());
    assert.ok(rotations.flat().every(Number.isFinite)&&fingerReach>.05);
    const p=[arm,fore,hand].map(b=>b.getWorldPosition(V()));
    const measure=[p[0].distanceTo(p[1]),p[1].distanceTo(p[2])];
    if(!first)first={};
    if(first[side])for(let i=0;i<2;i++)assert.ok(Math.abs(first[side][i]-measure[i])<.00003);
    else first[side]=measure;
   }
  }
  assert.ok(worst<.032,'furthest hand surface is '+worst+'m from the rim');
 });
}
