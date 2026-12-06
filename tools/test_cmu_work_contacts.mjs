import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createNativeCameraArms,anatomicalPalm} from '../son-cikis/native-arm-contact.mjs';
import {prepareQuaterniusPlayerRig} from '../son-cikis/quaternius-player-rig.mjs';
import {createPlayerFingerPose} from '../son-cikis/quaternius-finger-pose.mjs';
import {cartonSideContact,shaftPalmContact,homeItemContact,washHandContact} from '../son-cikis/carrier-contact.mjs';
import {CMU_WORK,capturedPickupScore,applyCapturedWork,restoreCapturedWork} from '../son-cikis/cmu-work-motion.mjs';
import {prepareQuaterniusPlayerMesh} from '../son-cikis/quaternius-player-mesh.mjs';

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

test('CMU pull and lift phases originate from the real knee-bend capture',()=>{
  assert.deepEqual(CMU_WORK,{lift:'115_06',mop:'14_13',lower:'115_01'});
  assert.ok(capturedPickupScore(.43).bend>.9&&capturedPickupScore(.43).lift===0);
  assert.ok(capturedPickupScore(1).bend<.12&&capturedPickupScore(1).lift===1);
});
for(const sex of ['female','male']){
  test(sex+' real rig keeps both open-carton hands outside the walls', {skip:!installed},async()=>{
    const T=THREE,{scene}=await load(sex);
    const fingers=createPlayerFingerPose(T),camera=new T.PerspectiveCamera(72,1.5,.095,75);
    const avatar=createNativeCameraArms(T,camera,scene,{poseFingers:fingers.pose,clearFingers:fingers.restore});
    assert.ok(avatar);
    const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
    const props=new T.Group();camera.add(props);props.position.set(-.035,-.64,-.62);props.scale.setScalar(.58);
    for(const twist of [0,.17,-.21,1.3]){
      props.rotation.set(-.12,twist,.08);
      camera.updateMatrixWorld(true);
      avatar.reset();
      const contacts=['left','right'].map(side=>({
        side,contact:cartonSideContact(T,props,V(side==='left'?-1:1),side==='left'?-1:1)
      }));
      avatar.pose(contacts.map(({side,contact})=>{
        const anchor=new T.Group();anchor.position.copy(camera.worldToLocal(contact.point.clone()));
        return {side,shape:'box',anchor,contact:anchor.position.clone(),palm:contact.palm,weight:1,planeNormal:contact.normal};
      }));
      camera.updateMatrixWorld(true);
      for(const {side,contact} of contacts){
        const mesh=scene.getObjectByName('hand_'+(side==='left'?'L':'R'));
        assert.ok(mesh.visible);
        mesh.updateMatrixWorld(true);
        const plane=contact.surface;
        let depth=Infinity,nearest=Infinity,actualFace=Infinity;
        for(let i=0;i<mesh.geometry.attributes.position.count;i++){
          const world=mesh.getVertexPosition(i,V()).applyMatrix4(mesh.matrixWorld);
          nearest=Math.min(nearest,world.distanceTo(plane));
          const local=props.worldToLocal(world.clone());
          const signed=world.sub(plane).dot(contact.normal);
          depth=Math.min(depth,signed);
          if(local.y>.12&&local.y<.49&&Math.abs(local.z)<.40&&Math.abs(local.x)<.51)
            actualFace=Math.min(actualFace,Math.abs(signed));
        }
        assert.ok(depth>-.018,'carton penetration '+depth+' at '+twist+' '+side);
        assert.ok(nearest<.125&&actualFace<.017,'hand floating from side surface '+nearest+' '+actualFace+' '+side);
      }
    }
    avatar.dispose();
  });
  test(sex+' mop leaves two real hands at separate shaft heights, cup and meal keep their contacts', {skip:!installed},async()=>{
    const T=THREE,{scene}=await load(sex),finger=createPlayerFingerPose(T);
    const camera=new T.PerspectiveCamera(72,1.65,.095,75);
    const avatar=createNativeCameraArms(T,camera,scene,{poseFingers:finger.pose,clearFingers:finger.restore});
    const V=(x=0,y=0,z=0)=>new T.Vector3(x,y,z);
    const rows=['left','right'].map((side,i)=>{
      const center=V(.06,i?-.35:-.61,i?-.46:-.59),elbow=V(i?.44:-.44,-.61,-.14);
      const contact=shaftPalmContact(T,center,V(.05,.97,.18),elbow,side),anchor=new T.Group();
      anchor.position.copy(contact.point);
      return {side,center,contact:contact.point,palm:contact.palm,shape:'mopGrip',anchor,weight:1};
    });
    avatar.pose(rows);camera.updateMatrixWorld(true);
    for(const {side,center} of rows){
      const hand=scene.getObjectByName('hand_'+(side==='left'?'L':'R'));
      assert.ok(hand.visible);
      const nearest=Array.from({length:hand.geometry.attributes.position.count},(_,i)=>hand.getVertexPosition(i,V()).applyMatrix4(hand.matrixWorld).distanceTo(center)).reduce((a,b)=>Math.min(a,b),Infinity);
      assert.ok(nearest<.074,side+' misses shaft by '+nearest);
    }
    const prop=new T.Group();prop.position.set(0,-.19,-.39);prop.rotateX(.73);camera.add(prop);
    const cup=homeItemContact(T,prop,'drink','right'),toast=['left','right'].map(side=>homeItemContact(T,prop,'eat',side));
    assert.ok(toast[0].point.distanceTo(toast[1].point)>.16);
    assert.ok(cup.point.distanceTo(prop.getWorldPosition(V()))>.052);
    const wash=['left','right'].map(side=>washHandContact(T,V(1,1,1),V(0,1.43,.40),V(0,0,-1),side,.4,1));
    assert.ok(wash[0].point.distanceTo(wash[1].point)>.14);
    avatar.dispose();
  });
}
test('home sound cues are actual small playable Ogg assets',async()=>{
  for(const name of ['toast-bite','toast-chew','glass-sip']){
    const data=await readFile(new URL('../son-cikis/assets/sfx/home-foley/'+name+'.ogg',import.meta.url));
    assert.equal(data.subarray(0,4).toString(),'OggS');
    assert.ok(data.length>2000&&data.length<25000);
  }
});
for(const sex of ['female','male'])test(sex+' bends from capture and restores without hip or scale drift',{skip:!installed},async()=>{
  const T=THREE,{scene}=await load(sex),all={};
  scene.traverse(o=>{if(o.isBone)all[o.name.toLowerCase().replace(/^mixamorig/,'')]=o;});
  const bones={...all};
  for(const side of ['left','right'])for(const k of ['UpLeg','Leg','Foot','Arm','ForeArm','Hand','Shoulder'])bones[side+k]=all[side+k.toLowerCase()];
  const hip=bones.hips,pos=hip.getWorldPosition(new T.Vector3());
  const original=bones.leftLeg.quaternion.clone(),scale=bones.leftLeg.scale.clone();
  assert.ok(applyCapturedWork(T,scene,bones,'lift',.43,{forward:new T.Vector3(0,0,1)}));
  assert.ok(hip.getWorldPosition(new T.Vector3()).y<pos.y-.23);
  assert.ok(original.angleTo(bones.leftLeg.quaternion)>.2);
  assert.deepEqual(scale.toArray(),bones.leftLeg.scale.toArray());
  restoreCapturedWork(scene);scene.updateMatrixWorld(true);
  assert.ok(pos.distanceTo(hip.getWorldPosition(new T.Vector3()))<1e-5);
  assert.ok(original.angleTo(bones.leftLeg.quaternion)<1e-5);
});

