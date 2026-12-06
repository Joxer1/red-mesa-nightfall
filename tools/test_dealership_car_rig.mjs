import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';
import {adaptDealershipCarAsync} from '../son-cikis/assets/station-scenery/dealership-car-rig.mjs';
import {buildPlayerCarCabin} from '../son-cikis/assets/station-scenery/player-car-cabin.mjs';

const dep=process.env.THREE_MODULE_DIR;
const T=await import(dep?pathToFileURL(resolve(dep,'build/three.module.js')):'three');
const {GLTFLoader}=await import(dep?pathToFileURL(resolve(dep,'examples/jsm/loaders/GLTFLoader.js')):'three/addons/loaders/GLTFLoader.js');
globalThis.self??=globalThis;
globalThis.createImageBitmap??=async()=>({width:1,height:1,close(){}});
const isVisible=o=>{while(o){if(!o.visible)return false;o=o.parent;}return true;};
const ray=(root,position,direction,far)=>new T.Raycaster(new T.Vector3(...position),new T.Vector3(...direction),0,far)
  .intersectObject(root,true).filter(({object})=>isVisible(object));
for(const id of ['rally-hatch','utility-pickup','desert-suv']){
  test(id+' fits four usable doors, movable glass, seats and an automatic dash',async()=>{
    const bytes=await readFile(new URL('../son-cikis/assets/station-scenery/dealership/'+id+'.glb',import.meta.url));
    const gltf=await new GLTFLoader().parseAsync(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length),'');
    const original=new T.Box3().setFromObject(gltf.scene);
    const {root,sidePanes}=await adaptDealershipCarAsync(T,gltf,id);
    const bbox=new T.Box3().setFromObject(root);
    assert.deepEqual(new T.Box3().setFromObject(gltf.scene),original,'display model must stay intact');
    assert.ok(Math.abs(bbox.min.y)<.001,'tires rest on ground');
    assert.equal(sidePanes.length,4);
    for(let i=1;i<=4;i++){
      const wheel=root.getObjectByName('wheel_'+i);
      assert.ok(wheel?.children[0]?.children.length>=3);
      assert.equal(wheel.position.z>0,i<=2);
      assert.equal(wheel.position.x>0,i%2===1);
    }
    const interior=buildPlayerCarCabin(T,root,false,()=>null,{externalShell:true,automatic:true,sidePanes});
    assert.equal(root.getObjectByName('Moving automatic gear lever').visible,false);
    assert.equal(root.getObjectByName('Console shift gate').visible,false);
    assert.equal(root.getObjectByName('Bonnet shell'),undefined);
    root.updateMatrixWorld(true);
    const front=ray(root,[.445,1.265,-.096],[0,0,1],3);
    assert.ok(front.some(({object})=>object.material.transparent),'authored windshield in camera view');
    assert.ok(!front.some(({object})=>!object.material.transparent),'no solid paint across windshield');
    const sideView=side=>ray(root,[.52*side,1.265,.22],[side,0,0],.80);
    for(const side of [-1,1]){
      assert.ok(sideView(side).some(({object})=>object.material.transparent),'authored side glass at eye height');
      assert.ok(!sideView(side).some(({object})=>!object.material.transparent),'no painted wall under side glass');
    }
    const initialGrip=interior.boarding.doors.map((door,i)=>{
      assert.equal(sidePanes.filter(p=>p.mesh.parent===door).length,1);
      assert.ok(door.children.some(x=>x.name==='Authored hinged skin'));
      return interior.boarding.grip(i);
    });
    const sameEvents=[{door:1},{door:1},{door:1},{door:1}];
    interior.update(.35,{windowsOpen:true,windowSerial:1,steering:.4,gear:2,shift:.3},[],()=>null,sameEvents);
    root.updateMatrixWorld(true);
    const steering=root.getObjectByName('Red car turning steering wheel');
    assert.ok(steering);assert.notEqual(steering.rotation.z,0);
    for(const [i,start] of initialGrip.entries()){
      const side=i%2===0?1:-1;
      assert.ok(side*(interior.boarding.grip(i).x-start.x)>.12,'handle follows door outwards: '+i);
    }
    interior.update(1,{windowsOpen:true,windowSerial:1},[],()=>null);
    for(const {mesh} of sidePanes){assert.ok(mesh.position.y<-.5);assert.equal(mesh.visible,false);}
    for(const side of [-1,1])assert.equal(sideView(side).length,0,'open window is truly an open viewport');
    interior.update(1,{windowsOpen:false,windowSerial:2},[],()=>null);
    for(const {mesh} of sidePanes){assert.ok(Math.abs(mesh.position.y)<.001);assert.equal(mesh.visible,true);}
  });
}
