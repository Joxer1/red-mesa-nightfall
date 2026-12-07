// Verify actual driver palm contact with the horn pad from both camera contexts.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {buildPlayerCarCabin,redCarRimGrip} from '../son-cikis/assets/station-scenery/player-car-cabin.mjs';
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
const scene=new THREE.Scene(),owner=new THREE.Group();
scene.add(owner);
owner.position.set(4,0,-3);owner.rotation.y=.83;
const model=await load(join(characterPath,'..','models','passenger-car.glb')).catch(()=>null);
owner.add(model?.scene??new THREE.Group());
const view=buildPlayerCarCabin(THREE,owner,Boolean(model),asset=>({object:clone(asset.scene)}));
const passenger=(asset,id)=>()=>({model:asset});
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
const rim=owner.getObjectByName('Red car turning steering wheel');
const pick=(x,y,z)=>new THREE.Vector3(x,y,z);
const rimContact=(side,steering)=>{const v=redCarRimGrip(side,steering);return rim.localToWorld(pick(v.x,v.y,v.z));};

const pad=owner.getObjectByName('Horn pad');
for(const name of ['gas-attendant-f','office-worker']){
  const asset=await load(join(characterPath,name+'.glb'));
  let rightMax=0,leftMax=0,pressPos,releasePos;
  for(const viewer of [0,-1]){
    view.setViewer(viewer);
    for(const steering of [-1,0,1]){
      const update=horn=>{
        view.update(1/60,{gear:'D1',steering,turnGrip:0,shift:null},[name,'passenger',null,null],passenger(asset,name),[],horn);
        scene.updateMatrixWorld(true);
      };
      update(null);releasePos=pad.position.z;
      const free=gripContact(owner,'R',pad.localToWorld(pick(0,0,-.023))).center;
      update({reach:1,press:1});pressPos=pad.position.z;
      const right=gripContact(owner,'R',pad.localToWorld(pick(0,0,-.023)));
      const left=gripContact(owner,'L',rimContact(1,steering));
      rightMax=Math.max(rightMax,right.nearest);leftMax=Math.max(leftMax,left.nearest);
      assert.ok(right.center.distanceTo(free)>.065,'right hand must leave the rim');
      assert.ok(pressPos>releasePos+.008,'horn pad moves inward');
    }
  }
  console.log(name, {rightMax,leftMax});
  assert.ok(rightMax<.046&&leftMax<.050,'horn press contact and support hand reach');
}