for(const sex of ['female','male'])test(sex+' right palm supports the sandwich during the bite', {skip:!installed},async()=>{
  const T=THREE,{scene}=await load(sex);
  const fingers=createPlayerFingerPose(T);
  const camera=new T.PerspectiveCamera();
  const arms=createNativeCameraArms(T,camera,scene,{poseFingers:fingers.pose,clearFingers:fingers.restore});
  const {scene:meal}=await readGltf(await readFile(new URL('../son-cikis/assets/station-home/interior/meal.glb',import.meta.url)));
  const bounds=new T.Box3().setFromObject(meal,true);
  const center=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3());
  const scale=Math.min(.2/size.x,.11/size.y,.19/size.z);
  meal.scale.setScalar(scale);meal.position.copy(center).multiplyScalar(-scale);
  const prop=new T.Group();prop.add(meal);
  prop.userData.contactBounds=new T.Box3().setFromObject(prop,true);
  prop.position.set(.092,-.23,-.40);camera.add(prop);
  const anchor=new T.Group();
  for(const angle of [0,.31,.59]){
    prop.rotation.x=angle;camera.updateMatrixWorld(true);
    arms.reset();
    const contact=homeItemContact(T,prop,'eat','right');
    anchor.position.copy(camera.worldToLocal(contact.point.clone()));
    arms.pose([{side:'right',shape:'open',anchor,palm:contact.palm,contact:anchor.position.clone(),
      weight:1,planeNormal:contact.normal}]);
    camera.updateMatrixWorld(true);
    const hand=scene.getObjectByName('hand_R');
    let gap=Infinity,depth=Infinity;
    for(let i=0;i<hand.geometry.attributes.position.count;i++){
      const point=hand.getVertexPosition(i,new T.Vector3()).applyMatrix4(hand.matrixWorld);
      const offset=point.clone().sub(contact.surface).dot(contact.normal);
      const local=prop.worldToLocal(point);
      const box=prop.userData.contactBounds;
      if(local.x<box.min.x||local.x>box.max.x||local.z<box.min.z||local.z>box.max.z)continue;
      gap=Math.min(gap,Math.abs(offset));
      depth=Math.min(depth,offset);
    }
    assert.ok(gap<.025,'sandwich floats '+gap);
    assert.ok(depth>-.024,'fingers enter sandwich '+depth);
    assert.equal(scene.getObjectByName('hand_L').visible,false);
  }
  arms.dispose();
});
