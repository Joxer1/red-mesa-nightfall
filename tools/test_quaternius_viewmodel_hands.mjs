import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createQuaterniusViewmodelHands} from '../son-cikis/quaternius-viewmodel-hands.mjs';
import {prepareQuaterniusPlayerMesh} from '../son-cikis/quaternius-player-mesh.mjs';

const packed=process.env.SON_CIKIS_UBC_PACKED;
const three=process.env.THREE_MODULE_DIR;
const finger=process.env.SON_CIKIS_FINGER_MODULE;
const dep=(part,fallback)=>three?pathToFileURL(resolve(three,part)).href:fallback;
const THREE=await import(dep('build/three.module.js','three')).catch(()=>null);
const fingerURL=finger?pathToFileURL(resolve(finger)).href:'../son-cikis/quaternius-finger-pose.mjs';
const fingers=await import(fingerURL).catch(()=>null);
const installed=Boolean(packed&&THREE&&fingers);
async function load(sex){
  const {GLTFLoader}=await import(dep('examples/jsm/loaders/GLTFLoader.js','three/addons/loaders/GLTFLoader.js'));
  const {clone}=await import(dep('examples/jsm/utils/SkeletonUtils.js','three/addons/utils/SkeletonUtils.js'));
  const buffer=await readFile(resolve(packed,'quaternius-'+sex+'.glb'));
  const l=buffer.readUInt32LE(12),data=JSON.parse(buffer.subarray(20,20+l).toString());
  delete data.images;delete data.textures;delete data.samplers;
  for(const m of data.materials)for(const row of [m,m.pbrMetallicRoughness??{}])
    for(const k of Object.keys(row).filter(k=>k.endsWith('Texture')))delete row[k];
  data.buffers[0].uri='data:application/octet-stream;base64,'+buffer.subarray(28+l).toString('base64');
  globalThis.ProgressEvent??=class {constructor(type,args){this.type=type;Object.assign(this,args);}};
  const {scene}=await new GLTFLoader().parseAsync(JSON.stringify(data),'');
  assert.ok(prepareQuaterniusPlayerMesh(THREE,scene));
  return {scene,clone};
}

function makeCameraHands(T){
  const root=new T.Group();root.position.set(41,1.61,-8);root.rotation.set(.06,-1.32,.04);
  const hands={root},prop=new T.Object3D();
  const presets={left:['leftHoldHand'],right:['rightOpenHand','rightFist','rightTapHand','rightGripHand']};
  for(const [side,names] of Object.entries(presets)){
    const sx=side==='left'?-1:1;
    const anchor=new T.Group(),sleeve=new T.Mesh(new T.CylinderGeometry(.047,.07,.62,12));
    anchor.position.set(sx*.34,-.41,-.70);
    anchor.rotation.set(.10*sx,.22*sx,-.15*sx);
    sleeve.position.copy(anchor.position).add(new T.Vector3(0,-.31,0));
    root.add(anchor,sleeve);
    hands[side+'Anchor']=anchor;hands[side+'Arm']=sleeve;
    for(const [i,name] of names.entries()){
      const hand=new T.Mesh(new T.BoxGeometry(.1,.07,.2));hand.visible=i===0;
      hand.rotation.set(.25,.08*sx,-.05*sx);hand.scale.setScalar(.92);
      anchor.add(hand);hands[name]=hand;
    }
  }
  prop.position.set(.032,-.05,-.09);hands.rightAnchor.add(prop);
  root.updateMatrixWorld(true);
  return {hands,prop};
}
const visibleNative=anchor=>anchor.children.find(o=>o.name.startsWith('Native ')&&o.visible);

for(const sex of ['female','male'])test(sex+' native camera hand follows the real wrist without altering props and uses original authored material',{skip:!installed},async()=>{
  const T=THREE,{scene,clone}=await load(sex);
  const {hands,prop}=makeCameraHands(T);
  const rightMesh=scene.getObjectByName('hand_R'),leftMesh=scene.getObjectByName('hand_L');
  const unposed=rightMesh.skeleton.bones.map(b=>b.quaternion.toArray());
  const fingerPose=fingers.createPlayerFingerPose(T);
  const repair=createQuaterniusViewmodelHands(T,{source:scene,cloneAvatar:clone,fingerPose,hands});
  assert.ok(repair);
  const initialProp=prop.getWorldPosition(new T.Vector3()).toArray();
  assert.equal(repair.draw(),0,'default protects existing contact animations');
  assert.equal(repair.draw({allow:()=>true}),2);
  for(const [anchor,legacy,spec] of [[hands.leftAnchor,hands.leftHoldHand,leftMesh],[hands.rightAnchor,hands.rightOpenHand,rightMesh]]){
    const actual=visibleNative(anchor);
    assert.ok(actual);assert.equal(actual.material,spec.material);assert.equal(legacy.visible,false);
    assert.deepEqual(actual.position.toArray(),legacy.position.toArray());assert.deepEqual(actual.quaternion.toArray(),legacy.quaternion.toArray());
    assert.equal(actual.geometry.index.count,spec.geometry.index.count);assert.ok(actual.geometry.attributes.uv);
    assert.ok(actual.geometry.boundingBox.max.z>0,'authored cuff vertices overlap the wrist seam');
  }
  assert.deepEqual(prop.getWorldPosition(new T.Vector3()).toArray(),initialProp);
  assert.deepEqual(rightMesh.skeleton.bones.map(b=>b.quaternion.toArray()),unposed,'template pose cannot alter casting rig');
  const open=visibleNative(hands.rightAnchor).geometry.attributes.position.array.slice();
  repair.restore();
  assert.equal(hands.rightOpenHand.visible,true);assert.equal(hands.leftHoldHand.visible,true);
  hands.rightOpenHand.visible=false;hands.rightFist.visible=true;
  assert.equal(repair.draw({allow:(side,mode)=>side==='right'&&mode==='fist'}),1);
  assert.notDeepEqual(visibleNative(hands.rightAnchor).geometry.attributes.position.array,open);
  repair.restore();
  hands.rightFist.visible=false;hands.rightTapHand.visible=true;
  assert.equal(repair.draw({allow:()=>true}),1,'right point preserved until physical touch is provided');
  repair.restore();
  assert.equal(repair.draw({allow:()=>true,contactOf:()=>({point:new T.Vector3(99,99,99)})}),0);
  const point=hands.rightAnchor.children.find(o=>o.name.startsWith('Native right point'));
  assert.ok(point);
  const nativeTip=point.localToWorld(point.userData.contactTip.clone());
  assert.equal(repair.draw({allow:(side,mode)=>side==='right'&&mode==='point',contactOf:()=>({point:nativeTip,maxGap:.006})}),1);
  repair.restore();
  hands.rightArm.position.z+=.3;
  assert.equal(repair.draw({allow:(side,mode)=>side==='right',contactOf:()=>({point:nativeTip})}),0,'detached wrists leave the original hand in place');
  assert.equal(hands.rightTapHand.visible,true);
  repair.dispose();
  assert.equal(hands.rightAnchor.children.some(o=>o.name.startsWith('Native ')),false);
});
