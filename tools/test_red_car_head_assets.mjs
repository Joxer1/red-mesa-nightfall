// Verify that the real four seated avatars mirror player body channels without moving their seats or grips.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildPlayerCarCabin} from '../son-cikis/assets/station-scenery/player-car-cabin.mjs';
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
const characterPath=resolve(process.argv[2]||'son-cikis/assets/polymolly/characters');
const load=async path=>new GLTFLoader().parseAsync(clean(await readFile(path)),'');
import {normalizeRedCarHeadLook,RED_CAR_AVATAR_LOOK} from '../son-cikis/player-car.mjs';
const names=['camper','camper-f','gas-attendant-f','office-worker'];
const assets=await Promise.all(names.map(name=>load(join(characterPath,name+'.glb'))));
const carModel=await load(join(characterPath,'..','models','passenger-car.glb'));
const seats=['host','guest','guest2','guest3'];
const make=()=>{
  const root=new THREE.Group(),car=new THREE.Group();root.add(car);
  car.position.set(-18,0,23);car.rotation.y=.91;car.add(clone(carModel.scene));
  const view=buildPlayerCarCabin(THREE,car,true,asset=>({object:clone(asset.scene)}));
  const yawReference=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),car.rotation.y);
  return {root,car,view,yawReference};
};
function occupant(scene,i){
  const obj=scene.car.getObjectByName('Seated red car player '+(i+1));
  return {obj,bone:obj.getObjectByName('mixamorigHead'),body:obj.getObjectByName('mixamorigHips'),
    hand:obj.getObjectByName('mixamorigLeftHand'),mesh:obj.getObjectByName('head')};
}
const wheels={gear:'D1',shift:null,turnGrip:0,steering:.52,windowsOpen:true,windowSerial:1,speed:4};
const basePose={gear:'N',shift:null,turnGrip:0,steering:0,windowsOpen:false,windowSerial:0,speed:0};
const quat=b=>b.getWorldQuaternion(new THREE.Quaternion());
const vec=b=>b.getWorldPosition(new THREE.Vector3());
function update(scene,players,pose=basePose,frames=50){
  for(let frame=0;frame<frames;frame++){
    scene.view.update(1/60,pose,seats,id=>{
      const index=seats.indexOf(id),p=players.find(s=>s.id===id);
      return {model:assets[index],look:p?{yaw:p.headYaw,pitch:p.pitch}:null};
    });
    scene.root.updateMatrixWorld(true);
  }
}
const host=make(),guest=make(),none=seats.map(id=>({id,headYaw:0,pitch:0}));
for(const world of [host,guest])update(world,none);
const extract=(world,i)=>{
  const {bone,body,hand,mesh}=occupant(world,i);
  assert.ok(bone?.isBone&&body?.isBone&&hand?.isBone&&mesh?.isSkinnedMesh,'authored head missing in seat '+i);
  return {head:quat(bone),hip:vec(body),hand:vec(hand),mesh};
};
const before=seats.map((_,i)=>extract(host,i));
const packet=seats.map((id,i)=>({id,headYaw:i%2?-.92:1.06,pitch:i>1?-.25:.32}));
update(host,packet);
update(guest,JSON.parse(JSON.stringify(packet)));
for(const [i,b] of before.entries()){
  const h=extract(host,i),g=extract(guest,i);
  assert.ok(h.head.angleTo(g.head)<1e-6);
  assert.ok(h.head.angleTo(b.head)>.85);
  assert.ok(h.hip.distanceTo(b.hip)<1e-6&&h.hand.distanceTo(b.hand)<1e-6,'gaze perturbed limbs in seat '+i);
  // Express the change of the real skinned head in car-local +Z frame.
  const direction=new THREE.Vector3(0,0,1).applyQuaternion(host.yawReference)
    .applyQuaternion(h.head.clone().multiply(b.head.clone().invert()))
    .applyQuaternion(host.yawReference.clone().invert());
  assert.ok(direction.x*(i%2?-1:1)>.64,JSON.stringify(direction.toArray()));
  assert.ok(direction.y*(i>1?-1:1)>.16,JSON.stringify(direction.toArray()));
  assert.ok(h.mesh.visible&&g.mesh.visible);
  console.log('Seat '+(i+1)+' local head dir '+direction.toArray().map(v=>v.toFixed(3)).join(', '));
}
update(host,packet,wheels);
const steeringHost=extract(host,0).hand;
assert.ok(steeringHost.distanceTo(before[0].hand)>.04,'driver no longer follows steering rim');
update(host,none,wheels);
assert.ok(extract(host,0).hand.distanceTo(steeringHost)<1e-6,'neutral head should not change rotating wheel grip');
const neutralTurning=make();update(neutralTurning,none,wheels);
assert.ok(extract(host,0).head.angleTo(extract(neutralTurning,0).head)<.00001,
  'gaze returns to its neutral head orientation at the same steering load');
assert.ok(extract(host,0).head.angleTo(before[0].head)<.25,'steering lean is small');
host.view.setViewer(0);update(host,packet,wheels,1);
assert.equal(extract(host,0).mesh.visible,false);
assert.equal(extract(host,1).mesh.visible,true);
assert.deepEqual(normalizeRedCarHeadLook({yaw:25,pitch:-8}),{yaw:RED_CAR_AVATAR_LOOK.yaw,pitch:RED_CAR_AVATAR_LOOK.pitchDown});
assert.deepEqual(normalizeRedCarHeadLook({yaw:NaN,pitch:'9'}),{yaw:0,pitch:0});
