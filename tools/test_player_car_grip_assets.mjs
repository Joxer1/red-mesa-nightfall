// Verify the real production GLB mesh reaches both controls without makeup props.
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
const model=await load(join(characterPath,'..','models','passenger-car.glb'));
owner.add(model.scene);
const view=buildPlayerCarCabin(THREE,owner,true,asset=>({object:clone(asset.scene)}));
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
const knob=owner.getObjectByName('Gear shift knob'),rim=owner.getObjectByName('Red car turning steering wheel');
const pick=(x,y,z)=>new THREE.Vector3(x,y,z);
const rimContact=(side,steering)=>{const v=redCarRimGrip(side,steering);return rim.localToWorld(pick(v.x,v.y,v.z));};
let steering=.47;
for(const name of ['camper','camper-f','gas-attendant-f','detective','yard-worker']){
  const asset=await load(join(characterPath,name+'.glb'));
  const update=(time,turnGrip=0,driver=name,look=null)=>{
    const state={gear:time>=.383?'D2':'D1',steering,turnGrip,shift:time>=0?{from:'D1',to:'D2',age:time}:null};
    view.update(1/60,state,[driver,'passenger',null,null],id=>({model:asset,look:id==='passenger'?look:null}));
    scene.updateMatrixWorld(true);
  };
  let maxKnob=0,maxRim=0,reachCenter=0;
  for(const turn of [-1,-.5,0,.5,1])for(const time of [.22,.255,.32,.40,.49,.515,.56]){
    steering=turn;update(time);
    const knobTop=knob.getWorldPosition(pick()).add(pick(0,.020,0));
    const right=gripContact(owner,'R',knobTop);
    const wheelLeft=rimContact(1,steering);
    const left=gripContact(owner,'L',wheelLeft);
    maxKnob=Math.max(maxKnob,right.nearest);maxRim=Math.max(maxRim,left.nearest);
    reachCenter=Math.max(reachCenter,right.center.distanceTo(knobTop));
  }
  assert.ok(maxKnob<.058&&reachCenter<.066,name+' insufficient gear contact: '+maxKnob+' m from knob');
  assert.ok(maxRim<.048,name+' left hand missed the rim while shifting: '+maxRim+' m');
  update(-1,1);
  assert.ok(gripContact(owner,'R',knob.getWorldPosition(pick()).add(pick(0,.020,0))).nearest<.058);
  update(-1,0);
  assert.ok(gripContact(owner,'R',rimContact(-1,steering)).nearest<.050);
  const seat=owner.getObjectByName('Seated red car player 2');let head=null;
  seat.traverse(o=>{if(o.isBone&&/^mixamorig[:_]?head$/i.test(o.name))head=o;});
  assert(head,'passenger head rig missing '+name);
  const getQ=()=>head.getWorldQuaternion(new THREE.Quaternion());
  for(let i=0;i<36;i++)update(-1,0,name,{yaw:0,pitch:0,roll:0});const neutral=getQ();
  for(let i=0;i<36;i++)update(-1,0,name,{yaw:0,pitch:0,roll:.45});const left=getQ();
  for(let i=0;i<36;i++)update(-1,0,name,{yaw:0,pitch:0,roll:-.45});const right=getQ();
  assert(neutral.angleTo(left)>.36&&neutral.angleTo(right)>.36&&right.angleTo(left)>.75,'cabin roll lost '+name);
  for(let i=0;i<36;i++)update(-1,0,name,{yaw:0,pitch:0,roll:0});
  assert(neutral.angleTo(getQ())<.003,'cabin tilt did not release '+name);
    console.log(name+': right palm/knob '+maxKnob.toFixed(3)+' m, left palm/wheel '+maxRim.toFixed(3)+' m');
}
