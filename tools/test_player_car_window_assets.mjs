import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import {buildPlayerCarCabin} from '../son-cikis/assets/station-scenery/player-car-cabin.mjs';
import {createRedCar} from '../son-cikis/player-car.mjs';
const dep=process.env.THREE_MODULE_DIR;
const T=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');
globalThis.self??=globalThis;
globalThis.createImageBitmap??=async()=>({width:1,height:1,close(){}});
const file=resolve(process.argv[2]||'son-cikis/assets/polymolly/models/passenger-car.glb');
const bytes=await readFile(file);
const openAsset=()=>new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
function rays(car){
 const opaque=[],glass=[];
 const visible=o=>{for(let n=o;n;n=n.parent)if(!n.visible)return false;return true;};
 for(const side of [-1,1])for(const fromOutside of [false,true])
  for(const y of [1.13,1.21,1.29])for(const z of [.0,.09,.18]){
   const r=new T.Raycaster(new T.Vector3((fromOutside?1.25:.54)*side,y,z),new T.Vector3((fromOutside?-1:1)*side,0,0),0,.70);
   const hits=r.intersectObject(car,true).filter(h=>visible(h.object));
   if(hits.some(h=>h.object.material.transparent))glass.push({side,fromOutside});
   if(hits.some(h=>!h.object.material.transparent))opaque.push({side,fromOutside});
  }
 return {opaque:opaque.length,glass:glass.length};
}
test('actual car front windows are unobstructed inside and out after a host window command',async()=>{
 const raw=(await openAsset()).scene;raw.updateMatrixWorld(true);
 assert.ok(rays(raw).opaque>=18,'real paint filler exists in old model');
 const fixture=async()=>{
  const {scene}=await openAsset();const floor=new T.Group();floor.add(scene);
  const control=buildPlayerCarCabin(T,scene,true);
  return {scene,update(physics,guest){for(let i=0;i<110;i++)control.update(1/60,physics.render(1/60,guest),[],()=>null);floor.updateMatrixWorld(true);return rays(scene);}};
 };
 const source=await fixture(),replica=await fixture();
 const start={x:0,z:0,yaw:0};
 const host=createRedCar(start),guest=createRedCar(start);
 host.activate();host.enter('pilot',start);guest.sync(host.snapshot());
 assert.equal(source.update(host,false).opaque,0);
 const closed=replica.update(guest,true);
 assert.equal(closed.opaque,0);assert.ok(closed.glass>=32);
 assert.ok(host.accessory('pilot','windows',1000));guest.sync(host.snapshot());
 assert.deepEqual(source.update(host,false),{opaque:0,glass:0});
 assert.deepEqual(replica.update(guest,true),{opaque:0,glass:0});
 assert.ok(host.accessory('pilot','windows',2000));guest.sync(host.snapshot());
 assert.deepEqual(replica.update(guest,true),closed);
});

test('real starter keeps exactly its moving skins; all four open apertures lose the fixed door backing',async()=>{
  const {scene}=await openAsset();const floor=new T.Group();floor.add(scene);
  const body=scene.getObjectByName('body');
  const oldCount=body.geometry.index.count;
  const frames=Array.from({length:4},()=>({door:0}));
  const visible=o=>{for(let n=o;n;n=n.parent)if(!n.visible)return false;return true;};
  const skinHits=(slot,filter,zs=slot<2?[.14,.28,.42,.56]:[-.80,-.65,-.52,-.35],ys=[.57,.68,.79,.87])=>{
    const side=slot%2===0?1:-1;
    const count=ys.flatMap(y=>zs.map(z=>{
      const ray=new T.Raycaster(new T.Vector3(side*1.22,y,z),new T.Vector3(-side,0,0),0,.48);
      return ray.intersectObject(scene,true).some(hit=>visible(hit.object)&&filter(hit.object));
    })).filter(Boolean).length;
    return count;
  };
  floor.updateMatrixWorld(true);
  for(let slot=0;slot<4;slot++)assert.ok(skinHits(slot,o=>o===body)>=8,'native fixed paint blocks the aperture in the baseline');
  const {boarding}=buildPlayerCarCabin(T,scene,true);
  assert.equal(boarding.doors.filter(Boolean).length,4);
  assert.equal(scene.getObjectByName('doors').visible,false);
  assert.ok(body.geometry.index.count<oldCount&&body.geometry.index.count>oldCount*.75,'retain chassis/sill and most native faces: '+body.geometry.index.count+' of '+oldCount);
  for(let slot=0;slot<4;slot++){
    floor.updateMatrixWorld(true);
    const leaf=boarding.doors[slot];
    assert.ok(skinHits(slot,o=>o===leaf)>=12,'closed side keeps the original authored hinged skin');
    const closed=scene.worldToLocal(boarding.grip(slot).clone());
    frames[slot].door=1;boarding.apply(frames);floor.updateMatrixWorld(true);
    assert.equal(skinHits(slot,o=>o===body),0,'no fixed door across the path');
    assert.ok(boarding.grip(slot).distanceTo(scene.localToWorld(closed))>.39);
    assert.ok(skinHits(slot^1,o=>o===boarding.doors[slot^1])>=12,'the opposite door remains separately closed');
    frames[slot].door=0;boarding.apply(frames);floor.updateMatrixWorld(true);
  }
});
