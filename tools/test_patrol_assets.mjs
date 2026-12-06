// CI: use the same generated/supplied Poly Molly directory as the medic test.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import vm from 'node:vm';
import {createThiefFloorContact} from '../son-cikis/thief-floor-contact.mjs';
import {PATROL_BODY_SIZE,PATROL_SEAT_MARKS,patrolSeatFrame,patrolLocalToWorld,splitPatrolGlass} from '../son-cikis/patrol-seating.mjs';
import {ARREST_BONES,ARREST_MOTIONS} from '../son-cikis/assets/police-open/staged-arrest-data.mjs';
import {contactTriangle,easeContact} from '../son-cikis/rig-contact.mjs';
const dep=process.env.THREE_MODULE_DIR;
const THREE=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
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
const characterPath=resolve(process.argv[2]||'son-cikis/assets/polymolly/characters');
const load=async path=>new GLTFLoader().parseAsync(clean(await readFile(path)),'');
const html=await readFile(new URL('../son-cikis/index.html',import.meta.url),'utf8');
const functions=[
  ['contactBones','swingJointToWorld'],['swingJointToWorld','solveContactArm'],['solveContactArm','resetContactRoot'],
  ['patrolActorRoot','movePatrolHip'],['movePatrolHip','solvePatrolLeg'],['solvePatrolLeg','drawPatrolSeat'],
  ['drawPatrolSeat','renderPatrolOccupants'],['takeContactPose','solveActorHand'],['solveActorHand','const THIEF_FALL_MS'],
  ['sampleArrestMotion','arrestMotionValue'],['arrestMotionValue','shiftSceneJointY'],['shiftSceneJointY','applyStagedBodyMotion'],
  ['applyStagedBodyMotion','let thiefShopFloor']
];
const extract=(name,end)=>{
  const start=html.indexOf('function '+name+'(');
  const term=html.indexOf(end.startsWith('const ')||end.startsWith('let ')?'\n'+end:'\nfunction '+end+'(',start+1);
  assert.ok(start>=0&&term>start,name);return html.slice(start,term);
};
const scene=vm.createContext({THREE,ARREST_BONES,ARREST_MOTIONS,easeContact,patrolLocalToWorld,patrolSeatFrame,
  contactBoneMaps:new WeakMap(),contactTriangle,
  thiefSupportAt:()=>.162,arrestSampleA:new THREE.Quaternion(),arrestSampleB:new THREE.Quaternion(),arrestRest:new THREE.Quaternion()});
