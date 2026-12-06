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

test('empty car cannot auto-warp and an unreachable tow ends with a small roadside reserve',()=>{
  const home={x:24,z:6,yaw:Math.PI/2};
  const bounds={minX:-120,maxX:120,minZ:-110,maxZ:110};
  const r=createRedCar(home);
  r.activate();
  r.clear(); // The saved intro/parking request may still be pending.
  r.sync({...r.snapshot(),x:-70,z:12,yaw:1.2,fuel:0});
  const events=[];
  const controller=createRedCarRecovery({redCar:r,bounds:()=>bounds,announce:text=>events.push(text)});
  for(let i=0;i<99;i++){
    controller.tick(.1,i*100);
    r.step(.1,i*100,bounds);
  }
  assert.equal(r.enter('driver',r.pose),'tow');
  assert.deepEqual([r.pose.x,r.pose.z],[-70,12]);
  for(let i=100;i<248;i++)controller.tick(.1,i*100);
  assert.equal(r.pose.tow,null);
  assert.equal(r.fuel,3);
  assert.equal(r.enter('driver',r.pose),'ok');
  assert.equal(events.length,1);
});

test('host evacuates, drops an empty car at a pump, and allows boarding after refueling',()=>{
  const home={x:32,z:7,yaw:Math.PI/2},pump={id:'rescue',x:32,z:-6.35};
  const target={x:32,z:-9,yaw:Math.PI/2,pumpId:pump.id};
  const bounds={minX:-150,maxX:150,minZ:-120,maxZ:120};
  const r=createRedCar(home);
  r.activate();
  r.sync({...r.snapshot(),x:-50,z:-9,yaw:Math.PI/2,fuel:0,seats:['driver','passenger',null,null]});
  const stage=new Set();
  let evacuation=0,time=0;
  const controller=createRedCarRecovery({
    redCar:r,bounds:()=>bounds,targets:()=>({fuel:[target],parking:[home]}),
    evacuate(){evacuation++;for(const id of r.occupants().filter(Boolean))assert.equal(r.leave(id,()=>true).status,'ok');}
  });
  for(let i=0;i<600&&!r.pose.recoveryHold;i++){
    time=i*100;
    if(!controller.tick(.1,time))r.step(.1,time,bounds);
    if(r.pose.tow)stage.add(r.pose.tow.stage);
  }
  assert.equal(evacuation,1);
  assert.ok(r.pose.recoveryHold);
  assert.deepEqual([...stage],['arrive','hook','carry','release']);
  assert.deepEqual([r.pose.x,r.pose.z],[target.x,target.z]);
  assert.equal(r.enter('driver',r.pose),'tow');
  assert.equal(r.startFuel('driver',r.pose,[pump]),'ok');
  for(let i=1;i<=160;i++){time+=100;controller.tick(.1,time);r.step(.1,time,bounds);}
  assert.equal(r.pose.tow,null);
  assert.equal(r.pose.recoveryHold,false);
  assert.equal(r.fueling,null);
  assert.equal(r.enter('driver',r.pose),'ok');
  assert.equal(r.enter('passenger',r.pose),'ok');
});
