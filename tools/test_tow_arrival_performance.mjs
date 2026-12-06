import assert from 'node:assert/strict';
import {test} from 'node:test';
import {createRedCar} from '../son-cikis/player-car.mjs';
import {createRedCarRecovery} from '../son-cikis/red-car-recovery.mjs';
import {createTowTruckView} from '../son-cikis/tow-truck-view.mjs';

test('tow routing yields between frames and still finishes the host recovery',()=>{
  const home={x:33,z:5,yaw:Math.PI*.5};
  const fuel={x:33,z:-7,yaw:Math.PI*.5};
  const r=createRedCar(home);
  r.activate();
  r.sync({...r.snapshot(),x:-68,z:-7,yaw:Math.PI*.5,fuel:0});
  const bounds={minX:-130,maxX:130,minZ:-105,maxZ:105};
  const blocks=[{x:-8,z:-7,halfX:14,halfZ:10}];
  const notices=[];let measured=0,planningSnapshots=0;
  const controller=createRedCarRecovery({redCar:r,bounds:()=>bounds,targets:()=>({parking:[home],fuel:[fuel]}),
    blocks:()=>{planningSnapshots++;return blocks;},
    announce:note=>notices.push(note),clock:()=>measured+=.90});
  let firstFrame=-1;
  for(let i=0;i<1100;i++){
    controller.tick(.14,i*140);
    if(r.pose.tow&&firstFrame<0)firstFrame=i;
  }
  assert.ok(firstFrame>5,'route must yield between actual game ticks');
  assert.ok(firstFrame<550,'bounded call-out should finish normally');
  assert.equal(planningSnapshots,2,'copy once at request and revalidate once at dispatch');
  assert.deepEqual([r.pose.x,r.pose.z],[fuel.x,fuel.z]);
  assert.equal(r.pose.tow,null);
  assert.equal(notices.length,2);
});

test('the tow model and cable warm while off-screen, before a network visual arrives',()=>{
  class Object3D {
    children=[];
    visible=true;
    add(o){this.children.push(o);}
    scale={setScalar(){}};
    getObjectByName(){}
    updateWorldMatrix(){}
    traverse(f){f(this);for(const o of this.children)o.traverse(f);}
  }
  class Geometry{setAttribute(){}}
  const THREE={Group:Object3D,Matrix3:class {},Vector3:class {normalize(){return this;}},BufferGeometry:Geometry,BufferAttribute:class {},Line:Object3D,LineBasicMaterial:class {}};
  const root=new Object3D(),gltf={scene:new Object3D()},queued=[];
  const view=createTowTruckView(THREE,root,{warmVisual:o=>queued.push([o.name,o.visible])});
  assert.equal(view.install(gltf),view.carrier);
  assert.deepEqual(queued,[['Station roadside assistance tow truck',false],['Towing cable',false]]);
});