const pose=vm.runInContext(functions.map(([a,b])=>extract(a,b)).join('\n')+'\n({contactBones,drawPatrolSeat,sampleArrestMotion,applyStagedBodyMotion})',scene);
const floor=.162;
const camper=(await load(join(characterPath,'camper.glb'))).scene;
const bones=pose.contactBones(camper),support=createThiefFloorContact(THREE,camper),rest={x:0,y:0,z:0};
assert.ok(support.sampled>350);
const bindHip=bones.hips.position.clone(),base=Object.fromEntries(Object.entries(bones).map(([k,b])=>[k,b.quaternion.clone()]));
const nativeV=new THREE.Vector3();
const naiveClearance=(root,floorAt)=>{
  let low=Infinity;
  root.updateWorldMatrix(true,true);
  root.traverse(mesh=>{
    if(!mesh.isSkinnedMesh)return;
    const count=mesh.geometry.getAttribute('position').count;
    for(let i=0;i<count;i++){
      mesh.getVertexPosition(i,nativeV).applyMatrix4(mesh.matrixWorld);
      low=Math.min(low,nativeV.y-floorAt(nativeV.x,nativeV.z));
    }
  });
  return low;
};
let minPre=Infinity,minAfter=Infinity,meanCost=0,n=0;
for(const yaw of [0,Math.PI/3,Math.PI,Math.PI*1.5])for(const t of [.18,.36,.48,.64,.71,.82,1]){
  camper.position.set(0,.15,0);camper.rotation.y=yaw;
  bones.hips.position.copy(bindHip);Object.entries(base).forEach(([k,q])=>bones[k].quaternion.copy(q));
  pose.applyStagedBodyMotion({bindHip},bones,pose.sampleArrestMotion('fall',t),easeContact(t/.19));
  const sample=floor===.162&&yaw===Math.PI?((x,z)=>floor+.028*x-.019*z):()=>floor;
  const start=performance.now(),result=support.correct(bones.hips,sample,easeContact((t-.36)/.36));meanCost+=performance.now()-start;n++;
  const gap=support.clearance(sample);
  assert.ok(Math.abs(gap-naiveClearance(camper,sample))<1e-8,'packed contact differs from native skin');
  minPre=Math.min(minPre,result.gap);minAfter=Math.min(minAfter,gap);
  assert.ok(gap>=.0105,'visible mesh intersects the floor '+gap);
  if(t>=.82)assert.ok(gap<.015,'body floats above floor '+gap);
}
console.log('Falling mesh: before '+minPre.toFixed(3)+' m; after '+minAfter.toFixed(3)+' m; '+support.sampled+' supports; avg '+(meanCost/n).toFixed(2)+' ms CPU');
// The contact sampler follows deformed positions if the character has facial
// or body morphs, even when their undeformed position is a duplicate.
const morphing=new THREE.SkinnedMesh(new THREE.BufferGeometry(),new THREE.MeshBasicMaterial());
const morphGeometry=morphing.geometry;
const vecAttr=arr=>new THREE.Float32BufferAttribute(arr,3);
morphGeometry.setAttribute('position',vecAttr([0,0,0,0,0,0,0,1,0]));
morphGeometry.setAttribute('skinIndex',new THREE.Uint16BufferAttribute([0,0,0,0,0,0,0,0,0,0,0,0],4));
morphGeometry.setAttribute('skinWeight',new THREE.Float32BufferAttribute([1,0,0,0,1,0,0,0,1,0,0,0],4));
morphGeometry.morphAttributes.position=[vecAttr([0,0,0,0,-.4,0,0,1,0])];
const morphBone=new THREE.Bone();morphing.add(morphBone);
morphing.bind(new THREE.Skeleton([morphBone]));
morphing.updateMorphTargets();morphing.morphTargetInfluences[0]=1;
assert.ok(Math.abs(createThiefFloorContact(THREE,morphing).clearance(()=>0)+.4)<1e-6);
const patrol=(await load(new URL('../son-cikis/assets/police/patrol-kenney.glb',import.meta.url))).scene;
const hull=new THREE.Box3().setFromObject(patrol,true),size=hull.getSize(new THREE.Vector3());
const tint=new THREE.MeshBasicMaterial({transparent:true,opacity:.24,side:THREE.DoubleSide});
for(const key of ['body','PoliceDriverDoor','PoliceRearDoor']){
  const m=patrol.getObjectByName(key),cut=splitPatrolGlass(THREE,m,tint);
  assert.ok(cut>=2,key+' did not use the original window triangles');
}
patrol.scale.set(PATROL_BODY_SIZE.x/size.x,PATROL_BODY_SIZE.y/size.y,PATROL_BODY_SIZE.z/size.z);
patrol.updateWorldMatrix(true,true);
for(const z of [.17,-.775]){
  const sideLook=new THREE.Raycaster(new THREE.Vector3(-2,1.39,z),new THREE.Vector3(1,0,0),0,1.7);
  const pane=sideLook.intersectObject(patrol,true)[0];
  assert.ok(pane?.object.material?.[pane.face.materialIndex]?.transparent,'shipped closed car must show a head at '+z);
}
const roof=1.2*PATROL_BODY_SIZE.y/size.y+.025,vehicle={x:7,y:.025,z:11,yaw:1.7};
for(const [id,seat] of [['detective','driver'],['camper','rear']]){
  const asset=await load(join(characterPath,id+'.glb')),instance=asset.scene;
  const mixer=new THREE.AnimationMixer(instance);
  mixer.clipAction(asset.animations.find(a=>a.name==='idle')).play();mixer.update(.016);
  const b=pose.contactBones(instance);
  const npc={role:seat==='driver'?'officer':'thief',seatMotion:{kind:'ride',seat,at:1000},instance,badge:{},bindHip:b.hips.position.clone()};
  const originalScale=instance.scale.toArray();
  pose.drawPatrolSeat(npc,vehicle,1001);
  assert.deepEqual(instance.scale.toArray(),originalScale);
  const a=b.hips.getWorldPosition(new THREE.Vector3());
  assert.ok(Math.abs(a.y-(vehicle.y+PATROL_SEAT_MARKS[seat].pelvisY))<.001,seat+' hips not on the seat');
  const fullBox=new THREE.Box3().setFromObject(instance,true);
  assert.ok(fullBox.max.y<roof+.03,id+' crown passes through roof: '+fullBox.max.y+' '+roof);
  const k=b.leftleg.getWorldPosition(new THREE.Vector3()),f=b.leftfoot.getWorldPosition(new THREE.Vector3());
  assert.ok(k.y>f.y+.085&&f.y>.34,seat+' boot is through the floor or knee is not bent');
  assert.ok(instance.visible);
  // Check the fully settled last portion of entry as the roof edge is crossed.
  for(const elapsed of [1050,1200,1390,1550,1755]){
    for(const item of npc.contactPose||[]){
      item.bone.quaternion.copy(item.rotation);
      if(item.position)item.bone.position.copy(item.position);
    }
    npc.seatMotion={kind:'enter',seat,at:2000};
    pose.drawPatrolSeat(npc,vehicle,2000+elapsed);
    const shape=new THREE.Box3().setFromObject(instance,true);
    assert.ok(instance.visible&&instance.scale.toArray().every((v,i)=>v===originalScale[i]));
    assert.ok(Number.isFinite(shape.min.y)&&shape.min.y>floor-.09,'character drops below ground during entry');
    if(elapsed>=1200)assert.ok(shape.max.y<roof+.08,id+' cap clips cabin at '+elapsed+': '+shape.max.y);
  }
  npc.seatMotion={kind:'ride',seat,at:4000};
  const moving={...vehicle,x:vehicle.x+4,z:vehicle.z+1,yaw:1.99};
  for(const item of npc.contactPose||[]){
    item.bone.quaternion.copy(item.rotation);
    if(item.position)item.bone.position.copy(item.position);
  }
  pose.drawPatrolSeat(npc,moving,7500);
  const next=b.hips.getWorldPosition(new THREE.Vector3());
  const expected=patrolLocalToWorld(moving,PATROL_SEAT_MARKS[seat].x,PATROL_SEAT_MARKS[seat].pelvisY,PATROL_SEAT_MARKS[seat].z-.046);
  assert.ok(next.distanceTo(new THREE.Vector3(expected.x,expected.y,expected.z))<.02&&instance.visible);

  console.log(id+' '+seat+' seat: hips '+a.y.toFixed(3)+' m, crown '+fullBox.max.y.toFixed(3)+' m, left boot '+f.y.toFixed(3)+' m');
}
